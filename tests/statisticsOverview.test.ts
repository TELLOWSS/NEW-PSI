import { describe, it, expect } from 'vitest';
import { compareWindow, pendingAtWeek } from '../utils/statisticsOverview';
import { reviewIndex, type Round } from '../utils/statisticsReview';
import { survival, type StoryStats } from '../utils/statisticsStory';
import type { Evidence } from '../utils/psiEvidence';

function round(day: string, yes: number, total: number, blank = 0): Round {
    return {
        day,
        yes,
        total,
        size: total + blank,
        forms: '2차',
        sites: ['A'],
        checkOnly: yes,
        wordOnly: 0,
        both: 0,
        checked: 0,
        blank: Array(blank),
        missing: Array(total - yes),
    };
}
describe('한눈에 비교', () => {
    it('checks the direction of both rates before rounding and accounts for blanks', () => {
        const data = compareWindow([round('01', 8, 10), round('02', 9, 10, 5)])!;
        expect(data.metrics[0].delta).toBeCloseTo(10);
        expect(data.metrics[1].delta).toBeCloseTo(-20);
        expect(data.metrics[2].delta).toBeCloseTo(100 / 3);
        expect(data.headline).toContain('반대');
    });
    it('uses the sum of denominators, ends at the selected date, and avoids future data', () => {
        const days = [round('01', 1, 1), round('02', 0, 1), round('03', 1, 8), round('04', 8, 8)];
        const data = compareWindow(days, '03')!;
        expect(data.series.map((v) => v.average)).toEqual([undefined, undefined, 0.2]);
        expect(compareWindow(days)!.series.at(-1)!.average).toBeCloseTo(9 / 17);
        expect(compareWindow([])).toBeUndefined();
    });
    it('does not bridge unknown, mixed, changed or empty rounds', () => {
        const a = round('01', 1, 1),
            b = round('02', 1, 1),
            c = round('03', 1, 1);
        for (const patch of [
            { forms: '1차' },
            { forms: '기타' },
            { forms: '1차·2차' },
            { sites: ['미지정'] },
            { sites: ['B'] },
            { sites: ['A', 'B'] },
        ]) {
            const data = compareWindow([a, { ...b, ...patch }, c])!;
            expect(data.metrics[0].delta).toBeUndefined();
            expect(data.series.length).toBe(1);
        }
        expect(compareWindow([a, round('02', 0, 0, 2), c])!.series.length).toBe(1);
        expect(compareWindow([a, round('02', 0, 0, 2)])!.metrics[0].b.value).toBeUndefined();
    });
    it('partitions the dated records once and excludes other content from the blank sensitivity denominator', () => {
        const items = Array.from({ length: 6 }, (_, j) => ({
            id: String(j),
            day: '2026-01-01',
            legacy: true,
            form: 'PSI-RA-01',
            site: 'one',
            blank: j === 4,
            suspect: j === 5,
            trade: '형틀',
            provenance: '직접 선택',
            hazards: [0, 2].includes(j) ? ['추락·높은 곳 떨어짐'] : [],
            q2Terms: [1, 2].includes(j) ? ['추락·높은 곳 떨어짐'] : [],
        })) as unknown as Evidence[];
        const { rounds } = reviewIndex(items, [], [], 0);
        expect(rounds[0]).toMatchObject({ checkOnly: 1, wordOnly: 1, both: 1, yes: 3, total: 4, size: 6 });
        expect(compareWindow(rounds)!.metrics.map((m) => m.b.d)).toEqual([4, 5, 6]);
    });
    it('estimates first completion before 168 hours and never extrapolates past censoring', () => {
        const pending = (...pairs: [number, boolean][]) =>
            pendingAtWeek({
                total: pairs.length,
                curve: survival(pairs.map(([days, done]) => ({ days, done }))),
            } as StoryStats['cases']);
        expect(pending()).toBeUndefined();
        expect(pending([1, true], [6, false])).toBeUndefined();
        expect(pending([6, true])).toBe(0);
        expect(pending([0, false], [6, true], [7, true])).toBe(0.5);
        expect(pending([7, false])).toBe(1);
    });
});
