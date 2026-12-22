import type { WorkerRecord } from '../types';
import { inferStandardHazardRiskLabel, resolveRecordVerificationState } from './analyticsVerificationScope';
import type { Verdict } from './psiPaperReview';
import { isNonSubmittedRecord } from './nonSubmissionGuidance';

export type TopographyAxisMode = 'trade-hazard' | 'trade-nationality' | 'trade-month';

export interface TopographyCell {
    xi: number;
    yi: number;
    xLabel: string;
    yLabel: string;
    count: number;
    weightedIntensity: number;
    shadowCount: number;
    highRiskCount: number;
    records: WorkerRecord[];
}

export interface TopographyPeak {
    rank: number;
    xi: number;
    yi: number;
    xLabel: string;
    yLabel: string;
    count: number;
    shadowCount: number;
    highRiskCount: number;
    nx: number; // normalized [0..1]
    ny: number; // normalized [0..1]
    nz: number; // normalized height [0..1]
    records: WorkerRecord[];
}

export interface RiskTopographyModel {
    mode: TopographyAxisMode;
    title: string;
    subtitle: string;
    gridW: number;
    gridH: number;
    xLabels: string[];
    yLabels: string[];
    cells: TopographyCell[];
    surface: number[][]; // [gridH][gridW], normalized [0..1]
    peaks: TopographyPeak[];
    totalSubmitted: number;
    notSubmittedCount: number;
    tradeCount: number;
    foreignCount: number;
    foreignRate: number;
    unverifiedCount: number;
    templateCopyCount: number;
    shadowRiskCount: number;
    narrative: {
        scopeTitle: string;
        scopeText: string;
        volumeTitle: string;
        volumeText: string;
        shadowTitle: string;
        shadowText: string;
    };
}

const HAZARD_ORDER = ['추락 위험', '낙하물 위험', '협착 위험', '충돌 위험', '전도/미끄러짐', '감전·화재'];
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

function normalizeTradeLabel(raw: string): string {
    const t = str(raw);
    if (!t) return '기타';
    if (/형틀/.test(t)) return '형틀';
    if (/철근/.test(t)) return '철근';
    if (/알폼/.test(t)) return '알폼';
    if (/시스템|비계|동바리/.test(t)) return '비계·시스템';
    if (/해체|정리/.test(t)) return '해체·정리';
    if (/타설|콘크리트/.test(t)) return '콘크리트';
    if (/장비|신호|유도/.test(t)) return '장비·신호수';
    if (/할석|미장|견출/.test(t)) return '할미견';
    if (/직영|가설|안전시설/.test(t)) return '직영·안전';
    return t.slice(0, 8);
}

function normalizeNationalityLabel(record: WorkerRecord): string {
    const nat = str(record.nationality);
    const lang = str(record.language).toUpperCase();
    if (/한국|내국|korean/i.test(nat) || lang === 'KO') return '한국';
    if (/베트남|viet/i.test(nat) || lang === 'VI') return '베트남';
    if (/중국|china/i.test(nat) || lang === 'ZH') return '중국';
    if (/캄보디아|cambodia/i.test(nat) || lang === 'KM') return '캄보디아';
    if (/인도네시아|indonesia/i.test(nat) || lang === 'ID') return '인도네시아';
    if (/우즈벡|태국|몽골|네팔|미얀마|러시아|카자흐|필리핀/.test(nat)) return nat.slice(0, 6);
    if (nat) return nat.slice(0, 6);
    return lang && lang !== 'UNKNOWN' ? lang : '기타';
}

function isForeignRecord(record: WorkerRecord): boolean {
    const nat = str(record.nationality);
    const lang = str(record.language).toUpperCase();
    if (/한국|내국|korean/i.test(nat) || lang === 'KO') return false;
    return Boolean(nat || (lang && lang !== 'UNKNOWN'));
}

function resolveHazardBucket(record: WorkerRecord): string {
    const label = inferStandardHazardRiskLabel(record);
    if (label === '추락 위험') return '추락 위험';
    if (label === '낙하물 위험') return '낙하물 위험';
    if (label === '협착 위험' || label === '절단/베임') return '협착 위험';
    if (label === '충돌 위험' || label === '붕괴 위험') return '충돌 위험';
    if (label === '전도/미끄러짐') return '전도/미끄러짐';
    if (label === '감전 위험' || label === '화재 위험') return '감전·화재';
    return '전도/미끄러짐';
}

function countTopLabels(values: string[], limit: number): string[] {
    const counts = new Map<string, number>();
    for (const v of values) {
        counts.set(v, (counts.get(v) || 0) + 1);
    }
    return Array.from(counts.entries())
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ko'))
        .slice(0, limit)
        .map(([label]) => label);
}

export function buildRiskTopographyModel(
    records: readonly WorkerRecord[],
    mode: TopographyAxisMode = 'trade-hazard',
    options?: {
        paperDecisions?: Record<string, Verdict>;
        paperKeyByRecordId?: Record<string, string>;
        scopeLabel?: string;
    },
): RiskTopographyModel {
    const gridW = 36;
    const gridH = 26;
    const submitted: WorkerRecord[] = [];
    let notSubmittedCount = 0;

    for (const r of records) {
        if (!r) continue;
        if (isNonSubmittedRecord(r)) notSubmittedCount += 1;
        else submitted.push(r);
    }

    const emptySurface = Array.from({ length: gridH }, () => Array.from({ length: gridW }, () => 0));
    if (submitted.length === 0) {
        return {
            mode,
            title: '수기 기록이 보여주는 현장 위험 지형도',
            subtitle: '데이터가 등록되면 공종별 위험 밀도와 그림자 리스크가 3D 등고선으로 표시됩니다.',
            gridW,
            gridH,
            xLabels: [],
            yLabels: [],
            cells: [],
            surface: emptySurface,
            peaks: [],
            totalSubmitted: 0,
            notSubmittedCount,
            tradeCount: 0,
            foreignCount: 0,
            foreignRate: 0,
            unverifiedCount: 0,
            templateCopyCount: 0,
            shadowRiskCount: 0,
            narrative: {
                scopeTitle: '[ 시야의 확장 ]',
                scopeText: '한 사람의 기록에서 현장 전체로 시선을 넓히는 3D 밀도 지형도입니다.',
                volumeTitle: '[ 데이터 볼륨 ]',
                volumeText: '현재 분석 가능한 수기 제출 기록이 없습니다.',
                shadowTitle: '[ 그림자 리스크 ]',
                shadowText: '월별 JSON을 열거나 OCR 기록을 등록하면 숨겨진 위험 쏠림이 즉시 시각화됩니다.',
            },
        };
    }

    const tradeValues = submitted.map((r) => normalizeTradeLabel(r.jobField));
    const uniqueTradeCount = new Set(tradeValues).size;
    const xLabels = countTopLabels(tradeValues, 6);

    let yLabels: string[];
    const getYLabel = (r: WorkerRecord): string => {
        if (mode === 'trade-nationality') return normalizeNationalityLabel(r);
        if (mode === 'trade-month') return str(r.date).slice(0, 7) || '미확인';
        return resolveHazardBucket(r);
    };

    if (mode === 'trade-hazard') {
        yLabels = HAZARD_ORDER;
    } else if (mode === 'trade-nationality') {
        yLabels = countTopLabels(submitted.map(getYLabel), 6);
    } else {
        yLabels = Array.from(new Set(submitted.map(getYLabel).filter((m) => /^\d{4}-\d{2}$/.test(m))))
            .sort()
            .slice(-6);
        if (!yLabels.length) yLabels = ['기간 미확인'];
    }

    const cellMap = new Map<string, TopographyCell>();
    for (let xi = 0; xi < xLabels.length; xi += 1) {
        for (let yi = 0; yi < yLabels.length; yi += 1) {
            cellMap.set(`${xi}:${yi}`, {
                xi,
                yi,
                xLabel: xLabels[xi],
                yLabel: yLabels[yi],
                count: 0,
                weightedIntensity: 0,
                shadowCount: 0,
                highRiskCount: 0,
                records: [],
            });
        }
    }

    let foreignCount = 0;
    let unverifiedCount = 0;
    let templateCopyCount = 0;
    const shadowIdSet = new Set<string>();

    for (const r of submitted) {
        const foreign = isForeignRecord(r);
        if (foreign) foreignCount += 1;
        const meta = (r.psiBigDataMeta || {}) as Record<string, unknown>;
        const unverified = resolveRecordVerificationState(r, options?.paperDecisions, options?.paperKeyByRecordId) === 'unverified';
        if (unverified) unverifiedCount += 1;
        const isCopy = meta.isTemplateCopy === true;
        if (isCopy) templateCopyCount += 1;
        const isShadow = unverified || foreign || isCopy;
        if (isShadow) shadowIdSet.add(r.id);

        const highRisk = r.selfAssessedRiskLevel === '상' || meta.legacyRiskLevel === '상';
        const weight = (highRisk ? 1.45 : r.selfAssessedRiskLevel === '중' ? 1.0 : 0.7) + (isShadow ? 0.35 : 0);

        const tLabel = normalizeTradeLabel(r.jobField);
        const xi = xLabels.indexOf(tLabel);
        const yLabel = getYLabel(r);
        const yi = yLabels.indexOf(yLabel);
        if (xi === -1 || yi === -1) continue;

        const cell = cellMap.get(`${xi}:${yi}`)!;
        cell.count += 1;
        cell.weightedIntensity += weight;
        if (isShadow) cell.shadowCount += 1;
        if (highRisk) cell.highRiskCount += 1;
        cell.records.push(r);
    }

    const cells = Array.from(cellMap.values());
    // 2D Gaussian Kernel Density Estimation over continuous blueprint grid
    const sigmaX = 0.115;
    const sigmaY = 0.135;
    const surface: number[][] = Array.from({ length: gridH }, () => Array.from({ length: gridW }, () => 0));
    let maxVal = 0;

    const centers = cells
        .filter((c) => c.weightedIntensity > 0)
        .map((c) => ({
            cx: xLabels.length === 1 ? 0.5 : 0.13 + (c.xi / (xLabels.length - 1)) * 0.74,
            cy: yLabels.length === 1 ? 0.5 : 0.15 + (c.yi / (yLabels.length - 1)) * 0.70,
            w: c.weightedIntensity,
        }));

    for (let gy = 0; gy < gridH; gy += 1) {
        const py = gy / (gridH - 1);
        for (let gx = 0; gx < gridW; gx += 1) {
            const px = gx / (gridW - 1);
            let sum = 0;
            for (const c of centers) {
                const dx = (px - c.cx) / sigmaX;
                const dy = (py - c.cy) / sigmaY;
                sum += c.w * Math.exp(-0.5 * (dx * dx + dy * dy));
            }
            surface[gy][gx] = sum;
            if (sum > maxVal) maxVal = sum;
        }
    }

    if (maxVal > 0) {
        for (let gy = 0; gy < gridH; gy += 1) {
            for (let gx = 0; gx < gridW; gx += 1) {
                surface[gy][gx] = surface[gy][gx] / maxVal;
            }
        }
    }

    const peaks: TopographyPeak[] = [...cells]
        .filter((c) => c.count > 0)
        .sort((a, b) => b.weightedIntensity - a.weightedIntensity || b.count - a.count)
        .slice(0, 2)
        .map((c, idx) => {
            const nx = xLabels.length === 1 ? 0.5 : 0.13 + (c.xi / (xLabels.length - 1)) * 0.74;
            const ny = yLabels.length === 1 ? 0.5 : 0.15 + (c.yi / (yLabels.length - 1)) * 0.70;
            const gx = Math.min(gridW - 1, Math.max(0, Math.round(nx * (gridW - 1))));
            const gy = Math.min(gridH - 1, Math.max(0, Math.round(ny * (gridH - 1))));
            return {
                rank: idx + 1,
                xi: c.xi,
                yi: c.yi,
                xLabel: c.xLabel,
                yLabel: c.yLabel,
                count: c.count,
                shadowCount: c.shadowCount,
                highRiskCount: c.highRiskCount,
                nx,
                ny,
                nz: surface[gy][gx],
                records: c.records,
            };
        });

    const foreignRate = Math.round((foreignCount / submitted.length) * 1000) / 10;
    const shadowRiskCount = shadowIdSet.size;
    const topPeak = peaks[0];
    const scopeSuffix = options?.scopeLabel ? ` · ${options.scopeLabel}` : '';
    const modeLabel = mode === 'trade-hazard' ? '공종 × 위험유형' : mode === 'trade-nationality' ? '공종 × 국적·언어' : '공종 × 월별 추이';

    return {
        mode,
        title: `${submitted.length.toLocaleString()}건의 수기 기록이 보여주는 현장의 실체`,
        subtitle: `${modeLabel} 3D 위험 밀도 지형도${scopeSuffix} · 피크 클릭 시 원문 드릴다운`,
        gridW,
        gridH,
        xLabels,
        yLabels,
        cells,
        surface,
        peaks,
        totalSubmitted: submitted.length,
        notSubmittedCount,
        tradeCount: uniqueTradeCount,
        foreignCount,
        foreignRate,
        unverifiedCount,
        templateCopyCount,
        shadowRiskCount,
        narrative: {
            scopeTitle: '[ 시야의 확장 ]',
            scopeText: topPeak
                ? `이제 한 사람의 기록에서 현장 전체로 시선을 넓힙니다. 현재 최다 밀집 구역은 「${topPeak.xLabel} × ${topPeak.yLabel}」(${topPeak.count}건)입니다.`
                : '이제 한 사람의 기록에서 현장 전체로 시선을 넓힙니다.',
            volumeTitle: '[ 데이터 볼륨 ]',
            volumeText: `수기 제출 ${submitted.length.toLocaleString()}건 (${uniqueTradeCount}개 공종 · 외국인 ${foreignRate}%)이 등고선 밀도로 반영되었습니다.${notSubmittedCount > 0 ? ` 미제출 ${notSubmittedCount.toLocaleString()}건 별도 계도 관리.` : ''}`,
            shadowTitle: '[ 관리의 한계 · 그림자 리스크 ]',
            shadowText: `대조 전 ${unverifiedCount.toLocaleString()}건 · 외국어 ${foreignCount.toLocaleString()}건 · 예시복사 의심 ${templateCopyCount.toLocaleString()}건 등 총 ${shadowRiskCount.toLocaleString()}건이 추적·검수가 필요한 그림자 리스크로 감지되었습니다.`,
        },
    };
}
