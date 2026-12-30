import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, it, expect } from 'vitest';
import { StatisticsOverview } from '../components/analytics/StatisticsOverview';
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
    it('distinguishes unverified ok-filter empty state from missing-date and filter-empty states', () => {
        const baseProps = {
            setDay: () => undefined,
            rounds: [],
            writing: new Map(),
            inspect: () => undefined,
            detail: () => undefined,
            undated: 0,
            excluded: 0,
        };
        const unverifiedHtml = renderToStaticMarkup(
            React.createElement(StatisticsOverview, {
                ...baseProps,
                filterMode: 'ok',
                totalReadyCount: 182,
                checkedCount: 0,
                onShowAll: () => undefined,
            }),
        );
        expect(unverifiedHtml).toContain('대조·승인된 기록이 아직 없습니다');
        expect(unverifiedHtml).toContain('전체 포함으로 보기');
        expect(unverifiedHtml).not.toContain('작성일이 확인된 기록이 필요합니다');

        const filterEmptyHtml = renderToStaticMarkup(
            React.createElement(StatisticsOverview, {
                ...baseProps,
                filterMode: 'all',
                totalReadyCount: 182,
            }),
        );
        expect(filterEmptyHtml).toContain('선택한 조건에 맞는 기록이 없습니다');

        const duplicateHeldHtml = renderToStaticMarkup(
            React.createElement(StatisticsOverview, {
                ...baseProps,
                totalReadyCount: 0,
                heldCount: 6448,
                excluded: 6448,
            }),
        );
        expect(duplicateHeldHtml).toContain('중복·누락된 기록 때문에 집계할 수 없습니다');
        expect(duplicateHeldHtml).toContain('6,448건');
        expect(duplicateHeldHtml).not.toContain('작성일이 확인된 기록이 필요합니다');

        const nonSubOnlyHtml = renderToStaticMarkup(
            React.createElement(StatisticsOverview, {
                ...baseProps,
                totalReadyCount: 0,
                absentCount: 29,
            }),
        );
        expect(nonSubOnlyHtml).toContain('실제 제출된 기록지가 없습니다');

        const genuinelyUndatedHtml = renderToStaticMarkup(
            React.createElement(StatisticsOverview, {
                ...baseProps,
                undated: 5,
                totalReadyCount: 5,
            }),
        );
        expect(genuinelyUndatedHtml).toContain('작성일이 확인된 기록이 필요합니다');
        expect(genuinelyUndatedHtml).toContain('날짜 미확인 5건');
    });
});
