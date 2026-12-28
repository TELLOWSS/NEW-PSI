// One entry per stable author in a single site and questionnaire generation.
// Undefined represents a missing score or a duplicate date and ends observation.
export function firstDetail(series: ReadonlyArray<ReadonlyArray<number | undefined>>) {
    let base = 0,
        dropout = 0;
    const risk = [1, 2, 3].map(() => ({ n: 0, d: 0, c: 0 }));
    for (const scores of series) {
        if (scores[0] !== 1 && scores[0] !== 2) continue;
        base++;
        let count = 0;
        for (let k = 1; k <= 3; k++) {
            const score = scores[k];
            if (score !== 1 && score !== 2 && score !== 3) break;
            const row = risk[k - 1];
            row.n++;
            count++;
            if (score === 3) {
                row.d++;
                break;
            }
            const next = scores[k + 1];
            if (k === 3 || (next !== 1 && next !== 2 && next !== 3)) row.c++;
        }
        if (!count) dropout++;
    }
    let s = 1,
        area = 0;
    const steps: Array<{ n: number; d: number; c: number; s: number }> = [];
    for (const step of risk) {
        if (step.n === 0) break;
        area += s;
        s *= (step.n - step.d) / step.n;
        steps.push({ ...step, s });
    }
    return { base, dropout, steps, rmst: steps.length === 3 || s === 0 ? area : null };
}
