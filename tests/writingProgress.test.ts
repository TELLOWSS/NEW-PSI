import { describe, it, expect } from 'vitest';
import type { WorkerRecord } from '../types';
import { previewEvidence, reviewEvidence } from '../utils/psiEvidence';
import { reviewIndex } from '../utils/statisticsReview';
const a = '2026-02-10',
    b = '2026-03-12';
function record(id: string, date: string, score = 1, risks = ['fall']): WorkerRecord {
    return {
        id,
        date,
        siteId: 'one',
        workerUuid: 'stable-test-id',
        name: '비공개',
        language: 'KO',
        handwrittenAnswers: [
            { questionNumber: '2', answerText: '선택' },
            { questionNumber: '4', answerText: '확인' },
        ],
        psiBigDataMeta: {
            formCode: 'PSI-RA-01',
            submissionCompleteness: 'full',
            specificityLevel: score,
            standardHazards: risks,
            hazardSource: 'explicit',
        },
    } as unknown as WorkerRecord;
}
function third(id: string, date: string, body = '합성 건의') {
    const r = record(id, date);
    r.psiBigDataMeta!.formCode = 'PSI-RA-02';
    return {
        ...r,
        ra02Metadata: {
            formCode: 'PSI-RA-02',
            q2ValidationStatus: 'valid',
            q2SelectedHazards: ['fall'],
            q4SiteRequest: body,
            q4Status: 'provided',
        },
    } as unknown as WorkerRecord;
}
function build(records: WorkerRecord[]) {
    return reviewIndex(previewEvidence(records).rows, [], records, 0);
}
describe('재작성 변화', () => {
    it('compares 1 to 2, detects a changed type even at equal breadth and uses the first date', () => {
        const data = build([
            record('later', b, 2, ['caught']),
            record('early', a),
            record('middle', '2026-02-28', 3, ['caught', 'fall']),
        ]).writing.get(b)!;
        expect(data.pairs).toBe(1);
        expect(data.measures[0].up).toBe(1);
        expect(data.measures[1].same).toBe(1);
        expect(data.introduced).toBe(1);
        expect(JSON.stringify(data)).not.toMatch(/stable-test-id|비공개/);
    });
    it('counts distinct risks, excludes unclassified signals from changes and never treats missing scores as low', () => {
        const latest = record('second', b, 0, ['fall', 'caught', 'caught']);
        const pair = build([record('first', a), latest]).writing.get(b)!;
        expect(pair.measures[0]).toMatchObject({ up: 0, same: 0, down: 0, valid: 0 });
        expect(pair.measures[1].up).toBe(1);
        const unknown = build([record('first', a), record('new', b, 2, [])]).writing.get(b)!;
        expect(unknown.measures[1]).toMatchObject({ up: 0, same: 0, down: 0 });
    });
    it('never joins by name, across sites or forms, or with conflicting IDs, blank or duplicate endpoints', () => {
        const old = record('first', a);
        const next = record('second', b);
        const blank = record('blank', a);
        blank.psiBigDataMeta!.submissionCompleteness = 'full_blank';
        for (const list of [
            [old, { ...next, siteId: 'two' }],
            [old, third('third', b)],
            [old, { ...next, workerUuid: undefined }],
            [old, { ...next, worker_uuid: 'other' }],
            [old, record('another', a), next],
            [old, next, record('another', b)],
            [blank, next],
        ])
            expect(build(list).writing.get(b)?.pairs).toBe(0);
    });
    it('separates a written suggestion, a confirmed request and a no-request judgement, excluding merged fields', () => {
        const yes = third('yes', b),
            no = third('no', b),
            pending = third('pending', b),
            mixed = third('mixed', b);
        yes.handwrittenAnswers = reviewEvidence(yes, 'request');
        no.handwrittenAnswers = reviewEvidence(no, 'no-request');
        mixed.ra02Metadata!.q4Unseparated = true;
        const data = build([yes, no, pending, mixed, third('empty', b, '')]);
        expect(data.writing.get(b)).toMatchObject({
            third: 5,
            readable: 4,
            entered: 3,
            confirmed: 1,
            pending: 1,
            unresolved: 1,
        });
        expect(data.queues.suggestions.map((t) => t.row.id).sort()).toEqual(['pending', 'yes']);
    });
    it('checks joint action only for readable, separate fields', () => {
        const before = third('old', a),
            after = third('now', b);
        after.ra02Metadata!.q4PersonalAction = '장비 확인';
        expect(build([before, after]).writing.get(b)!.measures[2].up).toBe(1);
        after.ra02Metadata!.q4Unseparated = true;
        expect(build([before, after]).writing.get(b)!.measures[2].valid).toBe(0);
    });
});
