import { describe, expect, it } from 'vitest';
import type { WorkerRecord } from '../types';
import {
    buildNonSubmissionAnalytics,
    buildNonSubmissionCsv,
    extractNonSubmittedRecords,
    type NonSubmissionGuidanceMap,
} from '../utils/nonSubmissionGuidance';

const rec = (id: string, name: string, trade: string, date: string, absent: boolean): WorkerRecord => ({
    id,
    name,
    jobField: trade,
    date,
    nationality: '한국',
    language: 'KO',
    psiBigDataMeta: {
        rosterMatchStatus: absent ? 'not_submitted' : 'exact',
        submissionCompleteness: absent ? 'not_submitted' : 'full',
    },
} as unknown as WorkerRecord);

describe('nonSubmissionGuidance', () => {
    it('extracts non-submitted records, calculates trade participation, flags repeat alerts, and exports CSV', () => {
        const records = [
            rec('1', '김철수', '형틀', '2026-10-28', false),
            rec('2', '이영희', '형틀', '2026-10-28', true),
            rec('3', '이영희', '형틀', '2026-11-24', true),
            rec('4', '박민수', '철근', '2026-11-24', true),
            rec('5', '최지훈', '철근', '2026-11-24', false),
        ];

        expect(extractNonSubmittedRecords(records)).toHaveLength(3);

        const guidance: NonSubmissionGuidanceMap = {
            '2': {
                recordId: '2',
                workerKey: '이영희::형틀::한국',
                workerName: '이영희',
                trade: '형틀',
                nationality: '한국',
                month: '2026-10',
                date: '2026-10-28',
                siteName: '용인',
                guidedAt: '2026-10-29T09:00:00Z',
                guidedBy: '안전팀장',
                note: '1차 개별 계도',
            },
        };

        const analytics = buildNonSubmissionAnalytics(records, guidance);
        expect(analytics.rosterTotal).toBe(5);
        expect(analytics.submittedTotal).toBe(2);
        expect(analytics.notSubmittedTotal).toBe(3);
        expect(analytics.guidedTotal).toBe(1);
        expect(analytics.unguidedTotal).toBe(2);
        expect(analytics.participationRate).toBe(40);
        expect(analytics.guidanceRate).toBeCloseTo(33.3, 1);

        expect(analytics.byTrade[0].trade).toBe('형틀');
        expect(analytics.byTrade[0].notSubmitted).toBe(2);
        expect(analytics.byTrade[0].guided).toBe(1);

        expect(analytics.repeatAlerts).toHaveLength(1);
        expect(analytics.repeatAlerts[0]).toMatchObject({
            workerName: '이영희',
            missCount: 2,
            unguidedCount: 1,
            months: ['2026-10', '2026-11'],
        });

        const csv = buildNonSubmissionCsv(analytics, guidance);
        expect(csv.startsWith('\uFEFF')).toBe(true);
        expect(csv).toContain('계도 완료');
        expect(csv).toContain('1차 개별 계도');
        expect(csv).toContain('미실시');
    });
});
