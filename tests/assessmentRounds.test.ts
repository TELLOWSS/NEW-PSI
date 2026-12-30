import { describe, it, expect } from 'vitest';
import type { WorkerRecord } from '../types';
import { previewEvidence } from '../utils/psiEvidence';
import { reviewIndex } from '../utils/statisticsReview';
import { storyStats } from '../utils/statisticsStory';
import { compareWindow } from '../utils/statisticsOverview';
import { assessmentScope, compareTwoRoundsCrossForm, indicators, initialPlan, type Plan } from '../utils/assessmentRounds';

const a = '2026-12-28',
    b = '2026-12-29',
    next = '2027-01-02';
function sample(id: string, date: string, workerUuid = id, siteId = 'A', status = 'full'): WorkerRecord {
    return {
        id,
        date,
        siteId,
        workerUuid,
        language: 'KO',
        jobField: date === a ? '철근' : '알폼',
        handwrittenAnswers: [{ questionNumber: '2', answerText: '선택' }],
        psiBigDataMeta: { formCode: 'PSI-RA-02', submissionCompleteness: status, specificityLevel: date === b ? 3 : 1 },
        ra02Metadata: {
            formCode: 'PSI-RA-02',
            q2ValidationStatus: 'valid',
            q2SelectedHazards: ['fall'],
            q4Status: 'provided',
            q4SiteRequest: date === b ? '합성 건의' : '',
        },
    } as unknown as WorkerRecord;
}
function run(records: WorkerRecord[], patch: Partial<Plan> = {}) {
    const { rows, absent } = previewEvidence(records);
    const scope = assessmentScope(rows, rows, records, { ...initialPlan, ...patch }, absent);
    const model = reviewIndex(scope.rows, [], records, 0, scope.absenceCount, scope.roster);
    return { scope, ...model, story: storyStats(scope.rows, model.scoped) };
}
describe('평가 회차', () => {
    it('pools main and makeup before all calculations with immutable source dates and weighted denominators', () => {
        const records = [sample('a', a), sample('b', a), sample('c', a), sample('d', b)];
        const { rounds, scope, story, writing } = run(records);
        expect(rounds.map((r) => r.day)).toEqual(['2026-12']);
        expect(story.trend).toHaveLength(1);
        expect(compareWindow(rounds)?.prior).toBeUndefined();
        const w = writing.get('2026-12')!;
        expect(w.pairs).toBe(0);
        expect(indicators(rounds[0], w)[1]).toMatchObject({ rate: 25, n: 1, d: 4 });
        expect(indicators(rounds[0], w)[4]).toMatchObject({ rate: 25, n: 1, d: 4 });
        expect(scope.original.get('d')!.day).toBe(b);
        expect(records[3].date).toBe(b);
        expect(scope.dayCounts.get('2026-12')?.get(a)).toBe(3);
        expect(run(records, { trade: '알폼' }).rounds[0].size).toBe(1);
    });
    it('does not compare a repeated identity in one round and still permits intentional day-based comparisons', () => {
        const r = [sample('a', a, 'X'), sample('b', b, 'X')];
        expect(run(r).story.people).toEqual([0, 0, 0]);
        expect(run(r).scope.duplicate).toBe(1);
        expect(run(r, { unit: 'day' }).writing.get(b)?.pairs).toBe(1);
        expect(run([...r, sample('c', next, 'X')]).writing.get('2027-01')?.pairs).toBe(0);
    });
    it('applies explicit cross-month links before month selection and only within that site', () => {
        const links = [{ site: 'A', from: next, to: a, reason: '강설' }];
        const records = [sample('a', a), sample('b', next), sample('c', next, 'c', 'B')];
        expect(run(records, { links }).rounds.map((r) => r.size)).toEqual([2, 1]);
        expect(run(records, { links, months: ['2026-12'] }).rounds[0].size).toBe(2);
        expect(run(records, { links, unit: 'day' }).rounds.map((r) => r.day)).toEqual([a, next]);
        expect(run(records, { links: [], site: 'A' }).rounds).toHaveLength(2);
    });
    it('uses only selected non-consecutive year-months for trends, first and last and review tasks', () => {
        const records = [
            sample('a', '2025-12-02', 'X'),
            sample('b', '2026-11-30', 'X'),
            sample('c', b, 'X'),
            sample('d', 'invalid'),
        ];
        const m = run(records, { months: ['2026-12', '2025-12'] });
        expect(m.story.trend.map((t) => t.date)).toEqual(['2025-12', '2026-12']);
        expect(m.writing.get('2026-12')?.measures[0].up).toBe(1);
        expect(m.queues.suggestions[0].row.day).toBe('2026-12');
        expect(m.scope.original.get('c')?.day).toBe(b);
        expect(run(records).story.undated).toBe(1);
        expect(run(records, { months: ['2025-12'], language: 'VI' }).rounds).toHaveLength(0);
    });
    it('reconciles absences without matching on names or silently treating incomplete rosters as zero', () => {
        const r = [
            sample('a', a),
            sample('b', b, 'X'),
            sample('c', a, 'X', 'A', 'not_submitted'),
            sample('d', a, 'D', 'A', 'not_submitted'),
            sample('e', b, 'D', 'A', 'not_submitted'),
        ];
        const m = run(r);
        expect(m.rounds[0].nonSubmitted).toBe(1);
        expect(m.scope.reconciled).toBe(2);
        expect(run(r, { trade: '철근' }).scope.absenceCount).toBeUndefined();
        r[1].workerUuid = '';
        expect(run(r).rounds[0].nonSubmitted).toBeUndefined();
        expect(run(r).scope.withheld).toBe(true);
    });
    it('holds changes across form versions and excludes unknown dates', () => {
        const r = sample('b', b, 'X');
        r.psiBigDataMeta!.formCode = 'PSI-RA-01';
        delete r.ra02Metadata;
        const m = run([r, sample('d', next, 'X')]);
        expect(compareWindow(m.rounds)?.comparable).toBe(false);
        expect(m.writing.get('2027-01')?.pairs).toBe(0);
    });
    it('supports explicit side-by-side reference comparison across 2nd and 3rd gen without weakening compareWindow', () => {
        const r2 = sample('b', b, 'X');
        r2.psiBigDataMeta!.formCode = 'PSI-RA-01';
        (r2.psiBigDataMeta as Record<string, unknown>).workerOpinionIntake = { isProposal: false, kind: 'personal' };
        delete r2.ra02Metadata;
        const r3 = sample('d', next, 'X');
        (r3.psiBigDataMeta as Record<string, unknown>).workerOpinionIntake = { isProposal: true, kind: 'site_request' };
        const m = run([r2, r3]);
        // Strict safeguard remains untouched!
        expect(compareWindow(m.rounds)?.comparable).toBe(false);
        const [baseRound, targetRound] = m.rounds;
        const baseRows = m.scope.rows.filter((x) => x.day === baseRound.day);
        const targetRows = m.scope.rows.filter((x) => x.day === targetRound.day);
        const pair = compareTwoRoundsCrossForm(
            baseRound,
            targetRound,
            m.writing.get(baseRound.day),
            m.writing.get(targetRound.day),
            baseRows,
            targetRows,
        );
        expect(pair.isCrossForm).toBe(true);
        expect(pair.baseForm).toBe('2차');
        expect(pair.targetForm).toBe('3차');
        const propRow = pair.metrics.find((x) => x.key === 'proposal')!;
        expect(propRow.base).toEqual({ n: 0, d: 1, rate: 0 });
        expect(propRow.target).toEqual({ n: 1, d: 1, rate: 100 });
        expect(propRow.delta).toBe(100);
        expect(propRow.basisNote).toContain('참고 비교');
    });
});
it('keeps ambiguous repeat endpoints out of both views when a duplicate is blank', () => {
    const m = run([sample('a', a, 'X'), sample('b', b, 'X', 'A', 'full_blank'), sample('c', next, 'X')]);
    expect(m.story.people).toEqual([0, 0, 0]);
    expect(m.writing.get('2027-01')?.pairs).toBe(0);
});
