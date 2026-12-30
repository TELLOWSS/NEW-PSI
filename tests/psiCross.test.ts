import { describe, it, expect } from 'vitest';
import { compareRates, crossView } from '../components/analytics/PsiCross.mjs';
import { previewEvidence } from '../utils/psiEvidence';
import { reviewIndex } from '../utils/statisticsReview';
import type { WorkerRecord } from '../types';

const sample = {
    day: '2026-01-01',
    yes: 8,
    n: 10,
    depth: 2,
    depthN: 5,
    joint: 3,
    jointN: 7,
    blank: 0,
    absent: 2,
    other: 0,
};
describe('Cross checking writing signals', () => {
    it('uses independent denominators, preserves sign reversals and exact zero', () => {
        const { result, heading } = compareRates(sample, { ...sample, n: 9, blank: 3, absent: 4 });
        expect(result[0].diff).toBeGreaterThan(0);
        expect(result[1].diff).toBeLessThan(0);
        expect(result[2].b.v).toBe(50);
        expect(result[3].diff).toBe(0);
        expect(result[3].b.v).toBe(40);
        expect(result[4].b.d).toBe(7);
        expect(heading).toContain('방향이 다릅니다');
        const html = crossView(sample, { ...sample, n: 9, blank: 3, absent: 4 });
        expect(html).toContain('이 화면이 보여주는 의미');
        expect(html).toContain('초록(위험표현 확인)');
        expect(html).not.toContain('분모');
    });
    it('omits missing roster and invalid comparisons', () => {
        const none = { ...sample, n: 0, yes: 0, depthN: 0, absent: undefined };
        expect(compareRates(undefined, none).result.every((r) => r.diff === null)).toBe(true);
        expect(crossView(undefined, none)).not.toMatch(/NaN|Infinity|undefined/);
        expect(compareRates(sample, none).result[2].b.v).toBeNull();
        expect(compareRates(sample, { ...sample, other: 1 }).result[2].b.v).toBeNull();
    });
    it('partitions non-submission by day only in a reconciled scope', () => {
        const row = (id: string, day: string, absent = false) =>
            ({
                id,
                siteId: 'site',
                date: day,
                name: 'never-render',
                handwrittenAnswers: [],
                psiBigDataMeta: { formCode: 'FORM-1', submissionCompleteness: absent ? 'not_submitted' : 'full' },
            }) as unknown as WorkerRecord;
        const a = '2026-01-01',
            b = '2026-02-02';
        const records = [row('a', a), row('b', b), row('c', a, true), row('d', b, true), row('e', b, true)];
        const s = previewEvidence(records);
        const review = (rows: WorkerRecord[], count?: number) =>
            reviewIndex(s.rows, [], rows, 0, count).rounds.map((r) => r.nonSubmitted);
        expect(review(records, 3)).toEqual([1, 2]);
        expect(review(records)).toEqual([undefined, undefined]);
        expect(review(records.slice(1), 3)).toEqual([undefined, undefined]);
        expect(review([...records.slice(0, 4), { ...records[4], siteId: 'other' }], 3)).toEqual([undefined, undefined]);
        expect(review([...records.slice(0, 4), { ...records[4], date: '' }], 3)).toEqual([undefined, undefined]);
    });
    it('renders 1-3 gen worker opinion intake cross-comparison without PII or jargon', () => {
        const prev = {
            ...sample,
            w: {
                opinionIntake: {
                    submitted: 100,
                    proposals: 2,
                    immediate: 0,
                    personal: 95,
                    none: 3,
                    aiPrecomputed: 2,
                    categories: { '장비·신호·통제': 2 },
                },
            },
        };
        const cur = {
            ...sample,
            day: '2026-12',
            w: {
                opinionIntake: {
                    submitted: 67,
                    proposals: 14,
                    immediate: 5,
                    personal: 40,
                    none: 13,
                    aiPrecomputed: 14,
                    categories: { '시설·가설 보강': 6, '장비·신호·통제': 4, '작업환경·정리정돈': 4 },
                },
            },
        };
        const html = crossView(prev, cur);
        expect(html).toContain('근로자 의견 청취 · 교차 비교 (1~3세대 통합)');
        expect(html).toContain('유형별 의견 청취 분포 (선택 회차 14건)');
        expect(html).toContain('시설·가설 보강');
        expect(html).toContain('AI 문맥 판별(14건)');
        expect(html).not.toContain('분모');
    });
});
