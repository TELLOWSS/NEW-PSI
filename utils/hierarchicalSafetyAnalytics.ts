import type { WorkerRecord } from '../types';
import {
    getCoreMetricMonthKey,
    getCoreMetricWorkerKey,
    hasValidSafetyScore,
    isOperationalWorkerRecord,
} from './coreMetrics';
import { readManagedNexusSites } from './nexusSiteRegistry';
import { calculateValidScoreDeviation } from './performanceScoreSignals';
import { getSafetyLevelThresholds } from './safetyLevelUtils';
import { PSI_APP_SETTINGS_STORAGE_KEY } from './assessmentCycle';
import { escapeSpreadsheetCsvCell } from './spreadsheetCsv';
import {
    createPortableWorkerId,
    getWorkerTrackingCandidateIdentityKey,
    getWorkerUuidValue,
    normalizeNationality,
} from './workerIdentity';

export type IdentityLinkMode = 'confirmed' | 'candidate_name_nationality';

export type SiteVerdictTier = 'stable' | 'watch' | 'intervene';
export type TradeVerdictTier = 'leveled_up' | 'gap_warning' | 'declining' | 'urgent_tbm';
export type WorkerCohort =
    | 'immediate_care'
    | 'drop_alert'
    | 'coaching_unsubmitted'
    | 'rising_growth'
    | 'steady_stable';
export type SampleConfidence = '충분' | '보통' | '초기 표본';

export interface MonthlyProgressionPoint {
    month: string;
    recordCount: number;
    workerCount: number;
    submittedCount: number;
    nonSubmittedCount: number;
    participationRate: number;
    mean: number;
    submittedMean: number;
    stdDev: number;
    highRiskRate: number;
    upwardLevelingIndex: number;
}

export interface SiteAnalyticsSummary {
    siteName: string;
    recordCount: number;
    workerCount: number;
    monthCount: number;
    tradeCount: number;
    submittedCount: number;
    nonSubmittedCount: number;
    participationRate: number;
    averageScore: number;
    submittedAverageScore: number;
    medianScore: number;
    stdDev: number;
    upwardLevelingIndex: number;
    highRiskCount: number;
    highRiskRate: number;
    advancedRate: number;
    slopePerMonth: number;
    deltaRecentVsPrev: number | null;
    monthlySeries: MonthlyProgressionPoint[];
    topWeakKeywords: Array<{ word: string; count: number }>;
    verdictTier: SiteVerdictTier;
    verdictLabel: string;
    rationale: string;
    recommendedAction: string;
    sampleConfidence: SampleConfidence;
}

export interface TradeAnalyticsSummary {
    trade: string;
    siteNames: string[];
    recordCount: number;
    workerCount: number;
    submittedCount: number;
    nonSubmittedCount: number;
    participationRate: number;
    mean: number;
    submittedMean: number;
    median: number;
    p25: number;
    p75: number;
    min: number;
    max: number;
    stdDev: number;
    stabilityIndex: number;
    upwardLevelingIndex: number;
    highRiskCount: number;
    highRiskRate: number;
    advancedRate: number;
    monthlySeries: MonthlyProgressionPoint[];
    slopePerMonth: number;
    recentDelta: number | null;
    topWeakKeywords: Array<{ word: string; count: number }>;
    nationalityCount: number;
    verdictTier: TradeVerdictTier;
    verdictLabel: string;
    diagnosis: string;
    recommendedAction: string;
    sampleConfidence: SampleConfidence;
}

export interface WorkerTrajectoryPoint {
    date: string;
    month: string;
    score: number;
    submitted: boolean;
}

export interface WorkerTrajectorySummary {
    workerKey: string;
    name: string;
    jobField: string;
    siteName: string;
    nationality: string;
    assessmentCount: number;
    monthSpan: number;
    initialScore: number;
    latestScore: number;
    deltaScore: number;
    minScore: number;
    maxScore: number;
    volatility: number;
    nonSubmittedCount: number;
    latestDate: string;
    latestSafetyLevel: WorkerRecord['safetyLevel'];
    points: WorkerTrajectoryPoint[];
    topWeakAreas: string[];
    latestRecord: WorkerRecord;
    cohort: WorkerCohort;
    cohortLabel: string;
    diagnosis: string;
    supportAction: string;
}

export interface PriorityActionItem {
    id: string;
    tone: 'rose' | 'amber' | 'emerald' | 'indigo';
    scope: 'site' | 'trade' | 'worker';
    title: string;
    detail: string;
    targetSite?: string;
    targetTrade?: string;
    targetCohort?: WorkerCohort;
}

export interface ExecutiveVerdict {
    overallTier: SiteVerdictTier;
    overallLabel: string;
    headline: string;
    subheadline: string;
    upwardLevelingIndex: number;
    averageScore: number;
    submittedAverageScore: number;
    stdDev: number;
    participationRate: number;
    highRiskRate: number;
    slopePerMonth: number;
    deltaRecentVsPrev: number | null;
    sampleConfidence: SampleConfidence;
    keyFindings: string[];
    priorityActions: PriorityActionItem[];
}

export interface NationalityAnalyticsSummary {
    nationality: string;
    isDomestic: boolean;
    recordCount: number;
    workerCount: number;
    submittedCount: number;
    nonSubmittedCount: number;
    participationRate: number;
    mean: number;
    submittedMean: number;
    stdDev: number;
    highRiskRate: number;
    upwardLevelingIndex: number;
    gapVsDomestic: number | null;
    slopePerMonth: number;
}

export interface DomesticVsForeignSummary {
    domesticMean: number;
    foreignMean: number;
    gap: number;
    domesticWorkers: number;
    foreignWorkers: number;
    foreignShareRate: number;
    verdict: string;
}

export interface LinkageDiagnostics {
    mode: IdentityLinkMode;
    confirmedWorkerCount: number;
    candidateWorkerCount: number;
    confirmedMultiMonthWorkerCount: number;
    candidateMultiMonthWorkerCount: number;
    hasUnlinkedMultiMonthPotential: boolean;
}

export interface HierarchicalSafetyAnalysis {
    availableSites: string[];
    availableTrades: string[];
    activeSiteFilter: string;
    activeTradeFilter: string;
    totalRecords: number;
    totalWorkers: number;
    executiveVerdict: ExecutiveVerdict;
    monthlyOverview: MonthlyProgressionPoint[];
    sites: SiteAnalyticsSummary[];
    trades: TradeAnalyticsSummary[];
    nationalities: NationalityAnalyticsSummary[];
    domesticVsForeignSummary: DomesticVsForeignSummary;
    linkageDiagnostics: LinkageDiagnostics;
    workers: WorkerTrajectorySummary[];
    cohortCounts: Record<WorkerCohort, number>;
    thresholds: { advancedMin: number; intermediateMin: number };
}

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));
const round1 = (value: number): number => Math.round(value * 10) / 10;
const round2 = (value: number): number => Math.round(value * 100) / 100;
const avg = (values: readonly number[]): number => (
    values.length > 0 ? values.reduce((sum, v) => sum + v, 0) / values.length : 0
);

export const computeQuartiles = (values: readonly number[]): {
    min: number;
    p25: number;
    median: number;
    p75: number;
    max: number;
} => {
    if (values.length === 0) return { min: 0, p25: 0, median: 0, p75: 0, max: 0 };
    const sorted = [...values].sort((a, b) => a - b);
    const percentile = (p: number): number => {
        if (sorted.length === 1) return sorted[0];
        const idx = (sorted.length - 1) * p;
        const low = Math.floor(idx);
        const high = Math.ceil(idx);
        if (low === high) return sorted[low];
        return sorted[low] + (sorted[high] - sorted[low]) * (idx - low);
    };
    return {
        min: round1(sorted[0]),
        p25: round1(percentile(0.25)),
        median: round1(percentile(0.5)),
        p75: round1(percentile(0.75)),
        max: round1(sorted[sorted.length - 1]),
    };
};

export const computeLinearSlope = (values: readonly number[]): number => {
    const n = values.length;
    if (n < 2) return 0;
    const meanX = (n - 1) / 2;
    const meanY = avg(values);
    let num = 0;
    let den = 0;
    for (let i = 0; i < n; i += 1) {
        const dx = i - meanX;
        num += dx * (values[i] - meanY);
        den += dx * dx;
    }
    return den > 0 ? round2(num / den) : 0;
};

export const computeStabilityIndex = (stdDev: number): number => (
    round1(clamp(100 - Math.min(100, stdDev * 3.2), 0, 100))
);

export const computeUpwardLevelingIndex = (mean: number, stdDev: number): number => (
    round1(clamp(mean * 0.72 + computeStabilityIndex(stdDev) * 0.28, 0, 100))
);

export const resolveSampleConfidence = (recordCount: number, monthCount: number): SampleConfidence => {
    if (recordCount >= 60 && monthCount >= 2) return '충분';
    if (recordCount >= 15) return '보통';
    return '초기 표본';
};

export const isNonSubmittedCoachingRecord = (record: Partial<WorkerRecord>): boolean => {
    const meta = (record as {
        psiBigDataMeta?: {
            submitted?: boolean;
            rosterMatchStatus?: string;
            submissionCompleteness?: string;
            answeredQuestionCount?: number;
        };
    }).psiBigDataMeta;
    if (meta) {
        if (meta.submitted === false) return true;
        if (meta.rosterMatchStatus === 'not_submitted' || meta.submissionCompleteness === 'not_submitted') return true;
    }
    if (String(record.id || '').startsWith('raw-psi-nonsub-')) return true;
    const nonEmptyAnswers = Array.isArray(record.handwrittenAnswers)
        ? record.handwrittenAnswers.filter((item) => {
            const text = `${(item as { answerText?: string })?.answerText || ''} ${(item as { koreanTranslation?: string })?.koreanTranslation || ''}`.trim();
            return text.length > 0;
        })
        : [];
    if (record.safetyScore === 0 && nonEmptyAnswers.length === 0) {
        const combined = `${record.fullText || ''} ${record.aiInsights || ''} ${record.score_reason || ''}`;
        if (/미제출|계도/.test(combined)) return true;
    }
    return false;
};

const readConfiguredDefaultSiteName = (): string => {
    if (typeof window === 'undefined' || !window.localStorage) return '기본 현장';
    try {
        const raw = window.localStorage.getItem(PSI_APP_SETTINGS_STORAGE_KEY);
        if (!raw) return '기본 현장';
        const parsed = JSON.parse(raw) as { siteName?: string };
        const name = String(parsed?.siteName || '').trim();
        return name || '기본 현장';
    } catch {
        return '기본 현장';
    }
};

export const resolveRecordSiteName = (
    record: Partial<WorkerRecord>,
    managedSites: ReadonlyArray<{ siteName: string; shortLabel?: string; matchTokens?: readonly string[] }>,
    fallbackSiteName: string,
): string => {
    const ext = record as { psiBigDataMeta?: { site?: string; siteName?: string }; siteName?: string };
    const explicitMetaSiteName = String(ext.psiBigDataMeta?.siteName || ext.psiBigDataMeta?.site || '').trim();
    if (explicitMetaSiteName) return explicitMetaSiteName;
    const explicitSite = String(ext.siteName || '').trim();
    if (explicitSite) return explicitSite;

    const haystack = `${record.filename || ''} ${record.fullText || ''} ${record.jobField || ''}`.toLowerCase();
    for (const site of managedSites) {
        const tokens = site.matchTokens || [];
        if (tokens.some((token) => token && token.length >= 2 && haystack.includes(token.toLowerCase()))) {
            return site.shortLabel || site.siteName;
        }
    }
    return fallbackSiteName || '기본 현장';
};

const extractTopWeakKeywords = (records: readonly WorkerRecord[], limit = 5): Array<{ word: string; count: number }> => {
    const counts = new Map<string, number>();
    for (const record of records) {
        const areas = Array.isArray(record.weakAreas) ? record.weakAreas : [];
        for (const area of areas) {
            const word = String(area || '').trim().split(/[\s,·/]+/)[0];
            if (!word || word.length < 2 || word === '미제출') continue;
            counts.set(word, (counts.get(word) || 0) + 1);
        }
    }
    return Array.from(counts.entries())
        .map(([word, count]) => ({ word, count }))
        .sort((a, b) => b.count - a.count || a.word.localeCompare(b.word))
        .slice(0, limit);
};

const getRecordTimestamp = (record: Partial<WorkerRecord>): number => {
    const raw = String(record.date || '').trim();
    const parsed = Date.parse(raw);
    return Number.isFinite(parsed) ? parsed : 0;
};

const buildMonthlySeries = (
    records: readonly WorkerRecord[],
    intermediateMin: number,
): MonthlyProgressionPoint[] => {
    const byMonth = new Map<string, WorkerRecord[]>();
    for (const record of records) {
        const month = getCoreMetricMonthKey(record.date);
        if (!month) continue;
        const bucket = byMonth.get(month) || [];
        bucket.push(record);
        byMonth.set(month, bucket);
    }

    return Array.from(byMonth.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([month, rows]) => {
            const workerKeys = new Set(rows.map((r) => getCoreMetricWorkerKey(r)));
            const submittedRows = rows.filter((r) => !isNonSubmittedCoachingRecord(r));
            const nonSubmittedCount = rows.length - submittedRows.length;
            const validScores = rows.filter(hasValidSafetyScore).map((r) => Number(r.safetyScore));
            const submittedScores = submittedRows.filter(hasValidSafetyScore).map((r) => Number(r.safetyScore));
            const mean = round1(avg(validScores));
            const submittedMean = round1(avg(submittedScores));
            const stdDev = round1(calculateValidScoreDeviation(validScores));
            const highRiskCount = validScores.filter((s) => s < intermediateMin).length;
            const participationRate = rows.length > 0 ? round1((submittedRows.length / rows.length) * 100) : 0;
            return {
                month,
                recordCount: rows.length,
                workerCount: workerKeys.size,
                submittedCount: submittedRows.length,
                nonSubmittedCount,
                participationRate,
                mean,
                submittedMean,
                stdDev,
                highRiskRate: validScores.length > 0 ? round1((highRiskCount / validScores.length) * 100) : 0,
                upwardLevelingIndex: computeUpwardLevelingIndex(mean, stdDev),
            };
        });
};

const judgeSite = (
    stats: {
        averageScore: number;
        highRiskRate: number;
        participationRate: number;
        stdDev: number;
        deltaRecentVsPrev: number | null;
        slopePerMonth: number;
    },
    thresholds: { advancedMin: number; intermediateMin: number },
): { tier: SiteVerdictTier; label: string; rationale: string; action: string } => {
    const reasons: string[] = [];
    if (stats.averageScore < thresholds.intermediateMin || stats.highRiskRate >= 35 || stats.participationRate < 75) {
        if (stats.averageScore < thresholds.intermediateMin) {
            reasons.push(`평균(${stats.averageScore}점)이 기준(${thresholds.intermediateMin}점) 미만`);
        }
        if (stats.highRiskRate >= 35) {
            reasons.push(`우선지원 비중(${stats.highRiskRate}%) 과다`);
        }
        if (stats.participationRate < 75) {
            reasons.push(`참여율(${stats.participationRate}%) 저조`);
        }
        return {
            tier: 'intervene',
            label: '집중 개입 필요',
            rationale: `${reasons.join(' · ')} 상태입니다.`,
            action: '미제출자 계도 교육과 주요 취약 공종 대상 특별 TBM을 즉시 편성하세요.',
        };
    }

    if (
        stats.averageScore < thresholds.advancedMin
        || stats.highRiskRate >= 20
        || stats.stdDev >= 16
        || stats.participationRate < 90
        || (stats.deltaRecentVsPrev !== null && stats.deltaRecentVsPrev <= -4)
        || stats.slopePerMonth <= -1.2
    ) {
        if (stats.highRiskRate >= 20) reasons.push(`우선지원 비중 ${stats.highRiskRate}%`);
        if (stats.stdDev >= 16) reasons.push(`편차(σ=${stats.stdDev}) 확대`);
        if (stats.participationRate < 90) reasons.push(`참여율 ${stats.participationRate}%`);
        if (stats.deltaRecentVsPrev !== null && stats.deltaRecentVsPrev <= -4) {
            reasons.push(`직전 주기 대비 ${stats.deltaRecentVsPrev}점 하락`);
        }
        return {
            tier: 'watch',
            label: '주의 관찰 · 보강',
            rationale: reasons.length > 0
                ? `${reasons.join(' · ')} 구간을 선제적으로 보강해야 합니다.`
                : `평균 ${stats.averageScore}점으로 안정 기준(${thresholds.advancedMin}점) 진입을 준비하는 구간입니다.`,
            action: '편차가 큰 공종의 모범 작성 사례를 TBM에 공유하고 미제출 인원을 1:1 안내하세요.',
        };
    }

    return {
        tier: 'stable',
        label: '안정 · 상향 평준화',
        rationale: `평균 ${stats.averageScore}점, 참여율 ${stats.participationRate}%, 편차 σ=${stats.stdDev}로 균형 있게 유지되고 있습니다.`,
        action: '현재 교육 환류 주기를 유지하며 우수 사례를 타 현장·신규 인력에 확산하세요.',
    };
};

const judgeTrade = (
    stats: {
        mean: number;
        stdDev: number;
        p25: number;
        p75: number;
        highRiskRate: number;
        recentDelta: number | null;
        slopePerMonth: number;
        participationRate: number;
    },
    thresholds: { advancedMin: number; intermediateMin: number },
): { tier: TradeVerdictTier; label: string; diagnosis: string; action: string } => {
    const iqr = round1(stats.p75 - stats.p25);
    if (stats.mean < thresholds.intermediateMin || stats.highRiskRate >= 35) {
        return {
            tier: 'urgent_tbm',
            label: '즉시 TBM 개입',
            diagnosis: `평균 ${stats.mean}점 · 우선지원 비율 ${stats.highRiskRate}%로 위험인식 보강이 시급합니다.`,
            action: '작업 전 공종 맞춤 핵심 위험요인 3가지를 모국어 교육자료로 집중 전파하세요.',
        };
    }
    if ((stats.recentDelta !== null && stats.recentDelta <= -5) || stats.slopePerMonth <= -1.5) {
        return {
            tier: 'declining',
            label: '하락 추세 경보',
            diagnosis: stats.recentDelta !== null && stats.recentDelta <= -5
                ? `직전 월 대비 ${stats.recentDelta}점 하락해 위험인식 이완이 감지되었습니다.`
                : `월평균 ${stats.slopePerMonth}점씩 하락 추세를 보이고 있습니다.`,
            action: '최근 공정 변경·신규 투입 인원 비중을 확인하고 작업자 의견서를 재점검하세요.',
        };
    }
    if (stats.stdDev >= 15 || iqr >= 22) {
        return {
            tier: 'gap_warning',
            label: '격차 해소 필요',
            diagnosis: `평균은 ${stats.mean}점이나 편차(σ=${stats.stdDev}, 사분위 폭 ${iqr})가 커 숙련도 격차가 큽니다.`,
            action: '상위 25% 모범 근로자의 작성 포인트를 하위 25%와 짝지어 현장 코칭하세요.',
        };
    }
    return {
        tier: 'leveled_up',
        label: '상향 평준화 모범',
        diagnosis: `평균 ${stats.mean}점 · 편차 σ=${stats.stdDev}로 고르게 안정화되어 있습니다.`,
        action: stats.participationRate < 90
            ? `현재 이해도를 유지하고 미제출(${round1(100 - stats.participationRate)}%) 보완 안내만 마무리하세요.`
            : '이 공종의 모범 위험성평가 사례를 전체 TBM 표준 예시로 공유하세요.',
    };
};

const classifyWorkerCohort = (
    stats: {
        latestScore: number;
        deltaScore: number;
        assessmentCount: number;
        nonSubmittedCount: number;
        latestSubmitted: boolean;
    },
    thresholds: { advancedMin: number; intermediateMin: number },
): { cohort: WorkerCohort; label: string; diagnosis: string; supportAction: string } => {
    if (!stats.latestSubmitted) {
        return {
            cohort: 'coaching_unsubmitted',
            label: '미제출 계도',
            diagnosis: `최근 기록이 미제출 상태입니다 (누적 미제출 ${stats.nonSubmittedCount}회).`,
            supportAction: '모국어 작성 가이드를 안내하고 다음 작업 전 참여 확인을 진행하세요.',
        };
    }
    if (stats.latestScore < thresholds.intermediateMin) {
        return {
            cohort: 'immediate_care',
            label: '즉시 보호·면담',
            diagnosis: `최근 위험인식 신호가 ${stats.latestScore}점으로 보호 우선 기준(${thresholds.intermediateMin}점) 미만입니다.`,
            supportAction: '관리자 1:1 눈높이 면담으로 작업 위험요인과 보호구 착용을 직접 확인하세요.',
        };
    }
    if (stats.assessmentCount >= 2 && stats.deltaScore <= -10) {
        return {
            cohort: 'drop_alert',
            label: '급락 주의',
            diagnosis: `초기 대비 ${stats.deltaScore}점 하락하여 주의 환기가 필요한 흐름입니다.`,
            supportAction: '배치 공정 변화나 피로 누적 여부를 살피고 핵심 안전수칙을 재안내하세요.',
        };
    }
    if (stats.assessmentCount >= 2 && stats.deltaScore >= 8) {
        return {
            cohort: 'rising_growth',
            label: '성장 상승형',
            diagnosis: `초기 대비 +${stats.deltaScore}점 상승하며 안전 이해도가 뚜렷하게 향상되었습니다.`,
            supportAction: '우수 개선 사례로 격려하고 동료 근로자 멘토 역할로 연결해 보세요.',
        };
    }
    return {
        cohort: 'steady_stable',
        label: '안정 정착',
        diagnosis: `최근 ${stats.latestScore}점으로 안정적인 위험인식 흐름을 유지하고 있습니다.`,
        supportAction: '현재 수준의 정기 점검과 참여 독려를 이어가세요.',
    };
};

const COHORT_PRIORITY_ORDER: Record<WorkerCohort, number> = {
    immediate_care: 0,
    drop_alert: 1,
    coaching_unsubmitted: 2,
    rising_growth: 3,
    steady_stable: 4,
};

export const buildHierarchicalSafetyAnalysis = (
    rawRecords: readonly WorkerRecord[],
    options: {
        siteFilter?: string;
        tradeFilter?: string;
        fallbackSiteName?: string;
        includeManagement?: boolean;
        identityLinkMode?: IdentityLinkMode;
        thresholds?: { advancedMin: number; intermediateMin: number };
    } = {},
): HierarchicalSafetyAnalysis => {
    const thresholds = options.thresholds || getSafetyLevelThresholds();
    const identityLinkMode: IdentityLinkMode = options.identityLinkMode === 'candidate_name_nationality'
        ? 'candidate_name_nationality'
        : 'confirmed';
    const managedSites = readManagedNexusSites(true);
    const fallbackSiteName = options.fallbackSiteName || readConfiguredDefaultSiteName();

    const baseRecords = (options.includeManagement
        ? rawRecords
        : rawRecords.filter(isOperationalWorkerRecord)
    ).map((record) => ({
        record,
        siteName: resolveRecordSiteName(record, managedSites, fallbackSiteName),
        trade: String(record.jobField || '').trim() || '미분류',
    }));

    const availableSites = Array.from(new Set(baseRecords.map((item) => item.siteName))).sort((a, b) => a.localeCompare(b));
    const availableTrades = Array.from(new Set(baseRecords.map((item) => item.trade))).sort((a, b) => a.localeCompare(b));

    const activeSiteFilter = options.siteFilter && options.siteFilter !== 'all' && availableSites.includes(options.siteFilter)
        ? options.siteFilter
        : 'all';
    const activeTradeFilter = options.tradeFilter && options.tradeFilter !== 'all' && availableTrades.includes(options.tradeFilter)
        ? options.tradeFilter
        : 'all';

    // Site summaries computed on trade-filtered (or all) records so site comparison stays meaningful
    const tradeScopedItems = activeTradeFilter === 'all'
        ? baseRecords
        : baseRecords.filter((item) => item.trade === activeTradeFilter);

    const sitesMap = new Map<string, WorkerRecord[]>();
    for (const item of tradeScopedItems) {
        const list = sitesMap.get(item.siteName) || [];
        list.push(item.record);
        sitesMap.set(item.siteName, list);
    }

    const sites: SiteAnalyticsSummary[] = Array.from(sitesMap.entries()).map(([siteName, records]) => {
        const monthlySeries = buildMonthlySeries(records, thresholds.intermediateMin);
        const submittedRows = records.filter((r) => !isNonSubmittedCoachingRecord(r));
        const nonSubmittedCount = records.length - submittedRows.length;
        const validScores = records.filter(hasValidSafetyScore).map((r) => Number(r.safetyScore));
        const submittedScores = submittedRows.filter(hasValidSafetyScore).map((r) => Number(r.safetyScore));
        const averageScore = round1(avg(validScores));
        const submittedAverageScore = round1(avg(submittedScores));
        const quartiles = computeQuartiles(validScores);
        const stdDev = round1(calculateValidScoreDeviation(validScores));
        const highRiskCount = validScores.filter((s) => s < thresholds.intermediateMin).length;
        const highRiskRate = validScores.length > 0 ? round1((highRiskCount / validScores.length) * 100) : 0;
        const advancedCount = validScores.filter((s) => s >= thresholds.advancedMin).length;
        const advancedRate = validScores.length > 0 ? round1((advancedCount / validScores.length) * 100) : 0;
        const participationRate = records.length > 0 ? round1((submittedRows.length / records.length) * 100) : 0;
        const slopePerMonth = computeLinearSlope(monthlySeries.map((m) => m.mean));
        const deltaRecentVsPrev = monthlySeries.length >= 2
            ? round1(monthlySeries[monthlySeries.length - 1].mean - monthlySeries[monthlySeries.length - 2].mean)
            : null;
        const verdict = judgeSite(
            { averageScore, highRiskRate, participationRate, stdDev, deltaRecentVsPrev, slopePerMonth },
            thresholds,
        );

        return {
            siteName,
            recordCount: records.length,
            workerCount: new Set(records.map((r) => getCoreMetricWorkerKey(r))).size,
            monthCount: monthlySeries.length,
            tradeCount: new Set(records.map((r) => String(r.jobField || '').trim() || '미분류')).size,
            submittedCount: submittedRows.length,
            nonSubmittedCount,
            participationRate,
            averageScore,
            submittedAverageScore,
            medianScore: quartiles.median,
            stdDev,
            upwardLevelingIndex: computeUpwardLevelingIndex(averageScore, stdDev),
            highRiskCount,
            highRiskRate,
            advancedRate,
            slopePerMonth,
            deltaRecentVsPrev,
            monthlySeries,
            topWeakKeywords: extractTopWeakKeywords(records, 5),
            verdictTier: verdict.tier,
            verdictLabel: verdict.label,
            rationale: verdict.rationale,
            recommendedAction: verdict.action,
            sampleConfidence: resolveSampleConfidence(records.length, monthlySeries.length),
        };
    }).sort((a, b) => a.upwardLevelingIndex - b.upwardLevelingIndex || b.recordCount - a.recordCount);

    // Filtered set for overview, trades, and workers
    const filteredItems = baseRecords.filter((item) => (
        (activeSiteFilter === 'all' || item.siteName === activeSiteFilter)
        && (activeTradeFilter === 'all' || item.trade === activeTradeFilter)
    ));
    const filteredRecords = filteredItems.map((item) => item.record);

    // Trade summaries computed on site-filtered records so the 4-quadrant chart compares all trades inside the selected site
    const siteScopedItems = activeSiteFilter === 'all'
        ? baseRecords
        : baseRecords.filter((item) => item.siteName === activeSiteFilter);
    const tradesMap = new Map<string, Array<{ record: WorkerRecord; siteName: string }>>();
    for (const item of siteScopedItems) {
        const list = tradesMap.get(item.trade) || [];
        list.push({ record: item.record, siteName: item.siteName });
        tradesMap.set(item.trade, list);
    }

    const tradeTierOrder: Record<TradeVerdictTier, number> = {
        urgent_tbm: 0,
        declining: 1,
        gap_warning: 2,
        leveled_up: 3,
    };

    const trades: TradeAnalyticsSummary[] = Array.from(tradesMap.entries()).map(([trade, items]) => {
        const records = items.map((i) => i.record);
        const monthlySeries = buildMonthlySeries(records, thresholds.intermediateMin);
        const submittedRows = records.filter((r) => !isNonSubmittedCoachingRecord(r));
        const nonSubmittedCount = records.length - submittedRows.length;
        const validScores = records.filter(hasValidSafetyScore).map((r) => Number(r.safetyScore));
        const submittedScores = submittedRows.filter(hasValidSafetyScore).map((r) => Number(r.safetyScore));
        const mean = round1(avg(validScores));
        const submittedMean = round1(avg(submittedScores));
        const q = computeQuartiles(validScores);
        const stdDev = round1(calculateValidScoreDeviation(validScores));
        const highRiskCount = validScores.filter((s) => s < thresholds.intermediateMin).length;
        const highRiskRate = validScores.length > 0 ? round1((highRiskCount / validScores.length) * 100) : 0;
        const advancedCount = validScores.filter((s) => s >= thresholds.advancedMin).length;
        const advancedRate = validScores.length > 0 ? round1((advancedCount / validScores.length) * 100) : 0;
        const participationRate = records.length > 0 ? round1((submittedRows.length / records.length) * 100) : 0;
        const slopePerMonth = computeLinearSlope(monthlySeries.map((m) => m.mean));
        const recentDelta = monthlySeries.length >= 2
            ? round1(monthlySeries[monthlySeries.length - 1].mean - monthlySeries[monthlySeries.length - 2].mean)
            : null;
        const verdict = judgeTrade(
            { mean, stdDev, p25: q.p25, p75: q.p75, highRiskRate, recentDelta, slopePerMonth, participationRate },
            thresholds,
        );

        return {
            trade,
            siteNames: Array.from(new Set(items.map((i) => i.siteName))).sort(),
            recordCount: records.length,
            workerCount: new Set(records.map((r) => getCoreMetricWorkerKey(r))).size,
            submittedCount: submittedRows.length,
            nonSubmittedCount,
            participationRate,
            mean,
            submittedMean,
            median: q.median,
            p25: q.p25,
            p75: q.p75,
            min: q.min,
            max: q.max,
            stdDev,
            stabilityIndex: computeStabilityIndex(stdDev),
            upwardLevelingIndex: computeUpwardLevelingIndex(mean, stdDev),
            highRiskCount,
            highRiskRate,
            advancedRate,
            monthlySeries,
            slopePerMonth,
            recentDelta,
            topWeakKeywords: extractTopWeakKeywords(records, 3),
            nationalityCount: new Set(records.map((r) => String(r.nationality || '').trim()).filter(Boolean)).size,
            verdictTier: verdict.tier,
            verdictLabel: verdict.label,
            diagnosis: verdict.diagnosis,
            recommendedAction: verdict.action,
            sampleConfidence: resolveSampleConfidence(records.length, monthlySeries.length),
        };
    }).sort((a, b) => tradeTierOrder[a.verdictTier] - tradeTierOrder[b.verdictTier] || a.upwardLevelingIndex - b.upwardLevelingIndex || b.workerCount - a.workerCount);

    // Linkage diagnostics comparing confirmed UUID vs name+nationality candidate keys
    const countMultiMonth = (items: ReadonlyArray<{ record: WorkerRecord }>, getKey: (r: WorkerRecord) => string) => {
        const monthsByKey = new Map<string, Set<string>>();
        for (const { record } of items) {
            const key = getKey(record);
            const month = getCoreMetricMonthKey(record.date);
            const set = monthsByKey.get(key) || new Set<string>();
            if (month) set.add(month);
            monthsByKey.set(key, set);
        }
        let multiMonth = 0;
        for (const set of monthsByKey.values()) {
            if (set.size >= 2) multiMonth += 1;
        }
        return { uniqueCount: monthsByKey.size, multiMonthCount: multiMonth };
    };
    const confirmedStats = countMultiMonth(filteredItems, getCoreMetricWorkerKey);
    const candidateStats = countMultiMonth(filteredItems, getWorkerTrackingCandidateIdentityKey);
    const linkageDiagnostics: LinkageDiagnostics = {
        mode: identityLinkMode,
        confirmedWorkerCount: confirmedStats.uniqueCount,
        candidateWorkerCount: candidateStats.uniqueCount,
        confirmedMultiMonthWorkerCount: confirmedStats.multiMonthCount,
        candidateMultiMonthWorkerCount: candidateStats.multiMonthCount,
        hasUnlinkedMultiMonthPotential: candidateStats.multiMonthCount > confirmedStats.multiMonthCount,
    };

    const resolveGroupKey = (record: WorkerRecord): string => (
        identityLinkMode === 'candidate_name_nationality'
            ? getWorkerTrackingCandidateIdentityKey(record)
            : getCoreMetricWorkerKey(record)
    );

    // Worker trajectories inside filtered items
    const workerGroups = new Map<string, Array<{ record: WorkerRecord; siteName: string }>>();
    for (const item of filteredItems) {
        const key = resolveGroupKey(item.record);
        const list = workerGroups.get(key) || [];
        list.push({ record: item.record, siteName: item.siteName });
        workerGroups.set(key, list);
    }

    const cohortCounts: Record<WorkerCohort, number> = {
        immediate_care: 0,
        drop_alert: 0,
        coaching_unsubmitted: 0,
        rising_growth: 0,
        steady_stable: 0,
    };

    const workers: WorkerTrajectorySummary[] = Array.from(workerGroups.entries()).map(([workerKey, items]) => {
        const sorted = [...items].sort((a, b) => (
            getRecordTimestamp(a.record) - getRecordTimestamp(b.record)
            || String(a.record.id || '').localeCompare(String(b.record.id || ''))
        ));
        const points: WorkerTrajectoryPoint[] = sorted.map(({ record }) => ({
            date: String(record.date || '').slice(0, 10),
            month: getCoreMetricMonthKey(record.date),
            score: hasValidSafetyScore(record) ? round1(Number(record.safetyScore)) : 0,
            submitted: !isNonSubmittedCoachingRecord(record),
        }));
        const scores = points.map((p) => p.score);
        const initialScore = scores[0] ?? 0;
        const latestScore = scores[scores.length - 1] ?? 0;
        const latestItem = sorted[sorted.length - 1];
        const latestSubmitted = points[points.length - 1]?.submitted ?? true;
        const nonSubmittedCount = points.filter((p) => !p.submitted).length;
        const deltaScore = round1(latestScore - initialScore);
        const classified = classifyWorkerCohort(
            {
                latestScore,
                deltaScore,
                assessmentCount: points.length,
                nonSubmittedCount,
                latestSubmitted,
            },
            thresholds,
        );
        cohortCounts[classified.cohort] += 1;

        const weakAreaCounts = new Map<string, number>();
        for (const { record } of sorted) {
            for (const area of record.weakAreas || []) {
                const text = String(area || '').trim();
                if (!text || text === '미제출') continue;
                weakAreaCounts.set(text, (weakAreaCounts.get(text) || 0) + 1);
            }
        }

        return {
            workerKey,
            name: String(latestItem.record.name || '미확인'),
            jobField: String(latestItem.record.jobField || '').trim() || '미분류',
            siteName: latestItem.siteName,
            nationality: String(latestItem.record.nationality || '').trim() || '미상',
            assessmentCount: points.length,
            monthSpan: new Set(points.map((p) => p.month).filter(Boolean)).size,
            initialScore,
            latestScore,
            deltaScore,
            minScore: scores.length ? Math.min(...scores) : 0,
            maxScore: scores.length ? Math.max(...scores) : 0,
            volatility: round1(calculateValidScoreDeviation(scores)),
            nonSubmittedCount,
            latestDate: String(latestItem.record.date || '').slice(0, 10),
            latestSafetyLevel: latestItem.record.safetyLevel || '초급',
            points,
            topWeakAreas: Array.from(weakAreaCounts.entries()).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([w]) => w),
            latestRecord: latestItem.record,
            cohort: classified.cohort,
            cohortLabel: classified.label,
            diagnosis: classified.diagnosis,
            supportAction: classified.supportAction,
        };
    }).sort((a, b) => (
        COHORT_PRIORITY_ORDER[a.cohort] - COHORT_PRIORITY_ORDER[b.cohort]
        || a.latestScore - b.latestScore
        || b.assessmentCount - a.assessmentCount
    ));

    // Executive overview
    const monthlyOverview = buildMonthlySeries(filteredRecords, thresholds.intermediateMin);
    const submittedFiltered = filteredRecords.filter((r) => !isNonSubmittedCoachingRecord(r));
    const validFilteredScores = filteredRecords.filter(hasValidSafetyScore).map((r) => Number(r.safetyScore));
    const submittedFilteredScores = submittedFiltered.filter(hasValidSafetyScore).map((r) => Number(r.safetyScore));
    const overallMean = round1(avg(validFilteredScores));
    const overallSubmittedMean = round1(avg(submittedFilteredScores));
    const overallStdDev = round1(calculateValidScoreDeviation(validFilteredScores));
    const overallUli = computeUpwardLevelingIndex(overallMean, overallStdDev);
    const overallHighRiskRate = validFilteredScores.length > 0
        ? round1((validFilteredScores.filter((s) => s < thresholds.intermediateMin).length / validFilteredScores.length) * 100)
        : 0;
    const overallParticipationRate = filteredRecords.length > 0
        ? round1((submittedFiltered.length / filteredRecords.length) * 100)
        : 0;
    const overallSlope = computeLinearSlope(monthlyOverview.map((m) => m.mean));
    const overallDelta = monthlyOverview.length >= 2
        ? round1(monthlyOverview[monthlyOverview.length - 1].mean - monthlyOverview[monthlyOverview.length - 2].mean)
        : null;
    const sampleConfidence = resolveSampleConfidence(filteredRecords.length, monthlyOverview.length);

    const overallJudge = judgeSite(
        {
            averageScore: overallMean,
            highRiskRate: overallHighRiskRate,
            participationRate: overallParticipationRate,
            stdDev: overallStdDev,
            deltaRecentVsPrev: overallDelta,
            slopePerMonth: overallSlope,
        },
        thresholds,
    );

    const keyFindings: string[] = [];
    if (filteredRecords.length === 0) {
        keyFindings.push('선택한 기간과 필터에 해당하는 실무 기록이 없습니다.');
    } else {
        keyFindings.push(
            `전체 상향 평준화 지수 ${overallUli}점 (평균 ${overallMean}점 · 제출자 ${overallSubmittedMean}점 · 편차 σ=${overallStdDev})`,
        );
        if (monthlyOverview.length >= 2 && overallDelta !== null) {
            keyFindings.push(
                `추이 변화: 직전 월 대비 ${overallDelta >= 0 ? `+${overallDelta}` : overallDelta}점 · 월평균 기울기 ${overallSlope >= 0 ? `+${overallSlope}` : overallSlope}점/월`,
            );
        }
        const urgentTrades = trades.filter((t) => t.verdictTier === 'urgent_tbm' || t.verdictTier === 'declining');
        if (urgentTrades.length > 0) {
            keyFindings.push(`집중 점검 대상 공종 ${urgentTrades.length}개: ${urgentTrades.slice(0, 3).map((t) => t.trade).join(', ')}`);
        } else if (trades.length > 0) {
            keyFindings.push(`분석된 ${trades.length}개 공종이 급락·긴급 개입 기준 없이 유지되고 있습니다.`);
        }
        if (cohortCounts.immediate_care + cohortCounts.drop_alert + cohortCounts.coaching_unsubmitted > 0) {
            keyFindings.push(
                `보호·계도 지원 대상: 즉시 보호 ${cohortCounts.immediate_care}명 · 급락 주의 ${cohortCounts.drop_alert}명 · 미제출 계도 ${cohortCounts.coaching_unsubmitted}명`,
            );
        }
    }

    const priorityActions: PriorityActionItem[] = [];
    const interveneSite = sites.find((s) => s.verdictTier === 'intervene') || sites.find((s) => s.verdictTier === 'watch');
    if (interveneSite) {
        priorityActions.push({
            id: `site-${interveneSite.siteName}`,
            tone: interveneSite.verdictTier === 'intervene' ? 'rose' : 'amber',
            scope: 'site',
            title: `${interveneSite.siteName} · ${interveneSite.verdictLabel}`,
            detail: interveneSite.recommendedAction,
            targetSite: interveneSite.siteName,
        });
    }
    const topIssueTrade = trades.find((t) => t.verdictTier !== 'leveled_up');
    if (topIssueTrade) {
        priorityActions.push({
            id: `trade-${topIssueTrade.trade}`,
            tone: topIssueTrade.verdictTier === 'urgent_tbm' ? 'rose' : 'amber',
            scope: 'trade',
            title: `${topIssueTrade.trade} 공종 · ${topIssueTrade.verdictLabel}`,
            detail: topIssueTrade.recommendedAction,
            targetTrade: topIssueTrade.trade,
        });
    }
    if (cohortCounts.immediate_care > 0) {
        priorityActions.push({
            id: 'cohort-immediate',
            tone: 'rose',
            scope: 'worker',
            title: `즉시 보호·면담 대상 ${cohortCounts.immediate_care}명`,
            detail: '작업 전 1:1 면담으로 위험요인 인지와 보호구 착용 상태를 먼저 확인하세요.',
            targetCohort: 'immediate_care',
        });
    } else if (cohortCounts.coaching_unsubmitted > 0) {
        priorityActions.push({
            id: 'cohort-unsubmitted',
            tone: 'amber',
            scope: 'worker',
            title: `미제출 계도 대상 ${cohortCounts.coaching_unsubmitted}명`,
            detail: '모국어 작성 안내와 현장 참여 확인을 통해 다음 주기 누락을 줄이세요.',
            targetCohort: 'coaching_unsubmitted',
        });
    } else if (cohortCounts.rising_growth > 0) {
        priorityActions.push({
            id: 'cohort-rising',
            tone: 'emerald',
            scope: 'worker',
            title: `성장 상승형 근로자 ${cohortCounts.rising_growth}명`,
            detail: '우수 사례로 격려하고 동료 안전 멘토링으로 확산하세요.',
            targetCohort: 'rising_growth',
        });
    }

    const headline = filteredRecords.length === 0
        ? '분석할 실무 기록이 아직 없습니다.'
        : overallJudge.tier === 'stable'
            ? `전반적으로 상향 평준화 흐름이 안정적입니다 (지수 ${overallUli}점)`
            : overallJudge.tier === 'watch'
                ? `보강 구간이 감지되었습니다 · ${topIssueTrade ? `${topIssueTrade.trade} 공종 중심 점검 권장` : '편차 축소에 집중하세요'}`
                : `우선 개입이 필요한 상태입니다 · ${topIssueTrade ? `${topIssueTrade.trade} 공종` : '저득점·미제출 구간'}부터 조치하세요`;

    // Nationality upward-leveling gap analysis
    const natMap = new Map<string, WorkerRecord[]>();
    for (const item of filteredItems) {
        const nat = normalizeNationality(String(item.record.nationality || '').trim()) || '미상';
        const bucket = natMap.get(nat) || [];
        bucket.push(item.record);
        natMap.set(nat, bucket);
    }
    const domesticRecords = filteredRecords.filter(
        (r) => normalizeNationality(String(r.nationality || '').trim()) === '대한민국',
    );
    const foreignRecords = filteredRecords.filter(
        (r) => normalizeNationality(String(r.nationality || '').trim()) !== '대한민국',
    );
    const domesticScores = domesticRecords.filter(hasValidSafetyScore).map((r) => Number(r.safetyScore));
    const foreignScores = foreignRecords.filter(hasValidSafetyScore).map((r) => Number(r.safetyScore));
    const domesticMean = round1(avg(domesticScores));
    const foreignMean = round1(avg(foreignScores));
    const domesticWorkers = new Set(domesticRecords.map(resolveGroupKey)).size;
    const foreignWorkers = new Set(foreignRecords.map(resolveGroupKey)).size;
    const totalNatWorkers = Math.max(1, domesticWorkers + foreignWorkers);
    const dfGap = round1(foreignMean - domesticMean);
    const domesticVsForeignSummary: DomesticVsForeignSummary = {
        domesticMean,
        foreignMean,
        gap: dfGap,
        domesticWorkers,
        foreignWorkers,
        foreignShareRate: round1((foreignWorkers / totalNatWorkers) * 100),
        verdict: domesticWorkers === 0 || foreignWorkers === 0
            ? '내·외국인 비교 표본이 아직 충분하지 않습니다.'
            : Math.abs(dfGap) <= 5
                ? `내·외국인 격차가 ${dfGap >= 0 ? `+${dfGap}` : dfGap}점으로 상향 평준화 균형 구간입니다.`
                : dfGap < 0
                    ? `외국인 평균이 내국인 대비 ${dfGap}점 낮습니다. 모국어 시각 교육자료 보강이 권장됩니다.`
                    : `외국인 평균이 내국인 대비 +${dfGap}점 높아 모범 사례를 전체에 공유할 수 있습니다.`,
    };

    const nationalities: NationalityAnalyticsSummary[] = Array.from(natMap.entries()).map(([nationality, records]) => {
        const isDomestic = nationality === '대한민국';
        const submittedRows = records.filter((r) => !isNonSubmittedCoachingRecord(r));
        const nonSubmittedCount = records.length - submittedRows.length;
        const validScores = records.filter(hasValidSafetyScore).map((r) => Number(r.safetyScore));
        const submittedScores = submittedRows.filter(hasValidSafetyScore).map((r) => Number(r.safetyScore));
        const mean = round1(avg(validScores));
        const submittedMean = round1(avg(submittedScores));
        const stdDev = round1(calculateValidScoreDeviation(validScores));
        const highRiskRate = validScores.length > 0
            ? round1((validScores.filter((s) => s < thresholds.intermediateMin).length / validScores.length) * 100)
            : 0;
        const monthlySeries = buildMonthlySeries(records, thresholds.intermediateMin);
        return {
            nationality,
            isDomestic,
            recordCount: records.length,
            workerCount: new Set(records.map(resolveGroupKey)).size,
            submittedCount: submittedRows.length,
            nonSubmittedCount,
            participationRate: records.length > 0 ? round1((submittedRows.length / records.length) * 100) : 0,
            mean,
            submittedMean,
            stdDev,
            highRiskRate,
            upwardLevelingIndex: computeUpwardLevelingIndex(mean, stdDev),
            gapVsDomestic: isDomestic ? 0 : domesticWorkers > 0 ? round1(mean - domesticMean) : null,
            slopePerMonth: computeLinearSlope(monthlySeries.map((m) => m.mean)),
        };
    }).sort((a, b) => (a.isDomestic ? -1 : b.isDomestic ? 1 : b.recordCount - a.recordCount));

    return {
        availableSites,
        availableTrades,
        activeSiteFilter,
        activeTradeFilter,
        totalRecords: filteredRecords.length,
        totalWorkers: workers.length,
        executiveVerdict: {
            overallTier: overallJudge.tier,
            overallLabel: overallJudge.label,
            headline,
            subheadline: overallJudge.rationale,
            upwardLevelingIndex: overallUli,
            averageScore: overallMean,
            submittedAverageScore: overallSubmittedMean,
            stdDev: overallStdDev,
            participationRate: overallParticipationRate,
            highRiskRate: overallHighRiskRate,
            slopePerMonth: overallSlope,
            deltaRecentVsPrev: overallDelta,
            sampleConfidence,
            keyFindings,
            priorityActions: priorityActions.slice(0, 3),
        },
        monthlyOverview,
        sites,
        trades,
        nationalities,
        domesticVsForeignSummary,
        linkageDiagnostics,
        workers,
        cohortCounts,
        thresholds,
    };
};

export const buildHierarchicalAnalyticsCsv = (analysis: HierarchicalSafetyAnalysis): string => {
    const lines: string[] = [];
    const pushRow = (cells: ReadonlyArray<string | number | null | undefined>) => {
        lines.push(cells.map((cell) => escapeSpreadsheetCsvCell(cell ?? '')).join(','));
    };

    pushRow(['[요약]', '구분', '값']);
    pushRow(['평준화지수', analysis.executiveVerdict.overallLabel, analysis.executiveVerdict.upwardLevelingIndex]);
    pushRow(['전체기록수', '건', analysis.totalRecords]);
    pushRow(['근로자수', '명', analysis.totalWorkers]);
    pushRow(['평균점수', '전체/제출자', `${analysis.executiveVerdict.averageScore} / ${analysis.executiveVerdict.submittedAverageScore}`]);
    pushRow(['참여율', '%', analysis.executiveVerdict.participationRate]);
    pushRow(['내외국인격차', '외국인-내국인', analysis.domesticVsForeignSummary.gap]);
    lines.push('');

    pushRow(['[현장별]', '현장명', '기록수', '근로자수', '참여율(%)', '평균', '제출평균', '편차(σ)', '우선지원(%)', '평준화지수', '판정']);
    for (const s of analysis.sites) {
        pushRow(['현장', s.siteName, s.recordCount, s.workerCount, s.participationRate, s.averageScore, s.submittedAverageScore, s.stdDev, s.highRiskRate, s.upwardLevelingIndex, s.verdictLabel]);
    }
    lines.push('');

    pushRow(['[공종별]', '공종명', '기록수', '근로자수', '평균', '중앙', 'P25', 'P75', '편차(σ)', '우선지원(%)', '평준화지수', '판정']);
    for (const t of analysis.trades) {
        pushRow(['공종', t.trade, t.recordCount, t.workerCount, t.mean, t.median, t.p25, t.p75, t.stdDev, t.highRiskRate, t.upwardLevelingIndex, t.verdictLabel]);
    }
    lines.push('');

    pushRow(['[국적별]', '국적', '기록수', '근로자수', '참여율(%)', '평균', '내국인대비격차', '편차(σ)', '우선지원(%)', '평준화지수']);
    for (const n of analysis.nationalities) {
        pushRow(['국적', n.nationality, n.recordCount, n.workerCount, n.participationRate, n.mean, n.gapVsDomestic ?? '-', n.stdDev, n.highRiskRate, n.upwardLevelingIndex]);
    }
    lines.push('');

    pushRow(['[보호코호트]', '즉시보호·면담', '급락주의', '미제출계도', '성장상승형', '안정정착']);
    pushRow(['인원(명)', analysis.cohortCounts.immediate_care, analysis.cohortCounts.drop_alert, analysis.cohortCounts.coaching_unsubmitted, analysis.cohortCounts.rising_growth, analysis.cohortCounts.steady_stable]);

    return `\uFEFF${lines.join('\n')}`;
};

export const buildExecutiveAnalyticsMarkdown = (analysis: HierarchicalSafetyAnalysis): string => {
    const ev = analysis.executiveVerdict;
    const df = analysis.domesticVsForeignSummary;
    const lines: string[] = [
        '## 현장·공종·근로자 자율 판단 통계 요약',
        `- **종합 판정:** ${ev.overallLabel} (상향 평준화 지수 ${ev.upwardLevelingIndex}점 · 표본 ${ev.sampleConfidence})`,
        `- **핵심 지표:** ${analysis.totalRecords.toLocaleString()}건 / ${analysis.totalWorkers.toLocaleString()}명 · 평균 ${ev.averageScore}점(제출자 ${ev.submittedAverageScore}점) · 편차 σ=${ev.stdDev} · 참여율 ${ev.participationRate}% · 우선지원 ${ev.highRiskRate}%`,
        `- **내·외국인 격차:** 내국인 ${df.domesticMean}점 vs 외국인 ${df.foreignMean}점 (차이 ${df.gap >= 0 ? `+${df.gap}` : df.gap}점 · 외국인 비중 ${df.foreignShareRate}%)`,
        '',
        '### 우선 실행 권고',
        ...ev.priorityActions.map((a, i) => `${i + 1}. **${a.title}** — ${a.detail}`),
        '',
        '### 보호 코호트 분포',
        `- 즉시 보호·면담 ${analysis.cohortCounts.immediate_care}명 / 급락 주의 ${analysis.cohortCounts.drop_alert}명 / 미제출 계도 ${analysis.cohortCounts.coaching_unsubmitted}명 / 성장 상승형 ${analysis.cohortCounts.rising_growth}명 / 안정 정착 ${analysis.cohortCounts.steady_stable}명`,
    ];
    return lines.join('\n');
};

export interface CandidateWorkerLinkGroup {
    candidateKey: string;
    name: string;
    nationality: string;
    recordIds: string[];
    recordCount: number;
    monthCount: number;
    months: string[];
    jobFields: string[];
    sites: string[];
    hasTradeVariation: boolean;
    proposedWorkerUuid: string;
}

const readRecordWorkerUuid = (record: WorkerRecord): string => {
    return getWorkerUuidValue(record);
};

const readRecordSiteNameForLink = (record: WorkerRecord): string => {
    const meta = (record as unknown as { psiBigDataMeta?: { siteName?: string; site?: string } }).psiBigDataMeta;
    const fromMeta = String(meta?.siteName || meta?.site || '').trim();
    if (fromMeta) return fromMeta;
    const rawSite = String((record as unknown as { siteName?: string }).siteName || '').trim();
    return rawSite || '기본 현장';
};

export const buildCandidateWorkerLinkGroups = (
    records: readonly WorkerRecord[],
): CandidateWorkerLinkGroup[] => {
    const buckets = new Map<string, WorkerRecord[]>();

    for (const record of records) {
        if (!isOperationalWorkerRecord(record)) continue;
        const candidateKey = getWorkerTrackingCandidateIdentityKey(record);
        if (!candidateKey) continue;
        const list = buckets.get(candidateKey);
        if (list) list.push(record);
        else buckets.set(candidateKey, [record]);
    }

    const groups: CandidateWorkerLinkGroup[] = [];

    for (const [candidateKey, bucket] of buckets.entries()) {
        if (bucket.length < 2) continue;

        const existingUuids = bucket.map(readRecordWorkerUuid).filter(Boolean);
        const uniqueExistingUuids = Array.from(new Set(existingUuids));
        const hasMissingUuid = existingUuids.length < bucket.length;

        // Already unified under a single confirmed UUID -> nothing to reconcile.
        if (!hasMissingUuid && uniqueExistingUuids.length === 1) continue;

        let proposedWorkerUuid = createPortableWorkerId();
        if (uniqueExistingUuids.length > 0) {
            const counts = new Map<string, number>();
            for (const uuid of existingUuids) counts.set(uuid, (counts.get(uuid) || 0) + 1);
            proposedWorkerUuid = Array.from(counts.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0];
        }

        const months = Array.from(new Set(bucket.map((r) => getCoreMetricMonthKey(r.date)).filter(Boolean))).sort();
        const jobFields = Array.from(new Set(bucket.map((r) => String(r.jobField || '').trim()).filter(Boolean))).sort();
        const sites = Array.from(new Set(bucket.map(readRecordSiteNameForLink).filter(Boolean))).sort();
        const latest = [...bucket].sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')))[0];

        groups.push({
            candidateKey,
            name: String(latest?.name || bucket[0]?.name || '').trim() || '미상',
            nationality: normalizeNationality(String(latest?.nationality || bucket[0]?.nationality || '')),
            recordIds: bucket.map((r) => r.id),
            recordCount: bucket.length,
            monthCount: months.length,
            months,
            jobFields,
            sites,
            hasTradeVariation: jobFields.length > 1,
            proposedWorkerUuid,
        });
    }

    return groups.sort(
        (a, b) => b.monthCount - a.monthCount || b.recordCount - a.recordCount || a.name.localeCompare(b.name, 'ko'),
    );
};

export const applyConfirmedWorkerUuidGroups = (
    records: readonly WorkerRecord[],
    selectedGroups: readonly CandidateWorkerLinkGroup[],
    confirmedAtIso: string = new Date().toISOString(),
): WorkerRecord[] => {
    const assignmentByRecordId = new Map<string, CandidateWorkerLinkGroup>();
    for (const group of selectedGroups) {
        for (const id of group.recordIds) {
            assignmentByRecordId.set(id, group);
        }
    }

    const updated: WorkerRecord[] = [];
    for (const record of records) {
        const group = assignmentByRecordId.get(record.id);
        if (!group) continue;

        const targetUuid = group.proposedWorkerUuid;
        if (
            record.portableWorkerId === targetUuid
            && record.worker_uuid === targetUuid
            && record.workerUuid === targetUuid
        ) {
            continue;
        }

        const prevTrail = Array.isArray(record.auditTrail) ? record.auditTrail : [];
        updated.push({
            ...record,
            portableWorkerId: targetUuid,
            worker_uuid: targetUuid,
            workerUuid: targetUuid,
            auditTrail: [
                ...prevTrail,
                {
                    stage: 'validation',
                    timestamp: confirmedAtIso,
                    actor: 'ADMIN_RECONCILIATION',
                    note: `다월 후보 그룹 동일인 UUID 영구 확정 (${group.months.join(', ')})`,
                },
            ],
        });
    }

    return updated;
};
