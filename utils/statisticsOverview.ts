import type { Round } from './statisticsReview';
import type { StoryStats } from './statisticsStory';

export const ratio = (n: number, d: number) => (d > 0 ? n / d : undefined);

function compatible(a: Round, b: Round) {
    return (
        a.sites.length === 1 &&
        b.sites.length === 1 &&
        a.sites[0] !== '미지정' &&
        a.sites[0] === b.sites[0] &&
        a.forms === b.forms &&
        ['1차', '2차', '3차'].includes(a.forms)
    );
}

export function compareWindow(rounds: Round[], day?: string) {
    const selected = rounds.findIndex((r) => r.day === day);
    const end = selected < 0 ? rounds.length - 1 : selected;
    const current = rounds[end],
        prior = rounds[end - 1];
    if (!current) return;
    const comparable = !!prior && compatible(prior, current);
    const metrics = [
        { name: '내용 기준', pair: (r: Round) => [r.yes, r.total] },
        { name: '백지 포함', pair: (r: Round) => [r.yes, r.total + r.blank.length] },
        { name: '백지 비율', pair: (r: Round) => [r.blank.length, r.size] },
    ].map(({ name, pair }) => {
        const point = (r: Round) => {
            const [n, d] = pair(r);
            return { n, d, value: ratio(n, d) };
        };
        const a = prior ? point(prior) : undefined,
            b = point(current);
        const delta =
            comparable && a?.value !== undefined && b.value !== undefined ? (b.value - a.value) * 100 : undefined;
        return { name, a, b, delta };
    });
    // Keep observation order. Never skip a blank, unknown or mixed round to fill a window.
    const history: Round[] = [];
    for (let i = end; i >= 0 && history.length < 10; i--) {
        const r = rounds[i];
        if (!r.total || !compatible(current, r)) break;
        history.unshift(r);
    }
    const series = history
        .map((r, i) => {
            const window = history.slice(Math.max(0, i - 2), i + 1);
            const n = window.reduce((a, v) => a + v.yes, 0),
                d = window.reduce((a, v) => a + v.total, 0);
            return { day: r.day, raw: r.yes / r.total, average: i >= 2 ? n / d : undefined, n, d };
        })
        .slice(-8);
    const [base, inclusive] = metrics.map((m) => m.delta);
    const headline = !prior
        ? '첫 회차의 위험표현율'
        : !comparable
          ? '현장·양식 확인 전 증감 보류'
          : base === undefined || inclusive === undefined
            ? '비교할 기록이 없어 증감 해석 보류'
            : base * inclusive < 0
              ? '백지 포함 여부에 따라 증감이 반대입니다'
              : base === 0 && inclusive === 0
                ? '두 기준 모두 직전과 같습니다'
                : !base || !inclusive
                  ? '한 기준에서만 표현율이 달라졌습니다'
                  : '두 기준 모두 표현율이 ' + (base > 0 ? '올랐습니다' : '내렸습니다');
    return { current, prior, metrics, series, headline, comparable };
}

// S(7 days−): day 6 includes completions before 168 hours, day 7 does not.
// Do not extend a positive survival estimate past the last observation.
export function pendingAtWeek(c: StoryStats['cases']) {
    if (!c.total) return;
    let p = 1;
    for (const step of c.curve) {
        if (step.days >= 7) return p;
        p = step.probability;
    }
    return p === 0 ? 0 : undefined;
}
