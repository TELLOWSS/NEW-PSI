import { describe, expect, it } from 'vitest';
import type { WorkerRecord } from '../types';
import { filterPerformanceRecordsByTimeRange } from '../pages/PerformanceAnalysis';
import {
    applyConfirmedWorkerUuidGroups,
    buildCandidateWorkerLinkGroups,
    buildExecutiveAnalyticsMarkdown,
    buildHierarchicalAnalyticsCsv,
    buildHierarchicalSafetyAnalysis,
    computeLinearSlope,
    computeQuartiles,
    computeUpwardLevelingIndex,
} from '../utils/hierarchicalSafetyAnalytics';

const makeRecord = (
    id: string,
    patch: Partial<WorkerRecord> & { psiBigDataMeta?: { site?: string; submitted?: boolean } } = {},
): WorkerRecord => ({
    id,
    worker_uuid: patch.worker_uuid || id,
    name: patch.name || `근로자-${id}`,
    jobField: patch.jobField || '형틀',
    date: patch.date || '2026-05-15',
    nationality: patch.nationality || '대한민국',
    language: 'ko',
    safetyScore: patch.safetyScore ?? 75,
    safetyLevel: patch.safetyLevel || '중급',
    strengths: [],
    strengths_native: [],
    weakAreas: patch.weakAreas || ['추락 주의'],
    weakAreas_native: [],
    suggestions: [],
    suggestions_native: [],
    handwrittenAnswers: patch.handwrittenAnswers ?? [{ questionNumber: '1', answerText: '고리 체결', koreanTranslation: '고리 체결' }],
    aiInsights: patch.aiInsights || '',
    aiInsights_native: '',
    improvement: '',
    improvement_native: '',
    fullText: patch.fullText || '',
    koreanTranslation: '',
    selfAssessedRiskLevel: '중',
    ...patch,
});

describe('hierarchicalSafetyAnalytics math primitives', () => {
    it('computes quartiles, linear slope, and upward leveling index accurately', () => {
        expect(computeQuartiles([10, 20, 30, 40, 50])).toEqual({ min: 10, p25: 20, median: 30, p75: 40, max: 50 });
        expect(computeLinearSlope([60, 65, 70, 75])).toBe(5);
        expect(computeLinearSlope([70, 65, 60])).toBe(-5);
        expect(computeUpwardLevelingIndex(80, 0)).toBe(85.6);
        expect(computeUpwardLevelingIndex(80, 20)).toBeLessThan(computeUpwardLevelingIndex(80, 5));
    });
});

describe('buildHierarchicalSafetyAnalysis autonomous verdicts', () => {
    const thresholds = { advancedMin: 80, intermediateMin: 60 };

    it('classifies sites into stable, watch, and intervene tiers and tracks non-submitted rate', () => {
        const records = [
            // Site A: stable
            ...['a1', 'a2', 'a3', 'a4'].map((id) => makeRecord(id, {
                safetyScore: 86,
                date: '2026-05-10',
                psiBigDataMeta: { site: '현장A', submitted: true },
            })),
            // Site B: watch (medium score, high spread)
            makeRecord('b1', { safetyScore: 95, date: '2026-05-10', psiBigDataMeta: { site: '현장B', submitted: true } }),
            makeRecord('b2', { safetyScore: 60, date: '2026-05-10', psiBigDataMeta: { site: '현장B', submitted: true } }),
            makeRecord('b3', { safetyScore: 72, date: '2026-05-10', psiBigDataMeta: { site: '현장B', submitted: true } }),
            // Site C: intervene (low score + non-submitted)
            makeRecord('c1', { safetyScore: 42, date: '2026-05-10', psiBigDataMeta: { site: '현장C', submitted: true } }),
            makeRecord('c2', { safetyScore: 0, handwrittenAnswers: [], date: '2026-05-10', psiBigDataMeta: { site: '현장C', submitted: false } }),
        ];

        const result = buildHierarchicalSafetyAnalysis(records, { thresholds });
        const bySite = new Map(result.sites.map((s) => [s.siteName, s]));

        expect(bySite.get('현장A')?.verdictTier).toBe('stable');
        expect(bySite.get('현장B')?.verdictTier).toBe('watch');
        expect(bySite.get('현장C')?.verdictTier).toBe('intervene');
        expect(bySite.get('현장C')?.participationRate).toBe(50);
        expect(bySite.get('현장C')?.nonSubmittedCount).toBe(1);
        expect(bySite.get('현장C')?.submittedAverageScore).toBe(42);
    });

    it('classifies trades into leveled_up, gap_warning, declining, and urgent_tbm', () => {
        const records = [
            // leveled_up
            makeRecord('t1', { jobField: '철근', safetyScore: 84, date: '2026-04-10' }),
            makeRecord('t2', { jobField: '철근', safetyScore: 86, date: '2026-05-10' }),
            // gap_warning (high mean, wide spread, zero high-risk)
            makeRecord('g1', { jobField: '형틀', safetyScore: 98, date: '2026-05-10' }),
            makeRecord('g2', { jobField: '형틀', safetyScore: 92, date: '2026-05-10' }),
            makeRecord('g3', { jobField: '형틀', safetyScore: 62, date: '2026-05-10' }),
            // declining (dropped >= 5 pts MoM)
            makeRecord('d1', { jobField: '시스템', safetyScore: 84, date: '2026-04-10' }),
            makeRecord('d2', { jobField: '시스템', safetyScore: 70, date: '2026-05-10' }),
            // urgent_tbm (low mean)
            makeRecord('u1', { jobField: '직영', safetyScore: 45, date: '2026-05-10' }),
        ];

        const result = buildHierarchicalSafetyAnalysis(records, { thresholds });
        const byTrade = new Map(result.trades.map((t) => [t.trade, t]));

        expect(byTrade.get('철근')?.verdictTier).toBe('leveled_up');
        expect(byTrade.get('형틀')?.verdictTier).toBe('gap_warning');
        expect(byTrade.get('시스템')?.verdictTier).toBe('declining');
        expect(byTrade.get('직영')?.verdictTier).toBe('urgent_tbm');
    });

    it('classifies all five worker care cohorts accurately', () => {
        const records = [
            // immediate_care
            makeRecord('w-care', { worker_uuid: 'WP-1', safetyScore: 45, date: '2026-05-10' }),
            // drop_alert (85 -> 68 = -17)
            makeRecord('w-drop-1', { worker_uuid: 'WP-2', safetyScore: 85, date: '2026-04-10' }),
            makeRecord('w-drop-2', { worker_uuid: 'WP-2', safetyScore: 68, date: '2026-05-10' }),
            // coaching_unsubmitted
            makeRecord('w-unsub', { worker_uuid: 'WP-3', safetyScore: 0, handwrittenAnswers: [], date: '2026-05-10', psiBigDataMeta: { submitted: false } }),
            // rising_growth (62 -> 78 = +16)
            makeRecord('w-rise-1', { worker_uuid: 'WP-4', safetyScore: 62, date: '2026-04-10' }),
            makeRecord('w-rise-2', { worker_uuid: 'WP-4', safetyScore: 78, date: '2026-05-10' }),
            // steady_stable
            makeRecord('w-ok', { worker_uuid: 'WP-5', safetyScore: 82, date: '2026-05-10' }),
        ];

        const result = buildHierarchicalSafetyAnalysis(records, { thresholds });
        const byUuid = new Map(result.workers.map((w) => [w.latestRecord.worker_uuid, w]));

        expect(byUuid.get('WP-1')?.cohort).toBe('immediate_care');
        expect(byUuid.get('WP-2')?.cohort).toBe('drop_alert');
        expect(byUuid.get('WP-3')?.cohort).toBe('coaching_unsubmitted');
        expect(byUuid.get('WP-4')?.cohort).toBe('rising_growth');
        expect(byUuid.get('WP-5')?.cohort).toBe('steady_stable');
        expect(result.cohortCounts).toEqual({
            immediate_care: 1,
            drop_alert: 1,
            coaching_unsubmitted: 1,
            rising_growth: 1,
            steady_stable: 1,
        });
    });

    it('filters all valid-date records when 전체 기간 is selected', () => {
        const records = [
            makeRecord('old', { date: '2024-01-10' }),
            makeRecord('mid', { date: '2025-09-29' }),
            makeRecord('invalid', { date: 'bad-date' }),
        ];
        expect(filterPerformanceRecordsByTimeRange(records, '전체 기간').map((r) => r.id)).toEqual(['old', 'mid']);
    });

    it('detects real psiBigDataMeta.siteName and rosterMatchStatus not_submitted records', () => {
        const records = [
            makeRecord('sub-1', {
                safetyScore: 82,
                psiBigDataMeta: { siteName: '용인 푸르지오 원클러스터 2,3단지', rosterMatchStatus: 'exact' } as never,
            }),
            makeRecord('raw-psi-nonsub-1', {
                safetyScore: 0,
                handwrittenAnswers: [{ questionNumber: '1', answerText: '', koreanTranslation: '' }],
                psiBigDataMeta: { siteName: '용인 푸르지오 원클러스터 2,3단지', rosterMatchStatus: 'not_submitted', submissionCompleteness: 'not_submitted' } as never,
            }),
        ];
        const result = buildHierarchicalSafetyAnalysis(records, { thresholds });
        expect(result.sites[0]?.siteName).toBe('용인 푸르지오 원클러스터 2,3단지');
        expect(result.sites[0]?.nonSubmittedCount).toBe(1);
        expect(result.sites[0]?.participationRate).toBe(50);
        expect(result.cohortCounts.coaching_unsubmitted).toBe(1);
    });

    it('links legacy multi-month workers under candidate_name_nationality while keeping confirmed mode strict', () => {
        const records = [
            makeRecord('raw-oct-1', { worker_uuid: undefined, name: '양창수', nationality: '대한민국', safetyScore: 60, date: '2025-09-29' }),
            makeRecord('raw-nov-1', { worker_uuid: undefined, name: '양창수', nationality: '대한민국', safetyScore: 76, date: '2025-10-27' }),
            makeRecord('raw-oct-2', { worker_uuid: undefined, name: '응우옌', nationality: '베트남', safetyScore: 55, date: '2025-09-29' }),
            makeRecord('raw-nov-2', { worker_uuid: undefined, name: '응우옌', nationality: '베트남', safetyScore: 50, date: '2025-10-27' }),
        ];

        const confirmed = buildHierarchicalSafetyAnalysis(records, { thresholds, identityLinkMode: 'confirmed' });
        expect(confirmed.totalWorkers).toBe(4);
        expect(confirmed.linkageDiagnostics.hasUnlinkedMultiMonthPotential).toBe(true);
        expect(confirmed.linkageDiagnostics.candidateMultiMonthWorkerCount).toBe(2);

        const candidate = buildHierarchicalSafetyAnalysis(records, { thresholds, identityLinkMode: 'candidate_name_nationality' });
        expect(candidate.totalWorkers).toBe(2);
        const yang = candidate.workers.find((w) => w.name === '양창수');
        expect(yang?.assessmentCount).toBe(2);
        expect(yang?.deltaScore).toBe(16);
        expect(yang?.cohort).toBe('rising_growth');
    });

    it('computes domestic vs foreign nationality gap and exports CSV / Markdown summaries', () => {
        const records = [
            makeRecord('kr-1', { name: '김철수', nationality: '대한민국', safetyScore: 80, date: '2026-05-10' }),
            makeRecord('vi-1', { name: '반안', nationality: '베트남', safetyScore: 68, date: '2026-05-10' }),
            makeRecord('id-1', { name: '아구스', nationality: '인도네시아', safetyScore: 72, date: '2026-05-10' }),
        ];

        const analysis = buildHierarchicalSafetyAnalysis(records, { thresholds });
        expect(analysis.domesticVsForeignSummary.domesticMean).toBe(80);
        expect(analysis.domesticVsForeignSummary.foreignMean).toBe(70);
        expect(analysis.domesticVsForeignSummary.gap).toBe(-10);
        expect(analysis.nationalities.map((n) => n.nationality)).toEqual(['대한민국', '베트남', '인도네시아']);

        const csv = buildHierarchicalAnalyticsCsv(analysis);
        expect(csv.startsWith('\uFEFF')).toBe(true);
        expect(csv).toContain('[국적별]');
        expect(csv).toContain('베트남');

        const md = buildExecutiveAnalyticsMarkdown(analysis);
        expect(md).toContain('내·외국인 격차');
        expect(md).toContain('-10점');
    });

    it('builds candidate link groups (flagging trade variations) and permanently assigns deterministic worker UUIDs', () => {
        const records = [
            makeRecord('r-oct-a', { worker_uuid: undefined, name: '홍길동', nationality: '대한민국', jobField: '형틀', date: '2025-09-29' }),
            makeRecord('r-nov-a', { worker_uuid: undefined, name: '홍길동', nationality: '대한민국', jobField: '형틀', date: '2025-10-27' }),
            makeRecord('r-oct-b', { worker_uuid: undefined, name: '이영수', nationality: '대한민국', jobField: '형틀', date: '2025-09-29' }),
            makeRecord('r-nov-b', { worker_uuid: undefined, name: '이영수', nationality: '대한민국', jobField: '철근', date: '2025-10-27' }),
            makeRecord('r-linked-1', { worker_uuid: 'uuid-fixed', workerUuid: 'uuid-fixed', name: '박철수', nationality: '대한민국', jobField: '비계', date: '2025-09-29' }),
            makeRecord('r-linked-2', { worker_uuid: 'uuid-fixed', workerUuid: 'uuid-fixed', name: '박철수', nationality: '대한민국', jobField: '비계', date: '2025-10-27' }),
        ];

        const groups = buildCandidateWorkerLinkGroups(records);
        expect(groups).toHaveLength(2);
        const hong = groups.find((g) => g.name === '홍길동')!;
        const lee = groups.find((g) => g.name === '이영수')!;
        expect(hong.hasTradeVariation).toBe(false);
        expect(hong.proposedWorkerUuid.startsWith('WP-')).toBe(true);
        expect(lee.hasTradeVariation).toBe(true);

        const updated = applyConfirmedWorkerUuidGroups(records, [hong], '2026-12-22T00:00:00.000Z');
        expect(updated).toHaveLength(2);
        expect(updated[0].portableWorkerId).toBe(hong.proposedWorkerUuid);
        expect(updated[0].worker_uuid).toBe(hong.proposedWorkerUuid);
        expect(updated[1].portableWorkerId).toBe(hong.proposedWorkerUuid);
        expect(updated[1].worker_uuid).toBe(hong.proposedWorkerUuid);
        expect(updated[0].auditTrail?.at(-1)?.stage).toBe('validation');
        expect(updated[0].auditTrail?.at(-1)?.actor).toBe('ADMIN_RECONCILIATION');

        const mergedRecords = records.map((r) => updated.find((u) => u.id === r.id) || r);
        const confirmedAfter = buildHierarchicalSafetyAnalysis(mergedRecords, { thresholds, identityLinkMode: 'confirmed' });
        expect(confirmedAfter.workers.find((w) => w.name === '홍길동')?.assessmentCount).toBe(2);
        expect(buildCandidateWorkerLinkGroups(mergedRecords)).toHaveLength(1);
    });
});
