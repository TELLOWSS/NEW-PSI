import type { WorkerRecord } from '../types';
import type { Evidence } from './psiEvidence';
import { isNonSubmittedRecord } from './nonSubmissionGuidance';
import { getWorkerUuidValues } from './workerIdentity';
import { matchesSite, uniqueRecords, type Round } from './statisticsReview';
import type { WritingDay } from './writingProgress';

export type Link = { site: string; from: string; to: string; reason: string };
export type Plan = {
    unit: 'month' | 'day';
    months: string[];
    session?:string;
    site: string;
    trade: string;
    language: string;
    form: string;
    links: Link[];
};
export const initialPlan: Plan = { unit: 'month', months: [], site: '', trade: '', language: '', form: '', links: [] };
export const distinct = (values: string[]) => [...new Set(values)].sort();
const key = (site: string, day: string) => JSON.stringify([site, day]);

// Never overwrite a record, a paper key or a follow-up timestamp. The period key
// exists only on the projection passed to the analytical models.
export function calendar(ready: Evidence[], plan: Plan) {
    const counts = new Set<string>();
    for (const r of ready)
        if (r.day !== '미확인') {
            const id = key(r.site, r.day);
            counts.add(id);
        }
    const targets = new Map<string, string>();
    for (const { site, from, to } of plan.links) {
        const id = key(site, from),
            target = key(site, to);
        if (
            to >= from ||
            !counts.has(id) ||
            !counts.has(target) ||
            targets.has(id) ||
            targets.has(target) ||
            plan.links.some((x) => x.site === site && x.to === from)
        )
            continue;
        targets.set(id, to);
    }
    const anchor = (site: string, day: string) => targets.get(key(site, day)) ?? day;
    const period = (site: string, day: string) => anchor(site, day).slice(0, plan.unit === 'month' ? 7 : 10);
    const months = distinct(ready.filter((r) => r.day !== '미확인').map((r) => anchor(r.site, r.day).slice(0, 7)));
    const selected = new Set(plan.months);
    const inPeriod = (site: string, day: string) => !selected.size || selected.has(anchor(site, day).slice(0, 7));
    return { months, anchor, period, inPeriod };
}

// Match the same rows in month comparisons, the review workspace and exports.
export const sessionKey=(row:Evidence)=>row.sessionId?key(row.site,row.sessionId):'';
export function matchesAssessment(row:Evidence,plan:Plan,cal:ReturnType<typeof calendar>){
    return (!plan.session||sessionKey(row)===plan.session)
        && (!plan.site||plan.site===row.site) && (!plan.form||plan.form===row.form)
        && (!plan.trade||plan.trade===row.trade) && (!plan.language||plan.language===row.language)
        && cal.inPeriod(row.site,row.day);
}

export function assessmentScope(
    ready: Evidence[],
    input: Evidence[],
    records: WorkerRecord[],
    plan: Plan,
    absent?: number,
) {
    const cal = calendar(ready, plan);
    const original = new Map<string, Evidence>();
    const dayCounts = new Map<string, Map<string, number>>();
    const rows: Evidence[] = [];
    const index = uniqueRecords(records);
    const ids = new Set<string>();
    const uncertain = new Set<string>();
    let duplicate = 0,
        unknown = 0;
    for (const row of input) {
        if (!matchesAssessment(row,plan,cal)) continue;
        original.set(row.id, row);
        const day = cal.period(row.site, row.day);
        rows.push({ ...row, day, month: day.slice(0, 7) });
        if (day === '미확인') continue;
        if (!dayCounts.has(day)) dayCounts.set(day, new Map());
        const dates = dayCounts.get(day)!;
        dates.set(row.day, (dates.get(row.day) ?? 0) + 1);
        const record = index.get(row.id);
        const values = record && matchesSite(record, row.site) ? getWorkerUuidValues(record) : [];
        if (values.length !== 1 || row.site === '미지정') {
            uncertain.add(day);
            unknown++;
            continue;
        }
        const id = JSON.stringify([row.site, day, values[0]]);
        if (ids.has(id)) {
            duplicate++;
            uncertain.add(day);
        }
        ids.add(id);
    }
    // Attendance can be reconciled only with an intact roster. When dates are
    // pooled, an absence and a later submission from one worker count once.
    const intact =
        absent !== undefined &&
        ready.length + absent === records.length &&
        records.length === index.size &&
        !plan.session &&
        !plan.form &&
        !plan.trade &&
        !plan.language &&
        ready.every((r) => {
            const record = index.get(r.id);
            return record && matchesSite(record, r.site) && !isNonSubmittedRecord(record);
        });
    const missing = records.filter(isNonSubmittedRecord);
    let valid = intact && missing.length === absent;
    const absences: WorkerRecord[] = [];
    const seen = new Set<string>();
    let reconciled = 0;
    const eligibleAbsences: { r: WorkerRecord; day: string; site: string }[] = [];
    for (const r of missing) {
        const site = String(r.siteId || '').trim() || String(r.psiBigDataMeta?.siteId || '').trim();
        const date = String(r.date || '').trim();
        if (
            !site ||
            site === '미지정' ||
            !matchesSite(r, site) ||
            !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
            !Number.isFinite(Date.parse(date)) ||
            new Date(date).toISOString().slice(0, 10) !== date
        ) {
            valid = false;
            continue;
        }
        if ((plan.site && site !== plan.site) || !cal.inPeriod(site, date)) continue;
        const day = cal.period(site, date);
        const dates = dayCounts.get(day);
        if (!dates) {
            valid = false;
            continue;
        }
        if (!dates.has(date)) dates.set(date, 0);
        eligibleAbsences.push({ r, site, day });
    }
    for (const { r, site, day } of eligibleAbsences) {
        if (dayCounts.get(day)!.size > 1) {
            const values = getWorkerUuidValues(r);
            if (values.length !== 1) uncertain.add(day);
            else {
                const id = JSON.stringify([site, day, values[0]]);
                if (ids.has(id) || seen.has(id)) {
                    reconciled++;
                    continue;
                }
                seen.add(id);
            }
        }

        absences.push({ ...r, date: day });
    }
    const withheld = [...uncertain].some((d) => dayCounts.get(d)!.size > 1);
    const usable =
        valid &&
        !withheld &&
        !rows.some((r) => r.day === '미확인' || r.site === '미지정') &&
        new Set(rows.map((r) => r.site)).size === 1 &&
        eligibleAbsences.every((item) => item.site === rows[0]?.site);
    const roster = usable ? rows.flatMap((r) => index.get(r.id) ?? []).concat(absences) : undefined;
    return {
        rows,
        original,
        dayCounts,
        cal,
        unknown,
        duplicate,
        reconciled: usable ? reconciled : 0,
        withheld: !!(absent && !usable),
        roster,
        absenceCount: usable ? absences.length : undefined,
    };
}

export function indicators(r: Round, w: WritingDay) {
    const parts = [
        ['위험표현', r.yes, r.total],
        ...w.measures.map((m, i) => [['구체성 3단계', '위험 2종 이상', '위험·행동 기재'][i], m.positive, m.valid]),
        ['개선란 기재', w.entered, w.readable],
        ['백지 제출', r.blank.length, r.size],
    ] as [string, number, number][];
    return parts.map(([label, n, d]) => ({ label, n, d, rate: d ? (100 * n) / d : undefined }));
}

// Composition uses submission counts, including blank pages. A group missing
// entirely from an observed round contributes 0 records, not a performance score.
export function composition(rows: Evidence[], by: 'trade' | 'form' | 'language') {
    const counts = new Map<string, Map<string, number>>();
    for (const r of rows) {
        if (r.day === '미확인') continue;
        const label = r[by];
        if (!counts.has(label)) counts.set(label, new Map());
        const group = counts.get(label)!;
        group.set(r.day, (group.get(r.day) ?? 0) + 1);
    }
    return [...counts.entries()].sort(([a], [b]) => a.localeCompare(b, 'ko'));
}
