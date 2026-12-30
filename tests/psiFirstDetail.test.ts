import { describe, expect, it } from 'vitest';
import { firstDetail } from '../utils/psiFirstDetail';
import { calc, recent, recentAllForms } from '../components/analytics/PsiBoard.mjs';

describe('PSI statistics board', () => {
    it('censors after the last known score, excludes prevalent events and preserves risk sets', () => {
        const result = firstDetail([
            [1, 3, 1],
            [2, 2, 3],
            [2, 1, 1, 1],
            [1, 1, undefined, 3],
            [2],
            [3, 3],
            [undefined, 1],
        ]);
        expect(result.base).toBe(5);
        expect(result.dropout).toBe(1);
        expect(result.steps).toEqual([
            { n: 4, d: 1, c: 1, s: 0.75 },
            { n: 2, d: 1, c: 0, s: 0.375 },
            { n: 1, d: 0, c: 1, s: 0.375 },
        ]);
        expect(result.rmst).toBe(2.125);
    });
    it('does not extrapolate beyond observation', () => {
        expect(firstDetail([[1, 1]]).rmst).toBeNull();
        expect(firstDetail([[1, 3]]).rmst).toBe(1);
        expect(firstDetail([]).rmst).toBeNull();
    });
    it('resets at breaks, uses pooled denominators, and does not fill missing depth', () => {
        const a = { n: 10, yes: 2, form: '2차', site: 1 };
        const s = [a, { ...a, n: 20, yes: 10 }, { ...a, yes: 6 }];
        expect(calc(s, 'yes')[2].avg).toBe(45);
        expect(calc(s, 'yes')[1].smooth).toBe(32);
        expect(calc(s, 'depth')[2].avg).toBeNull();
        for (const br of [{ site: 2 }, { form: '혼합' }, { n: 0 }, { block: true }])
            expect(recent([a, { ...a, ...br }, a], 2)).toHaveLength(1);
        // Cross-form trend helper walks across 1차/2차/3차 on the same site while still breaking on site/empty/block
        const seq = [
            { n: 10, yes: 5, form: '1차', site: 1 },
            { n: 20, yes: 12, form: '2차', site: 1 },
            { n: 15, yes: 13, form: '3차', site: 1 },
        ];
        expect(recent(seq, 2)).toHaveLength(1);
        expect(recentAllForms(seq, 2)).toHaveLength(3);
        for (const br of [{ site: 2 }, { form: '혼합' }, { n: 0 }, { block: true }])
            expect(recentAllForms([a, { ...a, ...br }, { ...a, form: '3차' }], 2)).toHaveLength(1);
    });
});
