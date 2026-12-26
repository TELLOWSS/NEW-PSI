import { describe, it, expect } from 'vitest';
import type { WorkerRecord } from '../types';
import { previewEvidence } from '../utils/psiEvidence';
import { splitInstantRows } from '../utils/instantAnalysis';
import { storyStats, survival } from '../utils/statisticsStory';

const record = (id: string, text = '추락', source = 'explicit', date = '2026-06-01') =>
    ({
        id,
        date,
        siteId: 'one',
        workerUuid: 'test-private',
        name: '비공개합성',
        language: 'KO',
        jobField: '형틀',
        handwrittenAnswers: [
            { questionNumber: '2', answerText: text },
            { questionNumber: '4', answerText: '안전모 착용' },
        ],
        psiBigDataMeta: {
            formCode: 'PSI-RA-01',
            standardHazards: ['fall'],
            hazardSource: source,
            submissionCompleteness: 'full',
            specificityLevel: 1,
        },
    }) as unknown as WorkerRecord;
const stats = (records: WorkerRecord[]) =>
    storyStats(
        splitInstantRows(previewEvidence(records).rows, (r) => (r.id === 'held' ? 'hold' : undefined)).ready,
        records,
        Date.parse('2026-06-08'),
    );
describe('통계 분석', () => {
    it('counts the union and excludes blank, suspect, unresolved IDs, withheld, rejected and absent rows', () => {
        const list = [
            record('a'),
            record('b', '아무개'),
            record('c', '감전', 'inferred'),
            record('d', '미확인', 'mixed'),
            record('held'),
            record('dup'),
            record('dup'),
            record('raw-psi-nonsub-1'),
        ];
        const blank = record('blank');
        blank.psiBigDataMeta!.submissionCompleteness = 'full_blank';
        const suspect = record('suspect');
        suspect.psiBigDataMeta!.mistranslatedFormFlag = true;
        const result = stats([...list, blank, suspect, { ...record('error'), reviewStatus: 'REJECTED' }]);
        expect(result).toMatchObject({
            total: 4,
            check: 2,
            word: 2,
            both: 1,
            yes: 3,
            missing: 1,
            blank: 1,
            other: 1,
        });
        expect(result.hazards[0]).toMatchObject({ label: '추락', n: 2 });
        expect(JSON.stringify(result)).not.toMatch(/test-private|비공개합성|아무개/);
    });
    it('separates stale, invalid and exclusive options from direct third-form choices', () => {
        const third = (id: string, keys: string[]) =>
            ({
                ...record(id),
                psiBigDataMeta: { formCode: 'PSI-RA-02', submissionCompleteness: 'full' },
                ra02Metadata: { formCode: 'PSI-RA-02', q2SelectedHazards: keys, q2ValidationStatus: 'valid' },
            }) as unknown as WorkerRecord;
        expect(
            stats([
                third('x', ['fall']),
                third('y', ['fall', 'none']),
                third('z', ['unknown']),
                { ...third('w', ['caught']), pendingStructuredQuestions: [2] },
            ]),
        ).toMatchObject({ check: 1, word: 0, total: 4 });
    });
    it('keeps sites separate, omits ambiguous dates and never fills missing months', () => {
        const a = record('a'),
            b = record('b', '추락', 'explicit', '2026-09-01');
        b.psiBigDataMeta!.specificityLevel = 3;
        expect(stats([a, b]).people).toEqual([1, 0, 0]);
        expect(stats([a, { ...b, siteId: 'two' }]).people).toEqual([0, 0, 0]);
        const s = stats([a, b, record('ambiguous')]);
        expect(s.people).toEqual([0, 0, 0]);
        expect(s.trend).toHaveLength(2);
        expect(s.hazards[0].months).toBe(2);
    });
    it('uses risk sets before same-day censoring and keeps open cases in the estimate', () => {
        const steps = survival([
            { days: 1, done: true },
            { days: 1, done: false },
            { days: 2, done: true },
            { days: 3, done: false },
        ]);
        expect(steps.map((x) => x.atRisk)).toEqual([4, 2, 1]);
        expect(steps[2].probability).toBe(0.375);
        expect(survival([])).toEqual([]);
    });
    it('distinguishes first closure, reopening, missing evidence and future timestamps', () => {
        const start = { id: 'o', caseId: 's', timestamp: '2026-06-01', questionNumber: 2, status: 'open' };
        const done = {
            ...start,
            id: 'd',
            status: 'completed',
            verifiedBy: '합성',
            evidenceNote: '증빙 자료 확인',
            timestamp: '2026-06-03',
        };
        const withCase = (id: string, ...events: unknown[]) =>
            ({ ...record(id), riskFollowupEvents: [start, ...events] }) as WorkerRecord;
        const s = stats([
            withCase('a', done, { ...start, status: 'reopened', timestamp: '2026-06-04' }),
            withCase('b', { ...done, verifiedBy: '' }),
            withCase('c', { ...done, timestamp: '2030-01-01' }),
            withCase('d'),
        ]);
        expect(s.cases).toMatchObject({ events: 1, completed: 0, total: 2, excluded: 2, medianDays: 2 });
    });
});
