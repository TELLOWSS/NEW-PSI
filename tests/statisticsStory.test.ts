import { describe, it, expect } from 'vitest';
import type { WorkerRecord } from '../types';
import { matchesSite, reviewIndex, uniqueRecords } from '../utils/statisticsReview';
import { previewEvidence, reviewEvidence } from '../utils/psiEvidence';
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

describe('통계에서 원본으로', () => {
    const build = (records: WorkerRecord[]) => {
        const { ready, checked } = splitInstantRows(previewEvidence(records).rows, (r) =>
            r.id === 'hold' ? 'hold' : 'ok',
        );
        return reviewIndex(ready, checked, records, Date.parse('2026-06-08T15:30:00Z'));
    };
    it('reconciles both 97.2% rounds, separating blanks, pending review and duplicate IDs', () => {
        function round(date: string, total: number, missing: number, blank: number) {
            return Array.from({ length: total + blank }, (_, i) => {
                const r = record(date + i, i < missing ? '미확인' : '추락', 'inferred', date);
                if (i >= total) r.psiBigDataMeta!.submissionCompleteness = 'full_blank';
                return r;
            });
        }
        const rows = [
            ...round('2026-02-25', 217, 6, 2),
            ...round('2026-11-24', 107, 3, 8),
            record('hold'),
            record('dup'),
            record('dup'),
        ];
        const result = build(rows);
        expect(
            result.rounds.map((r) => [r.total, ((100 * r.yes) / r.total).toFixed(1), r.missing.length, r.blank.length]),
        ).toEqual([
            [217, '97.2', 6, 2],
            [107, '97.2', 3, 8],
        ]);
        expect(result.queues.missing).toHaveLength(stats(rows).missing);
        expect(result.queues.blank).toHaveLength(stats(rows).blank);
        expect(result.index.has('dup')).toBe(false);
        expect(uniqueRecords([record('same'), record(' same ')]).size).toBe(0);
    });
    it('denies scope drift and keeps blank-only days without inventing a denominator', () => {
        const r = record('blank');
        r.psiBigDataMeta!.submissionCompleteness = 'full_blank';
        expect(build([r]).rounds[0].total).toBe(0);
        expect(matchesSite(r, 'one', 'one')).toBe(true);
        expect(matchesSite(r, 'one', 'two')).toBe(false);
        expect(matchesSite(r, 'one', '')).toBe(false);
        expect(matchesSite({ ...r, siteId: 'two' }, 'one')).toBe(false);
    });
    it('links a confirmed request to its in-scope case, never an unrelated site', () => {
        const r = record('request');
        r.psiBigDataMeta!.formCode = 'PSI-RA-02';
        r.handwrittenAnswers = reviewEvidence(r, 'request');
        const owner = {
            ...record('external'),
            riskFollowupEvents: [
                { caseId: 'case', id: 'op', timestamp: '2026-06-01', questionNumber: 4, status: 'open' },
            ],
            workerVoiceEvents: [{ caseId: 'case', kind: 'link', opinion: { recordId: r.id, questionNumber: 4 } }],
        } as unknown as WorkerRecord;
        const result = build([r, owner]);
        expect(result.queues.requests).toHaveLength(1);
        expect(result.links.get(r.id)?.[0].row.id).toBe(owner.id);
        expect(build([r, { ...owner, siteId: 'other' }]).links.has(r.id)).toBe(false);
    });
    it('tracks overlapping queues, Korea date boundaries, reopening, invalid evidence and checked cases', () => {
        const base = {
            id: 'e',
            caseId: 'case',
            questionNumber: 4,
            timestamp: '2026-06-01',
            status: 'open',
            dueDate: '2026-06-08',
            owner: '',
        };
        const done = {
            ...base,
            id: 'd',
            status: 'completed',
            verifiedBy: '합성',
            evidenceNote: '현장 자료 확인',
            timestamp: '2026-06-02',
        };
        const withEvents = (id: string, ...events: unknown[]) =>
            ({ ...record(id), riskFollowupEvents: [base, ...events] }) as WorkerRecord;
        const rows = [
            withEvents('due'),
            withEvents('open', done, {
                ...base,
                id: 're',
                status: 'reopened',
                timestamp: '2026-06-04',
                owner: '합성',
                dueDate: '2026-06-09',
            }),
            withEvents('waiting', done),
            withEvents('invalid', { ...done, verifiedBy: '' }),
        ];
        const { queues } = build(rows);
        expect(queues.open).toHaveLength(2);
        expect(queues.overdue.map((t) => t.row.id)).toEqual(['due']);
        expect(queues.unassigned).toHaveLength(1);
        expect(queues.waiting).toHaveLength(1);
        expect(queues.reopened[0].row.id).toBe('open');
    });
});
