import type { WorkerRecord } from '../types';
import type { Evidence } from './psiEvidence';
import { PSI_RA_02_Q2_OPTIONS } from './psiRa02V22';
import { getWorkerUuidValues, JOB_FIELD_MAP, normalizeJobField } from './workerIdentity';
import { collectWorkerRiskFollowupCases } from './workerRiskFollowup';

const allowed = new Map(
    PSI_RA_02_Q2_OPTIONS.filter((o) => !o.exclusive).map((o) => [o.labelKo, o.labelKo.split('·')[0].split('(')[0]]),
);
const trades = new Set(Object.values(JOB_FIELD_MAP));
function classify(row: Evidence) {
    const checks =
        !row.q2Stale &&
        (row.form === 'PSI-RA-01' || row.third) &&
        row.provenance === '직접 선택' &&
        !row.q2Conflict &&
        row.hazards.every((h) => allowed.has(h))
            ? row.hazards.filter((h) => allowed.has(h))
            : [];
    const terms = row.legacy && !row.q2Stale ? row.q2Terms : [];
    const labels = Array.from(new Set([...checks, ...terms])).map((h) => allowed.get(h)!);
    const trade = normalizeJobField(row.trade);
    return {
        row,
        check: !!checks.length,
        word: !!terms.length,
        labels,
        trade: trades.has(trade) ? trade : '기타·미분류',
    };
}
type Item = ReturnType<typeof classify>;
const count = <T>(rows: T[], pred: (item: T) => boolean) => rows.filter(pred).length;
function group<T>(items: T[], key: (item: T) => string) {
    const map = new Map<string, T[]>();
    for (const item of items) {
        const id = key(item);
        if (!map.has(id)) map.set(id, []);
        map.get(id)!.push(item);
    }
    return [...map].sort(([a], [b]) => a.localeCompare(b));
}
function totals(rows: Item[]) {
    const check = count(rows, (r) => r.check),
        word = count(rows, (r) => r.word),
        both = count(rows, (r) => r.check && r.word);
    const yes = check + word - both;
    return { check, word, both, yes, total: rows.length, missing: rows.length - yes };
}

// Compare only unambiguous endpoints in the same site and form, never names.
function changes(accepted: Evidence[], items: Item[], index: Map<string, WorkerRecord>) {
    const result = [0, 0, 0];
    const usable = new Set(items.map((i) => i.row));
    const groups = group(
        accepted.filter((row) => row.day !== '미확인'),
        (row) => {
            const r = index.get(row.id);
            if (!r || row.site === '미지정' || (r.psiBigDataMeta?.siteId && r.psiBigDataMeta.siteId !== row.site))
                return '';
            const ids = getWorkerUuidValues(r);
            return ids.length === 1 ? JSON.stringify([row.site, ids[0], row.form]) : '';
        },
    );
    for (const [id, items] of groups) {
        if (!id) continue;
        const days = group(items, (row) => row.day);
        const first = days[0][1],
            last = days[days.length - 1][1];
        if (days.length < 2 || first.length !== 1 || last.length !== 1) continue;
        if (
            ![first[0], last[0]].every(
                (row) =>
                    usable.has(row) && row.sp !== undefined && !index.get(row.id)?.pendingStructuredQuestions?.length,
            )
        )
            continue;
        result[1 + Number(first[0].sp) - Number(last[0].sp)]++;
    }
    return result;
}

type Observation = { days: number; done: boolean };
export function survival(observations: Observation[]) {
    let remaining = observations.length,
        probability = 1;
    const steps = group(observations, (r) => String(r.days)).sort(([a], [b]) => Number(a) - Number(b));
    return steps.map(([d, list]) => {
        const done = count(list, (r) => r.done),
            atRisk = remaining;
        probability *= 1 - done / remaining;
        remaining -= list.length;
        return { days: Number(d), atRisk, done, censored: list.length - done, probability };
    });
}

// Time to first evidence-backed completion. A reopened case stays open in the current-status panel.
export function followup(
    records: WorkerRecord[],
    now: number,
    visit?: (
        record: WorkerRecord,
        item: ReturnType<typeof collectWorkerRiskFollowupCases>[number],
        rechecked: boolean,
    ) => void,
) {
    let total = 0,
        completed = 0,
        rechecked = 0,
        excluded = 0;
    const observations: Observation[] = [];
    for (const r of records) {
        if (!Array.isArray(r.riskFollowupEvents)) continue;
        for (const c of collectWorkerRiskFollowupCases(r.riskFollowupEvents)) {
            const start = Date.parse(c.opened.timestamp);
            const times = c.events.map((e) => Date.parse(e.timestamp));
            const valid = (e: typeof c.latest) =>
                e.status === 'completed' &&
                !!e.id &&
                String(e.verifiedBy ?? '').trim().length >= 2 &&
                (String(e.evidenceNote ?? '').trim().length >= 6 ||
                    !!String(e.evidenceReference ?? '').trim() ||
                    !!e.evidencePhoto);
            if (
                !['open', 'scheduled', 'interim_control'].includes(c.opened.status) ||
                times.some((v, i) => !Number.isFinite(v) || v > now || (i > 0 && v < times[i - 1])) ||
                c.events.some((e) => e.status === 'completed' && !valid(e))
            ) {
                excluded++;
                continue;
            }
            total++;
            const first = c.events.find(valid);
            observations.push({
                days: Math.floor(((first ? Date.parse(first.timestamp) : now) - start) / 86400000),
                done: !!first,
            });
            if (!valid(c.latest)) {
                visit?.(r, c, false);
                continue;
            }
            completed++;
            const end = Date.parse(c.latest.timestamp);
            const check = (Array.isArray(r.practiceVerificationEvents) ? r.practiceVerificationEvents : [])
                .filter(
                    (e) =>
                        e &&
                        e.relatedFollowupCaseId === c.caseId &&
                        ['recheck', 'field_check'].includes(e.stage) &&
                        Date.parse(e.timestamp) > end &&
                        Date.parse(e.timestamp) <= now,
                )
                .sort((a, b) => Date.parse(b.timestamp) - Date.parse(a.timestamp))[0];
            const verified =
                check?.stage === 'recheck' && check.result === 'observed_safe' && !!check.evidenceNote?.trim();
            if (verified) rechecked++;
            visit?.(r, c, verified);
        }
    }
    const curve = survival(observations);
    return {
        total,
        completed,
        rechecked,
        excluded,
        curve,
        medianDays: curve.find((step) => step.probability <= 0.5)?.days,
        events: count(observations, (o) => o.done),
    };
}
export function storyScope(rows: Evidence[]) {
    const accepted = rows.filter((r) => !r.failed && !r.rejected && !r.absent);
    const items = accepted.filter((r) => r.blank === false && !r.suspect && (r.legacy || r.third)).map(classify);
    return { accepted, items };
}
export function storyStats(rows: Evidence[], records: WorkerRecord[] = [], now = Date.now()) {
    const index = new Map(records.map((r) => [r.id, r]));
    const { accepted, items } = storyScope(rows);
    const trend = group(
        items.filter((i) => i.row.day !== '미확인'),
        (i) => i.row.day,
    ).map(([date, group]) => ({ date, ...totals(group) }));
    const hazards = [...allowed.values()]
        .map((label) => {
            const list = items.filter((i) => i.labels.includes(label));
            return {
                label,
                n: list.length,
                months: new Set(list.map((i) => i.row.month).filter((m) => m !== '미확인')).size,
            };
        })
        .filter((h) => h.n)
        .sort((a, b) => b.n - a.n);
    const matrix = group(items, (i) => i.trade)
        .map(([trade, list]) => ({
            trade,
            total: list.length,
            values: hazards.map((h) => count(list, (i) => i.labels.includes(h.label))),
        }))
        .sort((a, b) => b.total - a.total);
    const flow = hazards.map((h) => {
        const related = items.filter((i) => i.labels.includes(h.label));
        const withAction = count(related, (i) => (i.row.third ? i.row.personalHint : i.row.action === true));
        return { ...h, withAction };
    });
    const actionCount = count(
        items,
        (i) => i.labels.length > 0 && (i.row.third ? i.row.personalHint : i.row.action === true),
    );
    const people = changes(accepted, items, index);
    const cases = followup(
        accepted.flatMap((r) => index.get(r.id) ?? []),
        now,
    );
    return {
        ...totals(items),
        trend,
        hazards,
        matrix,
        flow,
        actionCount,
        people,
        cases,
        undated: count(items, (i) => i.row.day === '미확인'),
        blank: count(accepted, (r) => r.blank === true),
        other: accepted.length - items.length - count(accepted, (r) => r.blank === true),
        forms: ['FORM-1', 'PSI-RA-01', 'PSI-RA-02'].map((f) => totals(items.filter((i) => i.row.form === f))),
    };
}
export type StoryStats = ReturnType<typeof storyStats>;
