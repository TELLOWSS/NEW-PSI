import type { WorkerRecord, WorkerRiskFollowupEvent } from '../types';
import type { Evidence } from './psiEvidence';
import { storyScope, followup } from './statisticsStory';
import { getSeoulFollowupDay } from './workerRiskFollowup';
import { writingByDay, suggestion } from './writingProgress';
import { rosterCoverage } from './psiRosterCoverage';
import { getVoiceCase } from './workerVoiceFollowup';

export const formName = (value: string) =>
    value === 'FORM-1' ? '1차' : value === 'PSI-RA-01' ? '2차' : value === 'PSI-RA-02' ? '3차' : '기타';
export type Task = { row: Evidence; event?: WorkerRiskFollowupEvent; request?: boolean };
export type Round = {
    day: string;
    forms: string;
    sites: string[];
    total: number;
    yes: number;
    checkOnly: number;
    wordOnly: number;
    both: number;
    checked: number;
    size: number;
    nonSubmitted?: number;
    missing: Task[];
    blank: Task[];
};
export const labels = {
    missing: '표현 미확인',
    blank: '백지 제출',
    requests: '요청 확인',
    open: '진행 중',
    overdue: '기한 초과',
    unassigned: '담당 미지정',
    reopened: '재조치 중',
    waiting: '재점검 대기',
    suggestions: '개선 건의 검토',
};
export type Queue = keyof typeof labels;

export function uniqueRecords(records: WorkerRecord[]) {
    const map = new Map<string, WorkerRecord>();
    const seen = new Set<string>();
    for (const r of records) {
        const id = typeof r.id === 'string' ? r.id.trim() : '';
        if (!id) continue;
        if (seen.has(id)) map.delete(id);
        else map.set(id, r);
        seen.add(id);
    }
    return map;
}

export function matchesSite(record: WorkerRecord, site: string, field?: string) {
    const primary = String(record.siteId ?? '').trim(),
        secondary = String(record.psiBigDataMeta?.siteId ?? '').trim();
    return (
        !(primary && secondary && primary !== secondary) &&
        (primary || secondary || '미지정') === site &&
        (field === undefined || (!!field && site !== '미지정' && site === field))
    );
}

// Never add record references, case IDs, or source text to the presentation model.
export function reviewIndex(
    rows: Evidence[],
    checked: Evidence[],
    records: WorkerRecord[],
    now: number,
    absent?: number,
    roster = records,
) {
    const { accepted, items } = storyScope(rows);
    const queues: Record<Queue, Task[]> = {
        missing: [],
        blank: [],
        requests: [],
        open: [],
        overdue: [],
        unassigned: [],
        reopened: [],
        waiting: [],
        suggestions: [],
    };
    const pass = new Set(checked.map((r) => r.id));
    const dayGroups = new Map<string, Evidence[]>();
    const byId = new Map(accepted.map((r) => [r.id, r]));
    const signals = new Map(items.map((i) => [i.row, i]));
    const missingSignal = (row: Evidence) => {
        const item = signals.get(row);
        return !!item && !item.check && !item.word;
    };
    for (const row of accepted) {
        if (!dayGroups.has(row.day)) dayGroups.set(row.day, []);
        dayGroups.get(row.day)!.push(row);
        if (row.blank === true) queues.blank.push({ row });
        else if (missingSignal(row)) queues.missing.push({ row });
        if (suggestion(row)) queues.suggestions.push({ row, request: row.request === true });
        if (row.third && row.request === true && row.blank === false && !row.q4NeedsReview)
            queues.requests.push({ row, request: true });
    }
    const rounds: Round[] = [];
    for (const [day, group] of dayGroups) {
        if (day === '미확인') continue;
        const entries = group.flatMap((row) => signals.get(row) ?? []);
        const total = entries.length;
        const missing = group.filter(missingSignal).map((row) => ({ row }));
        const blank = group.filter((r) => r.blank === true).map((row) => ({ row }));
        rounds.push({
            day,
            total,
            yes: total - missing.length,
            checkOnly: entries.filter((i) => i.check && !i.word).length,
            wordOnly: entries.filter((i) => !i.check && i.word).length,
            both: entries.filter((i) => i.check && i.word).length,
            missing,
            blank,
            forms: [...new Set(group.map((r) => formName(r.form)))].sort().join('·'),
            sites: [...new Set(group.map((r) => r.site))].sort(),
            size: group.length,
            checked: group.filter((r) => pass.has(r.id)).length,
        });
    }
    rounds.sort((a, b) => a.day.localeCompare(b.day));
    const coverage = rosterCoverage(rounds, accepted, roster, absent);
    for (const r of rounds) if (coverage.has(r.day)) r.nonSubmitted = coverage.get(r.day);
    const index = uniqueRecords(records);
    const today = getSeoulFollowupDay(new Date(now));
    const scoped = accepted.flatMap((row) => {
        const record = index.get(row.id);
        return record && record.id === row.id && matchesSite(record, row.site) ? [record] : [];
    });
    const links = new Map<string, Task[]>();
    followup(scoped, now, (record, item, rechecked) => {
        const row = byId.get(record.id)!;
        const event = item.latest;
        const task = { row, event };
        for (const op of getVoiceCase(record, item).opinions) {
            if (op.questionNumber !== 4) continue;
            const target = byId.get(op.recordId);
            if (!target || (target !== row && (row.site === '미지정' || target.site !== row.site))) continue;
            if (!links.has(target.id)) links.set(target.id, []);
            links.get(target.id)!.push(task);
        }
        if (event.status === 'completed') {
            if (!rechecked) queues.waiting.push(task);
            return;
        }
        queues.open.push(task);
        if (!String(event.owner ?? '').trim()) queues.unassigned.push(task);
        if (event.dueDate && /^\d{4}-\d{2}-\d{2}$/.test(event.dueDate) && event.dueDate < today)
            queues.overdue.push(task);
        if (event.status === 'reopened') queues.reopened.push(task);
    });
    return { queues, rounds, links, index, scoped, writing: writingByDay({ accepted, items }, scoped) };
}
