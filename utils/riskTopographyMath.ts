import type { WorkerRecord } from '../types';
import { resolveRecordVerificationState } from './analyticsVerificationScope';
import type { Verdict } from './psiPaperReview';
import { isNonSubmittedRecord } from './nonSubmissionGuidance';
import { voiceResponseType } from './psiEvidence';
import { validatePsiRa02Q2Selection } from './psiRa02V22';

export type TopographyAxisMode = 'trade-hazard' | 'trade-nationality' | 'trade-month' | 'trade-voice';
export interface SignalScope {
    paperDecisions?: Record<string, Verdict>;
    paperKeyByRecordId?: Record<string, string>;
    scopeLabel?: string;
}
export interface SignalRow {
    trade: string;
    month: string;
    categories: string[];
    high: boolean;
    pending: boolean;
    copy: boolean;
    foreign: boolean;
    count: number;
    record?: WorkerRecord;
}
export interface TopographyCell {
    xi: number;
    yi: number;
    xLabel: string;
    yLabel: string;
    count: number;
    highRiskCount: number;
    shadowCount: number;
    byMonth: Map<string, number>;
    records: WorkerRecord[];
}
export type RiskTopographyModel = ReturnType<typeof signalMatrix>;
const labels = new Map(Object.entries({
    fall: '추락 위험', 'falling-object': '낙하물 위험', caught: '협착 위험', collision: '충돌 위험',
    crushed: '깔림', collapse: '붕괴 위험', electric: '감전 위험', fire: '화재 위험', cut: '절단/베임',
    'slip-trip': '전도/미끄러짐', asphyxia: '질식', heat: '온열·한랭', ergonomic: '근골격계',
    none: '없음 선택', unknown: '모름 선택', other: '기타 위험',
}));
const clean = (s:unknown) => typeof s === 'string' ? s.trim() : '';
export function riskCodes(record: WorkerRecord): string[] {
    const checks = record.ra02Metadata?.q2SelectedHazards;
    const meta = record.psiBigDataMeta?.standardHazards;
    const selected = Array.isArray(checks) && checks.length ? validatePsiRa02Q2Selection(checks) : null;
    if (selected && selected.status !== 'valid') return ['선택 확인'];
    const raw = selected ? selected.selected : Array.isArray(meta) ? meta : [];
    if (!raw.length) return ['코드 미분류'];
    const unique = new Set(raw.map(code => labels.get(clean(code).toLowerCase()) || '코드 미분류'));
    if (unique.size > 1 && (unique.has('없음 선택') || unique.has('모름 선택'))) return ['선택 확인'];
    return [...unique];
}

export function signalRows(records: readonly WorkerRecord[], mode: TopographyAxisMode, scope?: SignalScope) {
    const rows: SignalRow[] = [];
    let absent = 0;
    for (const record of records) {
        if (!record) continue;
        if (isNonSubmittedRecord(record)) { absent++; continue; }
        const meta = record.psiBigDataMeta;
        const match = clean(record.date).match(/^(\d{4})[-./년 ]+\s*(0?[1-9]|1[0-2])(?:\D|$)/);
        const month = match ? match[1]+'-'+match[2].padStart(2,'0') : '월 미확인';
        const lang = clean(meta?.languageCode || record.language).toUpperCase();
        const categories = mode === 'trade-voice' ? [voiceResponseType(record)]
            : mode === 'trade-month' ? [month]
            : mode === 'trade-nationality' ? [clean(record.nationality) || '국적 미확인'] : riskCodes(record);
        rows.push({
            trade: clean(record.jobField) || '공종 미확인', month, categories, record, count: 1,
            high: record.selfAssessedRiskLevel === '상' || (!record.selfAssessedRiskLevel && meta?.legacyRiskLevel === '상'),
            pending: resolveRecordVerificationState(record,scope?.paperDecisions,scope?.paperKeyByRecordId) === 'unverified',
            copy: meta?.isTemplateCopy === true,
            foreign: /^[A-Z]{2}$/.test(lang) && lang !== 'KO',
        });
    }
    return { rows, absent };
}

function sortedKeys(counts: Map<string,number>) {
    return [...counts.keys()].sort((a,b) => counts.get(b)! - counts.get(a)! || a.localeCompare(b,'ko'));
}
export function axesFor(rows: SignalRow[], mode: TopographyAxisMode) {
    const x = new Map<string,number>(), y = new Map<string,number>();
    for (const row of rows) {
        x.set(row.trade, (x.get(row.trade) || 0) + row.count);
        for (const label of row.categories) y.set(label,(y.get(label) || 0) + row.count);
    }
    const yLabels = sortedKeys(y);
    if (mode === 'trade-month') yLabels.sort();
    return { xLabels: sortedKeys(x), yLabels };
}
export function signalMatrix(rows: SignalRow[], mode: TopographyAxisMode, notSubmittedCount = 0, axes = axesFor(rows,mode)) {
    const {xLabels,yLabels} = axes;
    const cells: TopographyCell[] = xLabels.flatMap((xLabel,xi) => yLabels.map((yLabel,yi) => ({
        xLabel, yLabel, xi, yi, count: 0, highRiskCount: 0, shadowCount: 0, records: [], byMonth: new Map(),
    })));
    let totalSubmitted = 0, foreignCount = 0, unverifiedCount = 0, templateCopyCount = 0, shadowRiskCount = 0;
    for (const row of rows) {
        const n = row.count;
        totalSubmitted += n;
        if (row.foreign) foreignCount += n;
        if (row.pending) unverifiedCount += n;
        if (row.copy) templateCopyCount += n;
        if (row.pending || row.copy) shadowRiskCount += n;
        const xi = xLabels.indexOf(row.trade);
        for (const label of row.categories) {
            const cell = cells[xi*yLabels.length + yLabels.indexOf(label)];
            cell.count += n;
            if (row.pending || row.copy) cell.shadowCount += n;
            if (row.high) cell.highRiskCount += n;
            if (row.record) cell.records.push(row.record);
            cell.byMonth.set(row.month, (cell.byMonth.get(row.month) || 0) + n);
        }
    }
    const peaks = cells.filter(c=>c.count).sort((a,b)=>b.count-a.count);
    const max = peaks[0]?.count || 1;
    // Each categorical cell has its own peak. Never interpolate counts across unrelated categories.
    const surface = yLabels.length ? yLabels.map((_,yi)=>xLabels.map((_,xi)=>cells[xi*yLabels.length+yi].count/max)) : [[0]];
    const lead = peaks[0];
    const title = mode === 'trade-voice' ? '공종별 실천 표현과 현장 요청' : mode === 'trade-month' ? '공종별 월간 제출' :
        mode === 'trade-nationality' ? '공종별 국적 분포' : '공종별 위험 언급 분포';
    return { title, mode, xLabels, yLabels, peaks, cells, surface, totalSubmitted, notSubmittedCount,
        foreignCount, foreignRate: totalSubmitted ? Math.round(1000*foreignCount/totalSubmitted)/10 : 0,
        unverifiedCount, templateCopyCount, shadowRiskCount,
        narrative: {
            scopeText: lead ? lead.xLabel+' · '+lead.yLabel+' 조합이 '+lead.count+'건으로 가장 많습니다.' : '제출 자료 없음',
            volumeText: '실제 제출 '+totalSubmitted+'건 · '+xLabels.length+'개 공종 · 미제출 '+notSubmittedCount+'건 별도. 위험은 복수 선택을 포함합니다.',
            shadowText: '대조 전 '+unverifiedCount+'건 · 예시 복사 의심 '+templateCopyCount+'건. 중복을 제외한 '+shadowRiskCount+'건의 원문을 확인하세요.',
        },
    };
}
export function buildRiskTopographyModel(records: readonly WorkerRecord[], mode: TopographyAxisMode = 'trade-hazard', scope?: SignalScope) {
    const {rows,absent} = signalRows(records,mode,scope);
    return signalMatrix(rows,mode,absent);
}
