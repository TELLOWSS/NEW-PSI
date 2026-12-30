import type { FieldFlowNavigate } from '../config/psiFieldFlow';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { EvidenceScopePanel } from '../components/shared/EvidenceScopePanel';
import { QRCodeCanvas } from 'qrcode.react';
import { ensureHtml2Canvas } from '../utils/externalScripts';
import { emitPsiToast } from '../utils/psiToast';
import type { MonthlyGuidanceReport as StoredGuidanceData, SixMetricBreakdown, WorkerRecord } from '../types';
import { summarizeScoreMetricEvidence, type ScoreMetricEvidence, SCORE_EVIDENCE_VERSION } from '../utils/scoreMetricEvidence';
import { hasValidSafetyScore } from '../utils/coreMetrics';
import { FieldRadarChart } from '../components/charts/FieldRadarChart';
import { useAssessmentCycle } from '../hooks/useAssessmentCycle';
import { buildMonthlyFieldFollowupSummary, formatMonthlyFollowupEducationLines, getKoreanCalendarDay } from '../utils/monthlyFieldFollowup';
import { buildPracticeVerificationSummary, formatPracticeVerificationEducationLines } from '../utils/practiceVerification';
import {
    groupRecordsByAssessmentPeriod,
    resolveAssessmentPeriod,
    type AssessmentCycleCopy,
} from '../utils/assessmentCycle';
import {
    buildMonthlyGuidanceInsights,
    GUIDANCE_LANGUAGE_CODES,
    GUIDANCE_LANGUAGE_SPECS,
    type GuidanceLanguageCode,
    type MonthlyGuidanceInsights,
} from '../utils/monthlyGuidanceMultilingual';
import { MonthlyOnePageCard } from '../components/report/MonthlyOnePageCard';

interface Props { workerRecords: WorkerRecord[]; workspaceLinkedCount?: number; onNavigateToPage?: FieldFlowNavigate; embeddedInHub?: boolean; }

type GuidanceData = Omit<StoredGuidanceData, 'sixMetricTrends'> & { sixMetricTrends: { [K in keyof StoredGuidanceData['sixMetricTrends']]: number | null }; metricEvidence: ScoreMetricEvidence[] };
type MetricKey = keyof SixMetricBreakdown;
type ChartPoint = { month: string; value: number | null; label: string };

const metrics: Array<{ key: MetricKey; label: string; max: number; description: string }> = [
    { key: 'psychological', label: '응답 충실도', max: 10, description: '위험을 구체적으로 기록하는 경향' },
    { key: 'jobUnderstanding', label: '공종이해', max: 20, description: '본인 작업·도구·자재를 구체적으로 연결하는 수준' },
    { key: 'riskAssessmentUnderstanding', label: '위험성평가 이해', max: 20, description: '예정 작업의 위험요소와 대책을 연결하는 수준' },
    { key: 'proficiency', label: '숙련도', max: 30, description: '현장 경험이 반영된 실효성 있는 대책 수준' },
    { key: 'improvementExecution', label: '개선이행', max: 20, description: '직전 운영 주기의 교육·지적사항이 현재 작성내용과 실천행동에 반영되었는지 확인하는 지표' },
    { key: 'repeatViolationPenalty', label: '반복지적 보완', max: 30, description: '같은 위험요소나 불안전행동의 반복 여부를 다음 교육에 반영하기 위한 지표' },
];

const clean = (value: unknown) => String(value || '').replace(/\s+/g, ' ').trim();
const clampPercent = (value: number) => Math.max(0, Math.min(100, value));

const COMPLETED_ACTION_STORAGE_KEY = 'psi_guidance_completed_action_v1';

const getConfiguredSiteName = (records: readonly WorkerRecord[] = [], fallbackRecords: readonly WorkerRecord[] = []): string => {
    if (typeof window !== 'undefined') {
        try {
            const raw = window.localStorage.getItem('psi_app_settings');
            const siteName = raw ? (JSON.parse(raw) as { siteName?: unknown }).siteName : '';
            if (typeof siteName === 'string' && siteName.trim()) return siteName.trim();
        } catch {
            // Fall through to imported record metadata.
        }
    }
    for (const candidateList of [records, fallbackRecords]) {
        for (const r of candidateList) {
            const meta = (r.psiBigDataMeta || {}) as Record<string, unknown>;
            const metaSiteName = typeof meta.siteName === 'string' ? meta.siteName.trim() : '';
            if (metaSiteName) return metaSiteName;
            const metaSiteId = typeof meta.siteId === 'string' ? meta.siteId.trim() : '';
            if (metaSiteId) return metaSiteId;
            const rSiteId = typeof r.siteId === 'string' ? r.siteId.trim() : '';
            if (rSiteId) return rSiteId;
        }
    }
    return '현장명 미설정';
};

const readCompletedActionMap = (): Record<string, string> => {
    if (typeof window === 'undefined') return {};
    try {
        const raw = window.localStorage.getItem(COMPLETED_ACTION_STORAGE_KEY);
        const parsed = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
        return Object.fromEntries(
            Object.entries(parsed || {}).filter(([, value]) => typeof value === 'string'),
        ) as Record<string, string>;
    } catch {
        return {};
    }
};

const SparkLine: React.FC<{ points: ChartPoint[] }> = ({ points }) => {
    const width = 360;
    const height = 150;
    const padding = 22;
    const safePoints = points.length > 0 ? points : [{ month: '', value: null, label: '자료 대기' }];
    const max = Math.max(100, ...safePoints.map((point) => point.value ?? 0));
    const min = Math.min(0, ...safePoints.map((point) => point.value ?? 0));
    const range = max - min || 1;
    const xStep = safePoints.length > 1 ? (width - padding * 2) / (safePoints.length - 1) : 0;
    const coords = safePoints.map((point, index) => {
        const x = padding + index * xStep;
        const y = point.value === null ? null : height - padding - ((point.value - min) / range) * (height - padding * 2);
        return { ...point, x, y };
    });

    return (
        <svg viewBox={`0 0 ${width} ${height}`} className="h-40 w-full" role="img" aria-label="운영 주기별 위험인식 신호 변화 차트">
            <defs>
                <linearGradient id="monthlyTrackingGradient" x1="0" x2="0" y1="0" y2="1">
                    <stop offset="0%" stopColor="#2563eb" stopOpacity="0.22" />
                    <stop offset="100%" stopColor="#2563eb" stopOpacity="0.02" />
                </linearGradient>
            </defs>
            {[0, 25, 50, 75, 100].map((tick) => {
                const y = height - padding - ((tick - min) / range) * (height - padding * 2);
                return (
                    <g key={tick}>
                        <line x1={padding} x2={width - padding} y1={y} y2={y} stroke="#e2e8f0" strokeDasharray="4 5" />
                        <text x={4} y={y + 4} className="fill-slate-400 text-[10px] font-bold">{tick}</text>
                    </g>
                );
            })}
            {coords.map((point, index) => index > 0 && point.y !== null && coords[index - 1].y !== null ? <line key={point.month} x1={coords[index - 1].x} y1={coords[index - 1].y!} x2={point.x} y2={point.y} stroke="#2563eb" strokeWidth="4" /> : null)}
            {coords.map((point) => (
                <g key={`${point.month}-${point.value}`}>
                    {point.y !== null ? <circle cx={point.x} cy={point.y} r="5" fill="#ffffff" stroke="#2563eb" strokeWidth="3" /> : <text x={point.x} y={height / 2} textAnchor="middle" className="fill-slate-600 text-[12px]">자료 없음</text>}
                    <text x={point.x} y={height - 4} textAnchor="middle" className="fill-slate-500 text-[10px] font-bold">{point.label}</text>
                </g>
            ))}
        </svg>
    );
};

const TrackingAnalysisPanel: React.FC<{
    report: GuidanceData;
    monthlyPoints: ChartPoint[];
    delta: number | null;
    cycleCopy: AssessmentCycleCopy;
}> = ({ report, monthlyPoints, delta, cycleCopy }) => {
    const currentAverage = monthlyPoints[monthlyPoints.length - 1]?.value ?? null;
    const maxRiskCount = Math.max(1, ...report.topRiskFactors.map((risk) => risk.count));
    const weakestMetrics = metrics
        .map((metric) => {
            const value = report.sixMetricTrends[`${metric.key}Avg` as keyof GuidanceData['sixMetricTrends']];
            return { ...metric, value, percent: metric.max > 0 ? (Math.abs(value ?? 0) / metric.max) * 100 : 0 };
        })
        .filter(metric => metric.value !== null)
        .sort((a, b) => a.percent - b.percent)
        .slice(0, 3);
    const worsenedCount = report.repeatedIssues.filter((issue) => issue.trend === 'worsened' || issue.trend === 'same').length;
    const trendTone = delta === null ? 'text-slate-700' : delta > 0 ? 'text-emerald-700' : delta < 0 ? 'text-rose-700' : 'text-slate-700';
    const trendLabel = delta === null ? '비교 불가' : delta > 0 ? '개선 흐름' : delta < 0 ? '추가 확인' : '유지';

    return (
        <section data-monthly-guidance="tracking-analysis" className="grid gap-4 xl:grid-cols-[1.1fr_0.9fr]">
            <article data-monthly-guidance="trend-chart" className="rounded-2xl border border-blue-100 bg-white p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                        <p className="psi-eyebrow text-blue-700">{cycleCopy.shortLabel} 변화 차트</p>
                        <h3 className="psi-section-title mt-1">위험인식 신호 흐름</h3>
                    </div>
                    <div className="text-right">
                        <p className="psi-meta-label">현재 주기 평균</p>
                        <p className="psi-data-value mt-1 text-blue-700">{currentAverage ?? '산출 불가'}</p>
                    </div>
                </div>
                <div className="mt-3 rounded-2xl bg-slate-50 px-2 py-3">
                    <SparkLine points={monthlyPoints} />
                </div>
                <div className="mt-3 grid gap-2 sm:grid-cols-3">
                    {[
                        [`${cycleCopy.shortLabel} 판정`, trendLabel, trendTone],
                        [`${cycleCopy.previousCycleLabel} 차이`, delta === null ? '비교 불가' : `${delta >= 0 ? '+' : ''}${delta.toFixed(1)}`, trendTone],
                        ['분석 표본', `${report.analyzedRecords}건`, 'text-slate-800'],
                    ].map(([label, value, color]) => (
                        <div key={label} className="rounded-xl border border-slate-100 bg-slate-50 px-3 py-2">
                            <p className="psi-meta-label">{label}</p>
                            <p className={`mt-1 text-base font-extrabold ${color}`}>{value}</p>
                        </div>
                    ))}
                </div>
            </article>

            <article className="grid gap-4">
                <div data-monthly-guidance="risk-bars" className="rounded-2xl border border-rose-100 bg-white p-5">
                    <div className="flex items-center justify-between gap-3">
                        <h3 className="psi-section-title">반복 위험 막대 분석</h3>
                        <span className="rounded-full bg-rose-50 px-3 py-1 text-xs font-bold text-rose-700">{worsenedCount}개 유지·증가</span>
                    </div>
                    <div className="mt-4 space-y-3">
                        {report.topRiskFactors.length ? report.topRiskFactors.slice(0, 5).map((risk) => (
                            <div key={risk.riskName}>
                                <div className="flex flex-wrap justify-between gap-2 text-xs font-bold">
                                    <span className="min-w-0 break-words text-slate-700">{risk.riskName}</span>
                                    <span className="shrink-0 text-rose-700">{risk.count}건</span>
                                </div>
                                <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-slate-100">
                                    <div className="h-full rounded-full bg-rose-500" style={{ width: `${clampPercent((risk.count / maxRiskCount) * 100)}%` }} />
                                </div>
                            </div>
                        )) : <Empty />}
                    </div>
                </div>

                <div data-monthly-guidance="metric-bars" className="rounded-2xl border border-amber-100 bg-white p-5">
                    <h3 className="psi-section-title">보강 우선 지표 TOP3</h3>
                    <p className="psi-small-note mt-1">낮은 지표부터 다음 교육 문구와 예시를 보강합니다.</p>
                    <div className="mt-4 space-y-3">
                        {weakestMetrics.map((metric) => (
                            <div key={metric.key} className="rounded-xl border border-slate-100 bg-slate-50 px-3 py-3">
                                <div className="flex justify-between gap-3 text-xs font-bold">
                                    <span className="text-slate-800">{metric.label}</span>
                                    <span className="text-amber-700">{metric.value} / {metric.max}</span>
                                </div>
                                <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-white">
                                    <div className="h-full rounded-full bg-amber-500" style={{ width: `${clampPercent(metric.percent)}%` }} />
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            </article>
        </section>
    );
};

const createReport = (
    records: WorkerRecord[],
    previous: WorkerRecord[],
    insights: MonthlyGuidanceInsights,
    assessmentPeriodLabel: string,
    cycleCopy: AssessmentCycleCopy,
    siteName: string,
): GuidanceData => {
    const metricEvidence = summarizeScoreMetricEvidence(records);
    const average = (key: MetricKey) => metricEvidence.find(row => row.key === key)?.average ?? null;
    const previousInsights = buildMonthlyGuidanceInsights(previous);
    const prevRiskMap = new Map(previousInsights.topHazards.map((item) => [item.key, item.count]));
    const topRiskFactors = insights.topHazards.map((item) => ({
        riskName: item.riskName,
        count: item.count,
        relatedWorkTypes: item.relatedWorkTypes,
        guidanceMessage: item.guidanceMessage,
    }));
    const answers = records.flatMap((record) => (record.handwrittenAnswers || []).map((answer) => ({
        question: `${clean(answer.questionNumber) || '위험요소 및 안전대책'} · ${record.jobField || '미분류 공종'}`,
        answer: clean(answer.koreanTranslation || answer.answerText),
    }))).filter((item) => item.answer);
    const fallbackRisk = topRiskFactors[0]?.riskName || '작업 전 위험요소';
    const primaryHazardKey = insights.topHazards[0]?.key || 'fall';
    const repeatedIssues = insights.topHazards.map((risk) => {
        const before = prevRiskMap.get(risk.key) || 0;
        const trend = before === 0 ? 'new' : risk.count < before ? 'improved' : risk.count > before ? 'worsened' : 'same';
        return { issueName: risk.riskName, previousCount: before, currentCount: risk.count, trend: trend as 'new' | 'improved' | 'worsened' | 'same', guidanceMessage: trend === 'improved' ? '감소 흐름을 유지하고 실제 작업 전 확인까지 이어갑니다.' : '다음 교육에서 작업 상황과 실천행동을 함께 제시합니다.' };
    });
    const topCatKo = insights.voice.byCategory[0]?.label || '일반 안전 의견';
    return {
        siteName,
        educationMonth: cycleCopy.nextCycleLabel,
        basedOnAssessmentMonth: assessmentPeriodLabel,
        totalWorkers: insights.uniqueWorkerCount,
        analyzedRecords: records.length,
        overallSummary: `${assessmentPeriodLabel} ${cycleCopy.recordLabel} ${records.length}건(실제 제출 ${insights.submittedCount}건 · 미제출 ${insights.notSubmittedCount}건)을 익명화해 분석했습니다. 개인별 점수 공개 없이 현장 전체의 성장과 ${cycleCopy.nextCycleLabel} 안전 약속을 함께 확인합니다.`,
        topRiskFactors,
        goodWritingExamples: [...answers].sort((a, b) => b.answer.length - a.answer.length).slice(0, 2).map((item) => ({ ...item, example: item.answer, whyGood: '위험 상황과 행동이 구체적으로 연결되어 작업 전 확인에 활용할 수 있습니다.' })),
        poorWritingExamples: [...answers].sort((a, b) => a.answer.length - b.answer.length).slice(0, 2).map((item) => ({ question: item.question, example: item.answer, improvedExample: `${fallbackRisk}이 발생하는 위치와 작업 순서를 확인하고, 작업 전 차단조치와 보호구 상태를 확인한다.`, coachingPoint: '단어만 적기보다 언제·어디서·무엇을 확인할지 한 문장으로 작성합니다.' })),
        repeatedIssues,
        metricEvidence,
        sixMetricTrends: {
            psychologicalAvg: average('psychological'), jobUnderstandingAvg: average('jobUnderstanding'),
            riskAssessmentUnderstandingAvg: average('riskAssessmentUnderstanding'), proficiencyAvg: average('proficiency'),
            improvementExecutionAvg: average('improvementExecution'), repeatViolationPenaltyAvg: average('repeatViolationPenalty'),
        },
        nextMonthEducationFocus: topRiskFactors.slice(0, 3).map((risk) => `${risk.riskName}: ${risk.guidanceMessage}`),
        multilingualSummaries: GUIDANCE_LANGUAGE_CODES.map((code) => {
            const spec = GUIDANCE_LANGUAGE_SPECS[code];
            const hz = spec.hazards[primaryHazardKey];
            const catLabel = spec.categories[topCatKo] || topCatKo;
            const voiceLine = insights.voice.opinionTotal > 0
                ? spec.ui.voiceSummary(insights.voice.opinionTotal, insights.voice.immediateTotal, catLabel)
                : spec.ui.voiceEmpty;
            return {
                languageCode: code,
                summaryText: `[${spec.nativeName}] ${hz.label}: ${hz.action} / ${voiceLine} / ${spec.ui.promiseText}`,
                koVerificationText: code === 'ko' ? undefined : `[${GUIDANCE_LANGUAGE_SPECS.ko.hazards[primaryHazardKey].label}] ${GUIDANCE_LANGUAGE_SPECS.ko.hazards[primaryHazardKey].action}`,
            };
        }),
        createdAt: new Date().toISOString(),
    };
};

const MonthlyGuidanceReport: React.FC<Props> = ({ workerRecords, workspaceLinkedCount = 0, onNavigateToPage, embeddedInHub = false }) => {
    const { cycle, copy: cycleCopy } = useAssessmentCycle();
    const periodGroups = useMemo(() => {
        const groups = Array.from(groupRecordsByAssessmentPeriod(workerRecords, cycle).values())
            .sort((a, b) => b.period.startDate.localeCompare(a.period.startDate));
        if (groups.length > 0) return groups;
        const period = resolveAssessmentPeriod(new Date(), cycle);
        return [{ period, records: [] as WorkerRecord[] }];
    }, [cycle, workerRecords]);
    const [assessmentPeriodKey, setAssessmentPeriodKey] = useState(() => (
        typeof window === 'undefined' ? '' : new URLSearchParams(window.location.search).get('guidancePeriod') || ''
    ));
    const [radarMode, setRadarMode] = useState<'field' | 'team'>('field');
    const [showQr, setShowQr] = useState(true);
    const [cardLang, setCardLang] = useState<GuidanceLanguageCode>('ko');
    const [cardFits, setCardFits] = useState(true);
    const [isSavingPng, setIsSavingPng] = useState(false);
    const [completedActionsByPeriod, setCompletedActionsByPeriod] = useState<Record<string, string>>(() => readCompletedActionMap());
    const previewCardRef = useRef<HTMLElement>(null);
    const selectedPeriodIndex = Math.max(
        0,
        periodGroups.findIndex((group) => group.period.key === assessmentPeriodKey),
    );
    const selectedGroup = periodGroups[selectedPeriodIndex] || periodGroups[0];
    const previousGroup = periodGroups[selectedPeriodIndex + 1];
    const records = selectedGroup?.records || [];
    const previous = previousGroup?.records || [];
    const activePeriodKey = selectedGroup?.period.key || 'current';
    const completedActionNote = completedActionsByPeriod[activePeriodKey] || '';
    const assessmentPeriodLabel = selectedGroup?.period.label || cycleCopy.currentCycleLabel;
    const siteName = useMemo(
        () => getConfiguredSiteName(records, workerRecords),
        [records, workerRecords],
    );
    useEffect(() => {
        if (typeof window === 'undefined') return;
        try {
            window.localStorage.setItem(COMPLETED_ACTION_STORAGE_KEY, JSON.stringify(completedActionsByPeriod));
        } catch {
            // ignore storage quota errors
        }
    }, [completedActionsByPeriod]);
    const handleCompletedActionChange = (value: string) => {
        const clipped = value.slice(0, 80);
        setCompletedActionsByPeriod((prev) => ({
            ...prev,
            [activePeriodKey]: clipped,
        }));
    };
    const insights = useMemo(
        () => buildMonthlyGuidanceInsights(records, previous),
        [records, previous],
    );
    const report = useMemo(
        () => createReport(records, previous, insights, assessmentPeriodLabel, cycleCopy, siteName),
        [assessmentPeriodLabel, cycleCopy, insights, previous, records, siteName],
    );
    const printOnePageCards = (mode: 'single' | 'batch' | 'single-a3' | 'batch-a3') => {
        if (typeof window === 'undefined') return;
        const isA3 = mode.endsWith('-a3');
        let dynamicStyleEl = document.getElementById('mg-dynamic-page-size') as HTMLStyleElement | null;
        if (isA3) {
            if (!dynamicStyleEl) {
                dynamicStyleEl = document.createElement('style');
                dynamicStyleEl.id = 'mg-dynamic-page-size';
                document.head.appendChild(dynamicStyleEl);
            }
            dynamicStyleEl.textContent = '@media print { @page { size: A3 portrait; margin: 12mm; } }';
        } else if (dynamicStyleEl) {
            dynamicStyleEl.remove();
        }
        document.body.dataset.mgPrintMode = mode;
        let cleaned = false;
        let fallbackTimer = 0;
        let focusTimer = 0;
        const cleanup = () => {
            if (cleaned) return;
            cleaned = true;
            window.clearTimeout(fallbackTimer);
            window.clearTimeout(focusTimer);
            delete document.body.dataset.mgPrintMode;
            const styleNode = document.getElementById('mg-dynamic-page-size');
            if (styleNode) styleNode.remove();
            window.removeEventListener('afterprint', cleanup);
            window.removeEventListener('focus', handleFocusReturn);
        };
        const handleFocusReturn = () => {
            window.clearTimeout(focusTimer);
            focusTimer = window.setTimeout(cleanup, 1200);
        };
        window.addEventListener('afterprint', cleanup);
        window.addEventListener('focus', handleFocusReturn);
        window.print();
        // Generous fallback for older office PCs and mobile Safari async print previews.
        fallbackTimer = window.setTimeout(cleanup, 60000);
    };
    const saveCardAsPng = async () => {
        if (!previewCardRef.current || isSavingPng) return;
        setIsSavingPng(true);
        try {
            const html2canvas = await ensureHtml2Canvas().catch(() => null);
            if (!html2canvas) {
                emitPsiToast({ title: '이미지 저장 도구를 불러오지 못했습니다', detail: '잠시 후 다시 시도해 주세요.', tone: 'danger', durationMs: 5000 });
                return;
            }
            const sourceEl = previewCardRef.current;
            const canvas = await html2canvas(sourceEl, {
                scale: 2,
                backgroundColor: '#ffffff',
                useCORS: true,
                logging: false,
                onclone: (clonedDoc: Document) => {
                    const target = clonedDoc.querySelector(`[data-mg-a4-sheet="${cardLang}"]`) as HTMLElement | null;
                    if (target) {
                        target.style.boxShadow = 'none';
                        target.style.borderRadius = '12px';
                        target.style.maxWidth = '720px';
                        target.style.width = '720px';
                    }
                },
            });
            const dataUrl = canvas.toDataURL('image/png');
            const link = document.createElement('a');
            link.href = dataUrl;
            link.download = `PSI_월간계도_${activePeriodKey.replace(/[^a-zA-Z0-9_-]/g, '_')}_${cardLang}.png`;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            emitPsiToast({ title: 'PNG 1장 저장 완료', detail: '단체 채팅방이나 모바일로 바로 공유할 수 있습니다.', tone: 'success' });
        } catch {
            emitPsiToast({ title: 'PNG 저장에 실패했습니다', detail: '다시 시도하거나 A4 인쇄(PDF 저장)를 이용해 주세요.', tone: 'danger', durationMs: 5000 });
        } finally {
            setIsSavingPng(false);
        }
    };
    const monthlyFollowup = useMemo(() => buildMonthlyFieldFollowupSummary(workerRecords, {
        asOfDate: selectedGroup?.period.endDate || getKoreanCalendarDay(),
        periodStartDate: selectedGroup?.period.startDate,
    }), [workerRecords, selectedGroup?.period.endDate, selectedGroup?.period.startDate]);
    const practice = useMemo(() => buildPracticeVerificationSummary(workerRecords, {
        asOfDate: selectedGroup?.period.endDate || getKoreanCalendarDay(),
        periodStartDate: selectedGroup?.period.startDate,
    }), [workerRecords, selectedGroup?.period.endDate, selectedGroup?.period.startDate]);
    const monthlyChartPoints = useMemo<ChartPoint[]>(() => (
        periodGroups.slice(selectedPeriodIndex)
            .reverse()
            .slice(-6)
            .map((group) => {
                const scores = group.records.filter(hasValidSafetyScore).map(record => record.safetyScore);
                const value = scores.length
                    ? Number((scores.reduce((sum, score) => sum + score, 0) / scores.length).toFixed(1))
                    : null;
                return {
                    month: group.period.key,
                    value,
                    label: group.period.startDate.slice(5).replace('-', '.'),
                };
            })
    ), [periodGroups, selectedPeriodIndex]);
    const currentAverage = records.filter(hasValidSafetyScore).map(record => record.safetyScore);
    const previousAverage = previous.filter(hasValidSafetyScore).map(record => record.safetyScore);
    const currentScore = currentAverage.length ? currentAverage.reduce((sum, score) => sum + score, 0) / currentAverage.length : null;
    const previousScore = previousAverage.length ? previousAverage.reduce((sum, score) => sum + score, 0) / previousAverage.length : null;
    const monthlyDelta = currentScore === null || previousScore === null ? null : Number((currentScore - previousScore).toFixed(1));
    const weakest = metrics.filter(metric => metric.key !== 'repeatViolationPenalty').map((metric) => ({ ...metric, value: report.sixMetricTrends[`${metric.key}Avg` as keyof GuidanceData['sixMetricTrends']] })).filter(metric => metric.value !== null).sort((a, b) => a.value! / a.max - b.value! / b.max)[0];
    const downloadOutline = () => {
        const text = [`[PSI ${cycleCopy.reportLabel}] ${assessmentPeriodLabel}`, `기준자료: ${assessmentPeriodLabel}`, '', report.overallSummary, '', '위험요소 TOP5', ...report.topRiskFactors.map((r, i) => `${i + 1}. ${r.riskName} (${r.count}건) - ${r.guidanceMessage}`), '', `${cycleCopy.nextCycleLabel} 실천행동`, ...report.nextMonthEducationFocus.map((v) => `- ${v}`), '', '', ...formatMonthlyFollowupEducationLines(monthlyFollowup), '', ...formatPracticeVerificationEducationLines(practice), '', '※ 개인 실명·점수·순위는 교육자료에 포함하지 않습니다.'].join('\n');
        const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
        const link = document.createElement('a'); link.href = url; link.download = `PSI_${selectedGroup?.period.startDate || 'period'}_PPT브리핑개요.txt`; link.click(); URL.revokeObjectURL(url);
    };
    const copyLanguages = async () => {
        try {
            await navigator.clipboard.writeText((report.multilingualSummaries || []).map((v) => `[${v.languageCode.toUpperCase()}]\n${v.summaryText}`).join('\n\n'));
            emitPsiToast({ title: '다국어 계도 요약을 복사했습니다', tone: 'success' });
        } catch {
            emitPsiToast({ title: '복사에 실패했습니다', detail: '브라우저 클립보드 권한을 확인해 주세요.', tone: 'warning' });
        }
    };
    const qrValue = typeof window === 'undefined'
        ? `psi://guidance/${selectedGroup?.period.key || 'current'}`
        : `${window.location.origin}${window.location.pathname}?guidancePeriod=${encodeURIComponent(selectedGroup?.period.key || '')}`;

    return <div data-psi-screen="monthly-guidance" data-embedded-in-hub={embeddedInHub ? 'true' : undefined} className="min-w-0 overflow-x-clip space-y-5 pb-16">
        <style>{`@media print { .guidance-no-print { display:none !important; } .guidance-print { box-shadow:none !important; border:0 !important; } }`}</style>
        <section className="guidance-no-print rounded-3xl border border-sky-800 bg-gradient-to-br from-sky-950 via-slate-900 to-indigo-950 p-5 text-white shadow-xl">
            <p className="psi-eyebrow text-sky-300">PSI {cycleCopy.shortLabel} 교육 환류</p>
            <h2 className="psi-page-title mt-2 text-white">{cycleCopy.previousCycleLabel} 작성사항 기반 교육·조치 계도자료</h2>
            <p className="mt-2 max-w-4xl text-sm font-medium leading-7 text-slate-300">개인별 분석은 관리자 추적에만 사용하고, 교육 현장에는 익명화된 작성 경향·반복지적·개선 행동만 공유합니다.</p>
            <div className="mt-4 grid gap-2 sm:grid-cols-4">{['기록 수집·OCR 분석', '6대 지표·반복지적 추출', '익명 계도자료 공유', `${cycleCopy.nextCycleLabel} 작업 기준 기록`].map((v, i) => <div key={v} className="rounded-2xl border border-white/10 bg-white/10 p-3 text-xs font-semibold"><span className="mr-2 font-bold text-sky-300">{i + 1}</span>{v}</div>)}</div>
        </section>

        <section className="guidance-no-print grid gap-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm md:grid-cols-2">
            <label className="psi-item-title text-slate-700">{cycleCopy.basisLabel} 선택
                <select
                    value={selectedGroup?.period.key || ''}
                    onChange={(event) => setAssessmentPeriodKey(event.target.value)}
                    className="mt-2 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 font-semibold"
                >
                    {periodGroups.map((group) => (
                        <option key={group.period.key} value={group.period.key}>{group.period.label} 작성자료 기반</option>
                    ))}
                </select>
            </label>
            <div className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3">
                <p className="psi-item-title text-slate-700">환류 적용 시점</p>
                <p className="mt-2 text-base font-black text-slate-900">{cycleCopy.nextCycleLabel}</p>
                <p className="psi-small-note mt-1">{cycleCopy.scheduleDescription}</p>
            </div>
        </section>

        <main className="guidance-print min-w-0 overflow-hidden space-y-5 rounded-3xl border border-slate-200 bg-slate-50 p-4 shadow-sm sm:p-6">
            <header className="border-b border-slate-200 pb-5">
                <p className="psi-eyebrow text-indigo-600">{assessmentPeriodLabel} 작성자료 기반</p>
                <div className="mt-1 flex flex-wrap items-center justify-between gap-3">
                    <h2 className="psi-page-title">{cycleCopy.reportLabel}</h2>
                    <div className="flex flex-wrap gap-2">
                        {workspaceLinkedCount > 0 && (
                            <span className="rounded-full bg-sky-100 px-4 py-2 text-xs font-bold text-sky-900">
                                로컬 파일 연동 {workspaceLinkedCount.toLocaleString()}건 포함 (대조 전 잠정)
                            </span>
                        )}
                        <span className="rounded-full bg-emerald-100 px-4 py-2 text-xs font-bold text-emerald-800">실명·개인별 수치 제거 완료</span>
                        <span className="rounded-full bg-amber-100 px-4 py-2 text-xs font-bold text-amber-900">관리자 승인 전 초안</span>
                    </div>
                </div>
                <p className="psi-body-compact mt-2">{report.overallSummary}</p>
                <dl className="mt-4 grid gap-2 rounded-2xl border border-slate-200 bg-white p-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
                    <div><dt className="psi-meta-label">현장명</dt><dd className="mt-1 font-bold text-slate-900">{report.siteName}</dd></div>
                    <div><dt className="psi-meta-label">대상 구간 · 환류 시점</dt><dd className="mt-1 font-bold text-slate-900">{assessmentPeriodLabel} · {cycleCopy.nextCycleLabel}</dd></div>
                    <div><dt className="psi-meta-label">문서번호 · 버전</dt><dd className="mt-1 font-bold text-amber-800">미발급 · 초안</dd></div>
                    <div><dt className="psi-meta-label">관리자 승인</dt><dd className="mt-1 font-bold text-amber-800">승인자·승인일 미입력</dd></div>
                </dl>
                <p className="mt-2 text-xs font-semibold leading-5 text-amber-800">공식 발행 전 현장 ID, 집계 기준·제외 사유, 조치 담당자·기한, 교육자료 ID, 승인자·승인일과 수정이력을 연결해야 합니다.</p>
            </header>
            <EvidenceScopePanel source={workspaceLinkedCount > 0 ? `저장 기록 + 로컬 파일 연동 ${workspaceLinkedCount.toLocaleString()}건(대조 전 잠정) 및 관리자 후속조치·실천 확인 이력` : "현재 앱에 불러온 평가기록 및 관리자 후속조치·실천 확인 이력"}
                scope={`${assessmentPeriodLabel} 작성자료 · 후속조치에는 이전 평가기간의 미완료 이력 포함`}
                asOf={`${monthlyFollowup.asOfDate} (한국시간 집계 기준일) · 서버 최신성 미확인`}
                state="local" population={`선택 기간 평가기록 ${records.length}행 · 전체 현장 모집단 확인 전`}
                review="관리자 승인 전 초안 · 이력의 완료 상태와 실제 안전 확보는 별개"
                nextAction="원본·집계 기준·제외 사유와 담당자·기한·재점검 근거를 확인한 뒤 발행하세요."/>
            {records.length === 0 && (
                <section role="status" className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-amber-950">
                    <h3 className="psi-section-title">선택한 구간에 분석 기록이 없습니다.</h3>
                    <p className="psi-body-compact mt-2 text-amber-900">위험성평가 기록을 먼저 등록하고 관리자가 원문을 확인한 뒤 다시 열어 주세요. 빈 통계는 공식 자료로 발행하지 않습니다.</p>
                </section>
            )}
            <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{[['분석 건수', `${report.analyzedRecords}건`], ['참여 인원', `${report.totalWorkers}명`], ['가장 많이 나온 위험', report.topRiskFactors[0]?.riskName || '분석자료 없음'], ['가장 약한 지표', weakest?.label || '분석자료 없음']].map(([k, v]) => <div key={k} className="rounded-2xl border border-slate-200 bg-white p-4"><p className="psi-meta-label">{k}</p><p className="psi-card-title mt-2">{v}</p></div>)}</section>

            <section data-monthly-guidance="voice-feedback" className="rounded-2xl border border-sky-200 bg-white p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                        <p className="psi-eyebrow text-sky-700">시행령 제4조 제7호 · 의견 청취 환류</p>
                        <h3 className="psi-section-title mt-1">여러분의 의견, 이렇게 반영합니다</h3>
                        <p className="psi-small-note mt-1">개인 다짐 약속은 분리하고, 실제 현장 개선 요청·불편 의견만 모았습니다. 실명과 개인 순위는 공개하지 않습니다.</p>
                    </div>
                    <span className="rounded-full bg-sky-100 px-3 py-1 text-xs font-extrabold text-sky-900">
                        제안 {insights.voice.opinionTotal}건 · 긴급 {insights.voice.immediateTotal}건
                    </span>
                </div>
                <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {[
                        ['제출 기록지', `${insights.voice.submittedTotal}건`, 'text-slate-900'],
                        ['의견 청취(제안)', `${insights.voice.opinionTotal}건`, 'text-sky-700'],
                        ['긴급 현장확인', `${insights.voice.immediateTotal}건`, 'text-rose-700'],
                        ['개인 다짐 분리', `${insights.voice.personalOnlyTotal}건`, 'text-emerald-700'],
                    ].map(([label, val, tone]) => (
                        <div key={label} className="rounded-xl border border-slate-100 bg-slate-50 p-3">
                            <p className="psi-meta-label">{label}</p>
                            <p className={`mt-1 text-xl font-black ${tone}`}>{val}</p>
                        </div>
                    ))}
                </div>
                {insights.voice.clusters.length > 0 ? (
                    <div className="mt-3 grid gap-2 md:grid-cols-3">
                        {insights.voice.clusters.slice(0, 3).map((cluster) => (
                            <article key={cluster.clusterKey} className="rounded-xl border border-sky-100 bg-sky-50 p-3">
                                <div className="flex items-center justify-between gap-2">
                                    <p className="text-sm font-black text-sky-950 break-words">{cluster.label}</p>
                                    <span className="shrink-0 rounded-full bg-white px-2 py-0.5 text-xs font-bold text-sky-800">{cluster.total}건</span>
                                </div>
                                <p className="mt-1 text-xs font-semibold text-slate-600">
                                    긴급 {cluster.immediateCount}건 · 조치·회신 {cluster.completedCount}건
                                </p>
                            </article>
                        ))}
                    </div>
                ) : (
                    <p className="psi-small-note mt-3">선택 기간에 접수된 별도 현장 제안이 아직 없습니다. 불편·위험한 곳은 언제든 기록지에 적어 주세요.</p>
                )}
            </section>

            <section data-monthly-guidance="nationality-growth" className="rounded-2xl border border-emerald-200 bg-white p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                        <p className="psi-eyebrow text-emerald-700">국적별 익명 집단 성장 · 상향 평준화</p>
                        <h3 className="psi-section-title mt-1">모든 국적 근로자의 참여와 이해도 흐름</h3>
                        <p className="psi-small-note mt-1">
                            개인 특정 방지를 위해 5명 미만 소수 국적은 ‘기타·소수 국적’으로 묶어 표시하며, 개별 모국어 1장 카드는 아래에서 12개 언어 모두 별도 출력할 수 있습니다.
                        </p>
                    </div>
                    {insights.minorityNationalitiesCount > 0 && (
                        <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-800">
                            소수 국적 {insights.minorityNationalitiesCount}개 그룹 통합 보호 중
                        </span>
                    )}
                </div>
                {insights.nationalityRows.length > 0 ? (
                    <div className="mt-4 overflow-x-auto">
                        <table className="w-full min-w-[620px] border-collapse text-left text-sm">
                            <thead>
                                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-bold text-slate-600">
                                    <th className="px-3 py-2.5">국적 구분</th>
                                    <th className="px-3 py-2.5 text-right">제출 / 전체</th>
                                    <th className="px-3 py-2.5 text-right">참여율</th>
                                    <th className="px-3 py-2.5 text-right">직전 대비</th>
                                    <th className="px-3 py-2.5 text-right">문항 작성률</th>
                                    <th className="px-3 py-2.5 text-right">구체성 3단계</th>
                                    <th className="px-3 py-2.5 text-right">의견 제안</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-100">
                                {insights.nationalityRows.map((row) => (
                                    <tr key={row.nationality} className={row.isMinorityGroup ? 'bg-slate-50/70' : ''}>
                                        <td className="px-3 py-2.5 font-bold text-slate-900">
                                            {row.nationality}
                                            {row.isMinorityGroup && (
                                                <span className="ml-1.5 text-[11px] font-semibold text-slate-500">(5명 미만 보호 통합)</span>
                                            )}
                                        </td>
                                        <td className="px-3 py-2.5 text-right tabular-nums text-slate-700">
                                            {row.submitted} / {row.rosterTotal}건
                                        </td>
                                        <td className="px-3 py-2.5 text-right font-extrabold tabular-nums text-emerald-700">
                                            {row.participationRate.toFixed(1)}%
                                        </td>
                                        <td className={`px-3 py-2.5 text-right font-bold tabular-nums ${
                                            row.deltaParticipation === null ? 'text-slate-400' : row.deltaParticipation > 0 ? 'text-emerald-700' : row.deltaParticipation < 0 ? 'text-rose-700' : 'text-slate-600'
                                        }`}>
                                            {row.deltaParticipation === null ? '비교 대기' : `${row.deltaParticipation > 0 ? '+' : ''}${row.deltaParticipation.toFixed(1)}%p`}
                                        </td>
                                        <td className="px-3 py-2.5 text-right tabular-nums text-slate-700">
                                            {row.completionRate === null ? '—' : `${row.completionRate.toFixed(1)}%`}
                                        </td>
                                        <td className="px-3 py-2.5 text-right tabular-nums text-slate-700">
                                            {row.level3Rate === null ? '—' : `${row.level3Rate.toFixed(1)}%`}
                                        </td>
                                        <td className="px-3 py-2.5 text-right font-bold tabular-nums text-sky-700">
                                            {row.proposals}건
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                ) : <Empty />}
            </section>

            <section data-monthly-guidance="field-followup" className="rounded-2xl border border-amber-200 bg-white p-5">
                <div className="flex flex-col gap-2 md:flex-row md:items-start md:justify-between">
                    <div>
                        <p className="psi-eyebrow text-amber-700">실제 조치 기록 기반 · 월간 환류</p>
                        <h3 className="psi-section-title mt-1">미완료 조치·재확인 → 다음 교육 중점사항</h3>
                        <p className="psi-small-note mt-1">집계 기준일 {monthlyFollowup.asOfDate}. 선택한 평가기간 이전의 미완료 건도 이월해 확인합니다. 교육용 익명 집계로 개인별 제재·공식 위험등급에 사용하지 않습니다.</p>
                        {monthlyFollowup.conflictingRecords > 0 && <p role="alert" className="mt-2 text-sm font-bold text-amber-800">조치 이력 내용이 충돌한 기록 {monthlyFollowup.conflictingRecords}건은 집계에서 제외했습니다. 원본을 확인해 주세요.</p>}
                    </div>
                    <span className="rounded-xl bg-amber-50 px-3 py-2 text-xs font-bold text-amber-900">현장 확인 자료 · 공식 상등급과 별개</span>
                </div>
                <div className="mt-4 grid grid-cols-2 gap-2 lg:grid-cols-5">
                    {[
                        ['후속조치 등록', monthlyFollowup.totalCases],
                        ['미완료', monthlyFollowup.unresolved],
                        ['기한 초과', monthlyFollowup.overdue],
                        ['재개방 이력', monthlyFollowup.reopened],
                        ['이전 주기 이월', monthlyFollowup.carriedOver],
                    ].map(([label, count]) => (
                        <div key={label} className="rounded-xl bg-slate-50 p-3">
                            <p className="psi-meta-label">{label}</p>
                            <p className="mt-1 text-xl font-black text-slate-900">{count}건</p>
                        </div>
                    ))}
                </div>
                {monthlyFollowup.educationFocus.length ? (
                    <div className="mt-4 grid gap-2 lg:grid-cols-3">
                        {monthlyFollowup.educationFocus.map((line, index) => (
                            <article key={line} className="rounded-xl border border-amber-200/70 bg-amber-50 p-3">
                                <p className="text-[11px] font-black text-amber-800">다음 교육 확인사항 {index + 1}</p>
                                <p className="mt-1 text-sm font-semibold leading-6 text-slate-800">{line}</p>
                            </article>
                        ))}
                    </div>
                ) : <p className="psi-small-note mt-3">현재 기준일에 등록된 미완료·재개방 확인항목이 없습니다. 이는 위험이 없거나 실제 조치가 모두 완료되었다는 증명이 아닙니다.</p>}
                <p className="psi-small-note mt-3">위 수치는 근로자 자기기입이 아니라 관리자가 별도로 기록한 조치 이력에 근거합니다. 재개방은 반복 위반 판정이 아닙니다. 담당자·임시통제·완료 증빙은 현장 관리 기록에서 확인하세요.</p>
            </section>
            <section data-monthly-guidance="practice-verification" className="rounded-2xl border border-emerald-200 bg-white p-5">
                <p className="psi-eyebrow text-emerald-700">교육 후 실천 확인 기록 · 계도용 익명 집계</p>
                <h3 className="psi-section-title mt-1">교육과 현장 실천 관찰은 별도로 확인합니다</h3>
                <p className="psi-small-note mt-1">집계 기준일 {practice.asOfDate} · 교육 전달 또는 이해 확인만으로 보호구 착용·조치 완료를 인정하지 않습니다.</p>
                {practice.conflictingRecords > 0 && <p role="alert" className="mt-2 text-sm font-bold text-amber-800">실천 확인 이력 내용이 충돌한 기록 {practice.conflictingRecords}건은 집계에서 제외했습니다. 원본을 확인해 주세요.</p>}
                <div className="mt-4 grid grid-cols-2 gap-2 md:grid-cols-5">
                    {[
                        ['교육 전달', practice.educationDelivered, '회'],
                        ['이해 확인', practice.understandingConfirmed, '회'],
                        ['현장 관찰', practice.fieldObserved, '회'],
                        ['재확인 필요', practice.needsFieldRecheck, '건'],
                        ['기한 초과', practice.overdueFieldRecheck, '건'],
                    ].map(([label, value, unit]) => (
                        <div key={label} className="rounded-xl border border-emerald-200/70 bg-emerald-50 p-3">
                            <p className="psi-meta-label">{label}</p>
                            <p className="mt-1 text-xl font-black text-slate-900">{value}{unit}</p>
                        </div>
                    ))}
                </div>
                {practice.educationFocus.length > 0 ? (
                    <div className="mt-3 grid gap-2 lg:grid-cols-3">
                        {practice.educationFocus.map(line => <p key={line} className="rounded-xl border border-amber-200/70 bg-amber-50 p-3 text-xs font-bold leading-5 text-amber-900">{line}</p>)}
                    </div>
                ) : <p className="psi-small-note mt-3">별도 등록된 미해소 관찰 건이 없습니다. 미확인 근로자를 안전하다고 추정하지 않습니다.</p>}
                <p className="psi-small-note mt-3">재확인 필요는 현장 행동 관찰에서 파생된 신호입니다. 실제 현장 조치 완료·공식 위험등급과는 별개의 자료입니다.</p>
            </section>
            <TrackingAnalysisPanel report={report} monthlyPoints={monthlyChartPoints} delta={monthlyDelta} cycleCopy={cycleCopy} />
            <section data-monthly-guidance="group-radar" className="rounded-2xl border border-indigo-100 bg-white p-5">
                <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                    <div>
                        <p className="psi-eyebrow text-indigo-700">공종·팀 레이더 분석</p>
                        <h3 className="psi-section-title mt-1">위험인식 신호와 응답 일관성 비교</h3>
                        <p className="psi-body-compact mt-1">
                            레이더차트를 {cycleCopy.trackingLabel}에 연결했습니다. 공종별 흐름과 팀별 편차를 같은 화면에서 전환해 확인합니다.
                        </p>
                    </div>
                    <div className="inline-flex rounded-2xl border border-slate-200 bg-slate-50 p-1">
                        {[
                            ['field', '공종별'],
                            ['team', '팀별'],
                        ].map(([mode, label]) => (
                            <button
                                key={mode}
                                type="button"
                                onClick={() => setRadarMode(mode as 'field' | 'team')}
                                className={`min-h-10 rounded-xl px-4 text-sm font-bold transition ${
                                    radarMode === mode
                                        ? 'bg-slate-950 text-white shadow-sm'
                                        : 'text-slate-600 hover:bg-white'
                                }`}
                            >
                                {label}
                            </button>
                        ))}
                    </div>
                </div>
                <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,0.65fr)]">
                    <div className="h-[320px] min-w-0 overflow-hidden rounded-2xl border border-slate-100 bg-slate-50 p-3">
                        <FieldRadarChart records={records} mode={radarMode} />
                    </div>
                    <div className="min-w-0 rounded-2xl border border-slate-100 bg-slate-50 p-4">
                        <p className="psi-meta-label text-slate-700">해석 기준</p>
                        <div className="mt-3 space-y-3">
                            {[
                                ['평균 위험인식 신호', '작성된 위험성평가 기록의 평균 흐름입니다. 낮은 축은 다음 교육의 우선 보강 대상입니다.'],
                                ['응답 일관성 지수', '같은 공종·팀 안에서 응답 편차가 큰지 확인합니다. 편차가 크면 교육 전달 방식이나 작업 이해도 차이를 점검합니다.'],
                                [radarMode === 'team' ? '팀별 비교' : '공종별 비교', radarMode === 'team' ? '팀장 기준으로 묶어 팀별 편차를 봅니다. 팀명이 없으면 분석에서 제외됩니다.' : '공종 기준으로 묶어 어떤 작업군에 교육 보강이 필요한지 봅니다.'],
                            ].map(([title, body]) => (
                                <div key={title} className="rounded-xl bg-white px-3 py-3">
                                    <p className="psi-item-title">{title}</p>
                                    <p className="psi-small-note mt-1">{body}</p>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>
            </section>
            <section className="grid gap-5 lg:grid-cols-2">
                <ReportBox title="많이 나온 위험요소 TOP5">{report.topRiskFactors.length ? report.topRiskFactors.map((risk, i) => <div key={risk.riskName} className="rounded-xl bg-slate-50 p-3"><div className="flex justify-between gap-3"><p className="psi-item-title">{i + 1}. {risk.riskName}</p><b className="text-rose-700">{risk.count}건</b></div><p className="psi-small-note mt-1">{risk.relatedWorkTypes.join(' · ')}</p><p className="mt-2 text-sm font-medium leading-6 text-slate-700">{risk.guidanceMessage}</p></div>) : <Empty />}</ReportBox>
                <ReportBox title="반복지적 개선관리">{report.repeatedIssues.length ? report.repeatedIssues.map((issue) => <div key={issue.issueName} className="rounded-xl border border-slate-100 p-3"><div className="flex justify-between gap-3"><b className="psi-item-title">{issue.issueName}</b><span className="text-xs font-bold text-amber-700">{issue.previousCount || 0} → {issue.currentCount || 0}</span></div><p className="psi-small-note mt-1 text-slate-600">{issue.guidanceMessage}</p></div>) : <Empty />}</ReportBox>
            </section>
            <ReportBox title="좋은 작성 예시 vs 미흡 작성 예시" subtitle="개인정보는 제거하고 공종과 작성 방식만 공유합니다."><div className="grid gap-4 lg:grid-cols-2"><Examples title="좋은 작성 예시" color="emerald" items={report.goodWritingExamples.map((v) => ({ head: v.question, body: `“${v.example}”`, foot: v.whyGood }))} /><Examples title="미흡 작성 예시와 개선안" color="amber" items={report.poorWritingExamples.map((v) => ({ head: v.question, body: `미흡: “${v.example}”\n개선: “${v.improvedExample}”`, foot: v.coachingPoint }))} /></div></ReportBox>
            <ReportBox title={`6대 지표 ${cycleCopy.shortLabel} 변화`}><p className="rounded-xl bg-indigo-50 p-3 text-sm font-semibold leading-7 text-indigo-900">6대 지표는 근로자를 징계하거나 순위를 매기기 위한 점수가 아니라, {cycleCopy.frequencyLabel} 작성되는 {cycleCopy.recordLabel}를 통해 현장 전체의 위험 인식 수준과 개선 흐름을 정량적으로 확인하기 위한 교육·계도 지표입니다.</p><p className="mt-3 text-sm">현재 선택한 작성자료의 유효값만 항목별 평균합니다. 결측은 0점이 아니며 반복위반 감점은 낮을수록 작습니다. 집계 기준 {SCORE_EVIDENCE_VERSION}. 기획서의 6개 안전 관점과 다른 기존 평가점수입니다.</p><div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">{metrics.map((m) => { const value = report.sixMetricTrends[`${m.key}Avg` as keyof GuidanceData['sixMetricTrends']]; return <div key={m.key} className="rounded-xl border border-slate-200 p-4"><div className="flex justify-between text-sm font-bold"><span>{m.label}</span><span>{value === null ? '산출 불가' : `${value} / ${m.max}`}</span></div><div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-indigo-500" style={{ width: `${Math.min(100, Math.round(Math.abs(value ?? 0) / m.max * 100))}%` }} /></div><p className="psi-small-note mt-2">{m.description}</p><p className="text-sm mt-2">{(() => { const row = report.metricEvidence.find(item => item.key === m.key)!; return `유효 ${row.valid}/${row.total}개 평가 · 결측 ${row.missing} · 제외 ${row.excluded}`; })()}</p></div>; })}</div></ReportBox>
            <section className="rounded-2xl bg-slate-900 p-5 text-white"><h3 className="psi-section-title text-white">{cycleCopy.nextCycleLabel} 개선해야 할 실천행동</h3><ul className="mt-3 space-y-2 text-sm font-medium leading-7 text-slate-200">{report.nextMonthEducationFocus.length ? report.nextMonthEducationFocus.map((v) => <li key={v}>• {v}</li>) : <li>• 분석자료 수집 후 교육 중점 행동을 생성합니다.</li>}</ul></section>
        </main>

        {onNavigateToPage&&<nav aria-label="교육·리포트 후속 업무" className="guidance-no-print rounded-2xl border border-sky-200 bg-sky-50 p-4 dark:border-sky-800 dark:bg-slate-900">
          <p className="text-sm font-black text-sky-900 dark:text-sky-100">자료는 한 번 검토하고, 필요한 결과물로 이어서 작업합니다.</p>
          <p className="mt-1 text-xs leading-5 text-sky-800 dark:text-sky-200">여기는 익명 계도 요약입니다. 5단계 전파교육 제작·개인 보호 리포트·교육 환류는 각각 별도 검토와 출력 절차가 있으며 승인 상태나 첨부자료를 자동 복사하지 않습니다.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={()=>onNavigateToPage('education-return', 'education-feedback')} className="min-h-11 rounded-xl border border-sky-300 bg-white px-4 py-2 text-sm font-bold text-sky-900 dark:bg-slate-800 dark:text-sky-100">교육 환류 전체 흐름</button>
            <button type="button" onClick={()=>onNavigateToPage('a4-education-material')} className="min-h-11 rounded-xl border border-sky-300 bg-white px-4 py-2 text-sm font-bold text-sky-900 dark:bg-slate-800 dark:text-sky-100">5단계 A4 교육자료 제작</button>
            <button type="button" onClick={()=>onNavigateToPage('reports')} className="min-h-11 rounded-xl border border-sky-300 bg-white px-4 py-2 text-sm font-bold text-sky-900 dark:bg-slate-800 dark:text-sky-100">관리자 안전 리포트</button>
          </div>
        </nav>}
        <section data-monthly-guidance="one-page-multilingual" className="guidance-no-print rounded-2xl border border-indigo-200 bg-white p-5 shadow-sm space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                    <p className="psi-eyebrow text-indigo-700">근로자 배포 전용 · 12개 언어 ‘진짜 1장’ 포스터</p>
                    <h3 className="psi-section-title mt-1">국적별 A4 한 장 모국어 계도 카드</h3>
                    <p className="psi-small-note mt-1">
                        2페이지로 넘어가지 않도록 핵심 위험 TOP3·의견 반영·성장 한 줄·위험 시 3단계 행동만 담았습니다. 글자를 줄이지 않고 언어별 줄간격·줄바꿈 규칙으로 잘림을 막습니다.
                    </p>
                </div>
                <span className={`mg-a4-fit-badge ${cardFits ? 'is-ok' : 'is-warn'}`} role="status">
                    {cardFits ? '✓ A4 1장 적정 (넘침 없음)' : '⚠ 분량 초과 확인 필요'}
                </span>
            </div>
            <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="모국어 계도 카드 언어 선택">
                {GUIDANCE_LANGUAGE_CODES.map((code) => {
                    const spec = GUIDANCE_LANGUAGE_SPECS[code];
                    const active = cardLang === code;
                    return (
                        <button
                            key={code}
                            type="button"
                            role="tab"
                            aria-selected={active}
                            onClick={() => setCardLang(code)}
                            className={`min-h-10 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
                                active
                                    ? 'border-indigo-700 bg-indigo-700 text-white shadow-sm'
                                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                            }`}
                        >
                            <span>{spec.labelKo}</span>
                            <span className={`ml-1 text-[10px] ${active ? 'text-indigo-100' : 'text-slate-500'}`}>
                                {spec.code.toUpperCase()}
                            </span>
                        </button>
                    );
                })}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700">
                <span>
                    현재 선택: <b>{GUIDANCE_LANGUAGE_SPECS[cardLang].nativeName} ({GUIDANCE_LANGUAGE_SPECS[cardLang].labelKo})</b>
                    {' · '}
                    <span className={GUIDANCE_LANGUAGE_SPECS[cardLang].reviewBadge === '사전 검증' ? 'text-emerald-700' : 'text-sky-700'}>
                        {GUIDANCE_LANGUAGE_SPECS[cardLang].reviewBadge}
                    </span>
                </span>
                <label className="inline-flex cursor-pointer items-center gap-1.5">
                    <input type="checkbox" checked={showQr} onChange={(e) => setShowQr(e.target.checked)} />
                    <span>카드 하단 QR 포함 (관리자 권한용 · 동일 기기/로그인 필요)</span>
                </label>
            </div>
            <label className="block rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs font-bold text-emerald-950">
                <span>이달 대표 조치 완료 1줄 (전 언어 카드 공통 표시 · 선택 · 개인정보 입력 금지)</span>
                <input
                    type="text"
                    value={completedActionNote}
                    onChange={(e) => handleCompletedActionChange(e.target.value)}
                    maxLength={80}
                    placeholder="예: 102동 비계 발판 물기 제거 및 난간 보강 완료"
                    className="mt-1.5 w-full rounded-lg border border-emerald-300 bg-white px-3 py-2 text-sm font-semibold text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none"
                />
            </label>
            <div className="mg-a4-wrap">
                <MonthlyOnePageCard
                    cardRef={previewCardRef}
                    language={cardLang}
                    siteName={report.siteName}
                    periodLabel={assessmentPeriodLabel}
                    insights={insights}
                    completedActionNote={completedActionNote}
                    qrValue={qrValue}
                    showQr={showQr}
                    onFitStatus={setCardFits}
                />
            </div>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                <Action label={`${GUIDANCE_LANGUAGE_SPECS[cardLang].labelKo} A4 1장 인쇄`} onClick={() => printOnePageCards('single')} color="bg-indigo-700 hover:bg-indigo-800" />
                <Action label="A3 큰 글씨 인쇄 (고령·게시용)" onClick={() => printOnePageCards('single-a3')} color="bg-amber-700 hover:bg-amber-800" />
                <Action label="12개 언어 전체 A4 인쇄" onClick={() => printOnePageCards('batch')} color="bg-slate-900 hover:bg-slate-800" />
                <Action label={isSavingPng ? 'PNG 저장 중...' : '카톡 공유용 PNG 1장 저장'} onClick={() => void saveCardAsPng()} color="bg-emerald-700 hover:bg-emerald-800" />
            </div>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                <Action label="12개 언어 전체 A3 큰 글씨 인쇄" onClick={() => printOnePageCards('batch-a3')} color="bg-amber-800 hover:bg-amber-900" />
                <Action label="12개 언어 요약 복사" onClick={() => void copyLanguages()} color="bg-teal-700 hover:bg-teal-800" />
                <Action label="관리자 상세 전체 인쇄" onClick={() => window.print()} color="bg-sky-700 hover:bg-sky-800" />
            </div>
        </section>

        {typeof document !== 'undefined' && createPortal(
            <>
                <div className="mg-a4-print-portal" aria-hidden="true">
                    <MonthlyOnePageCard
                        language={cardLang}
                        siteName={report.siteName}
                        periodLabel={assessmentPeriodLabel}
                        insights={insights}
                        completedActionNote={completedActionNote}
                        qrValue={qrValue}
                        showQr={showQr}
                        paperSize="a4"
                        forBatchPrint={true}
                    />
                </div>
                <div className="mg-a4-batch-portal" aria-hidden="true">
                    {GUIDANCE_LANGUAGE_CODES.map((code) => (
                        <MonthlyOnePageCard
                            key={code}
                            language={code}
                            siteName={report.siteName}
                            periodLabel={assessmentPeriodLabel}
                            insights={insights}
                            completedActionNote={completedActionNote}
                            qrValue={qrValue}
                            showQr={showQr}
                            paperSize="a4"
                            forBatchPrint={true}
                        />
                    ))}
                </div>
                <div className="mg-a3-print-portal" aria-hidden="true">
                    <MonthlyOnePageCard
                        language={cardLang}
                        siteName={report.siteName}
                        periodLabel={assessmentPeriodLabel}
                        insights={insights}
                        completedActionNote={completedActionNote}
                        qrValue={qrValue}
                        showQr={showQr}
                        paperSize="a3"
                        forBatchPrint={true}
                    />
                </div>
                <div className="mg-a3-batch-portal" aria-hidden="true">
                    {GUIDANCE_LANGUAGE_CODES.map((code) => (
                        <MonthlyOnePageCard
                            key={`a3-${code}`}
                            language={code}
                            siteName={report.siteName}
                            periodLabel={assessmentPeriodLabel}
                            insights={insights}
                            completedActionNote={completedActionNote}
                            qrValue={qrValue}
                            showQr={showQr}
                            paperSize="a3"
                            forBatchPrint={true}
                        />
                    ))}
                </div>
            </>,
            document.body,
        )}

        <section className="guidance-no-print rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"><h3 className="psi-section-title">교육용 공유자료 생성</h3><p className="psi-body-compact mt-1">개인 식별정보 없이 현장 전체 계도용 자료만 생성합니다. 승인 전 초안은 현장 교육에 사용하지 마세요.</p><div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3"><Action label="PPT 브리핑 개요" onClick={downloadOutline} color="bg-indigo-600" /><Action label="다국어 요약 복사" onClick={() => void copyLanguages()} color="bg-emerald-700 hover:bg-emerald-800" /><Action label="QR 파일럿 보기" onClick={() => setShowQr((v) => !v)} color="bg-sky-600" /></div>{showQr && <div className="mt-4 flex flex-col items-center rounded-2xl border border-sky-200 bg-sky-50 p-5"><QRCodeCanvas value={qrValue} size={180} includeMargin /><p className="psi-small-note mt-3 font-bold text-sky-900">관리자 권한용 · {assessmentPeriodLabel} 익명 계도자료</p><p className="mt-1 text-xs font-semibold text-sky-700">동일한 PSI 로그인 권한 및 로컬 데이터가 있는 기기에서 열 수 있습니다.</p></div>}</section>
    </div>;
};

const ReportBox: React.FC<{ title: string; subtitle?: string; children: React.ReactNode }> = ({ title, subtitle, children }) => <section className="rounded-2xl border border-slate-200 bg-white p-5"><h3 className="psi-section-title">{title}</h3>{subtitle && <p className="psi-body-compact mt-1">{subtitle}</p>}<div className="mt-4 space-y-3">{children}</div></section>;
const Empty = () => <p className="psi-body-compact">선택한 운영 구간의 분석자료가 없습니다.</p>;
const Examples: React.FC<{ title: string; color: 'emerald' | 'amber'; items: Array<{ head: string; body: string; foot: string }> }> = ({ title, color, items }) => {
    const titleClass = color === 'emerald' ? 'text-emerald-700' : 'text-amber-700';
    const cardClass = color === 'emerald'
        ? 'border-emerald-200 bg-emerald-50'
        : 'border-amber-200 bg-amber-50';
    return <div className="space-y-3"><p className={`psi-item-title ${titleClass}`}>{title}</p>{items.length ? items.map((v, i) => <article key={`${v.head}-${i}`} className={`whitespace-pre-line rounded-2xl border p-4 ${cardClass}`}><p className={`psi-small-note ${titleClass}`}>{v.head}</p><p className="mt-2 font-semibold leading-7 text-slate-900">{v.body}</p><p className="psi-small-note mt-2 text-slate-600">{v.foot}</p></article>) : <Empty />}</div>;
};const Action: React.FC<{ label: string; onClick: () => void; color: string }> = ({ label, onClick, color }) => <button type="button" onClick={onClick} className={`psi-action-label ${color} rounded-xl px-4 py-3 text-white`}>{label}</button>;

export default MonthlyGuidanceReport;
