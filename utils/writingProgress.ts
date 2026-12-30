import { firstDetail } from './psiFirstDetail';
import type { WorkerRecord } from '../types';
import type { Evidence } from './psiEvidence';
import type { storyScope } from './statisticsStory';
import { getWorkerUuidValues } from './workerIdentity';
import { buildWorkerSuggestionAnalytics } from './workerSuggestionIntake';

export type OpinionIntakeDay = {
    submitted: number;
    proposals: number;
    immediate: number;
    personal: number;
    none: number;
    aiPrecomputed: number;
    categories: Record<string, number>;
};

type Scope = ReturnType<typeof storyScope>;
type Signal = Scope['items'][number];
const measures = ['구체성 단계', '위험 종류 수', '위험·행동 기재'];
function empty() {
    return {
        follow: undefined as ReturnType<typeof firstDetail> | undefined,
        pairs: 0,
        introduced: 0,
        readable: 0,
        third: 0,
        entered: 0,
        confirmed: 0,
        pending: 0,
        unresolved: 0,
        opinionIntake: {
            submitted: 0,
            proposals: 0,
            immediate: 0,
            personal: 0,
            none: 0,
            aiPrecomputed: 0,
            categories: {} as Record<string, number>,
        } as OpinionIntakeDay,
        measures: measures.map((label) => ({ label, up: 0, same: 0, down: 0, valid: 0, positive: 0 })),
    };
}
export type WritingDay = ReturnType<typeof empty>;

export function suggestion(row: Evidence) {
    if (!row.third || row.blank !== false || row.suspect || row.q4NeedsReview) return;
    if (row.request === true) return 'confirmed';
    if (row.requestHint && row.request === undefined) return 'pending';
}

function signals(item: Signal, r?: WorkerRecord) {
    const { row } = item;
    const score = r?.psiBigDataMeta?.specificityLevel;
    const depth =
        typeof score === 'number' && [1, 2, 3].includes(score) && !r?.pendingStructuredQuestions?.length
            ? score
            : undefined;
    const risks = new Set(item.labels.filter(Boolean));
    const count = risks.size || undefined;
    const action = row.third
        ? row.hasActionField && !row.q4NeedsReview
            ? row.personalHint
            : undefined
        : row.language === '미확인' || r?.pendingStructuredQuestions?.some((n) => n === 4 || n === 5)
          ? undefined
          : row.action;
    return { risks, values: [depth, count, count && action !== undefined ? Number(action) : undefined] };
}

// Retain only aggregates. First and repeat dates must be unique for each site, stable ID and form.
export function writingByDay(scope: Scope, scoped: WorkerRecord[]) {
    const result = new Map<string, WritingDay>();
    const records = new Map(scoped.map((r) => [r.id, r]));
    const entries = new Map(scope.items.map((i) => [i.row, i]));
    type Point = ReturnType<typeof signals>;
    const groups = new Map<string, Map<string, Point | null>>();
    const dayRecords = new Map<string, WorkerRecord[]>();
    for (const row of scope.accepted) {
        if (row.day === '미확인') continue;
        if (!result.has(row.day)) result.set(row.day, empty());
        const day = result.get(row.day)!;
        const r = records.get(row.id);
        if (r) {
            if (!dayRecords.has(row.day)) dayRecords.set(row.day, []);
            dayRecords.get(row.day)!.push(r);
        }
        const item = entries.get(row);
        const point = item ? signals(item, r) : null;
        if (point) {
            point.values.forEach((n, i) => {
                if (n === undefined) return;
                const m = day.measures[i];
                m.valid++;
                if (n >= [3, 2, 1][i]) m.positive++;
            });
            if (row.third) {
                day.third++;
                if (row.q4NeedsReview || !row.hasRequestField) day.unresolved++;
                else {
                    day.readable++;
                    if (row.requestHint) day.entered++;
                }
                const state = suggestion(row);
                if (state) day[state]++;
            }
        }
        if (!r || row.site === '미지정') continue;
        const ids = getWorkerUuidValues(r);
        if (ids.length !== 1) continue;
        const key = JSON.stringify([row.site, ids[0], row.form]);
        if (!groups.has(key)) groups.set(key, new Map());
        const dates = groups.get(key)!;
        dates.set(row.day, dates.has(row.day) ? null : point);
    }
    for (const dates of groups.values()) {
        const sorted = [...dates.keys()].sort();
        const first = dates.get(sorted[0]);
        if (!first) continue;
        for (const date of sorted.slice(1)) {
            const next = dates.get(date);
            if (!next) continue;
            const day = result.get(date)!;
            day.pairs++;
            next.values.forEach((value, i) => {
                const before = first.values[i];
                if (value === undefined || before === undefined) return;
                day.measures[i][value > before ? 'up' : value < before ? 'down' : 'same']++;
            });
            if (first.risks.size && [...next.risks].some((label) => !first.risks.has(label))) day.introduced++;
        }
    }
    for (const [dayKey, list] of dayRecords) {
        const stats = buildWorkerSuggestionAnalytics(list);
        const categories: Record<string, number> = {};
        for (const cat of stats.byCategory) {
            if (cat.total > 0) categories[cat.label] = cat.total;
        }
        result.get(dayKey)!.opinionIntake = {
            submitted: stats.submittedTotal,
            proposals: stats.opinionTotal,
            immediate: stats.immediateTotal,
            personal: stats.personalOnlyTotal,
            none: stats.excludedNoneTotal,
            aiPrecomputed: stats.aiPrecomputedCount,
            categories,
        };
    }
    const dated = scope.accepted.filter((r) => r.day !== '미확인');
    const single =
        dated.length &&
        dated[0].site !== '미지정' &&
        dated.every((r) => r.site === dated[0].site && r.form === dated[0].form) &&
        ['FORM-1', 'PSI-RA-01', 'PSI-RA-02'].includes(dated[0].form);
    const last = [...result.keys()].sort().at(-1);
    if (single && last) {
        result.get(last)!.follow = firstDetail(
            [...groups.values()].map((dates) => [...dates.keys()].sort().map((date) => dates.get(date)?.values[0])),
        );
    }
    return result;
}
