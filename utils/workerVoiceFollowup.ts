import { escapeSpreadsheetCsvCell } from './spreadsheetCsv';
import type {
    WorkerRecord, WorkerVoiceChange, WorkerVoiceEvent,
    WorkerVoiceIncidentContext, WorkerVoiceOpinion,
} from '../types';
import { appendWorkerRiskFollowupEvent, collectWorkerRiskFollowupCases, getSeoulFollowupDay, type WorkerRiskFollowupCase } from './workerRiskFollowup';
import { voiceQuestionNumber } from './workerVoiceReview';

export const voiceOpinionKey = (opinion: WorkerVoiceOpinion) => JSON.stringify([opinion.recordId, opinion.questionNumber]);
export const sameVoiceOpinion = (a: WorkerVoiceOpinion, b: WorkerVoiceOpinion) => a.recordId === b.recordId && a.questionNumber === b.questionNumber;

export const getVoiceCase = (record: WorkerRecord, item: WorkerRiskFollowupCase) => {
    const original = { recordId: record.id, questionNumber: item.opened.questionNumber };
    const opinions = new Map([[voiceOpinionKey(original), original]]);
    const replies = new Map<string, Extract<WorkerVoiceEvent, { kind: 'reply' }>>();
    let context: WorkerVoiceIncidentContext | undefined;
    const history = (record.workerVoiceEvents || []).filter(event => event?.caseId === item.caseId);
    const completionId = item.latest.status === 'completed' ? item.latest.id : undefined;
    const latestReopen = item.events.filter(event => event.status === 'reopened').at(-1);
    for (const event of history) {
        if (event.kind === 'context') { context = event.context; continue; }
        if (!event.opinion) continue;
        const key = voiceOpinionKey(event.opinion);
        if (event.kind === 'link') opinions.set(key, event.opinion);
        if (event.kind === 'unlink' && !sameVoiceOpinion(event.opinion, original)) {
            opinions.delete(key);
            replies.delete(key);
        }
        // A new completion starts a new result-delivery cycle.
        if (event.kind === 'reply' && event.completionId === completionId &&
            (!latestReopen || Date.parse(event.timestamp) >= Date.parse(latestReopen.timestamp)) && opinions.has(key)) replies.set(key, event);
    }
    return { original, opinions: [...opinions.values()], replies, context, history };
};

export const applyWorkerVoiceChange = (
    record: WorkerRecord, caseId: string, change: WorkerVoiceChange,
    actorName: string, id: string, timestamp: string, availableRecords: readonly WorkerRecord[],
): WorkerRecord => {
    const item = collectWorkerRiskFollowupCases(record.riskFollowupEvents).find(c => c.caseId === caseId);
    const actor = actorName.trim();
    if (!item) throw Error('먼저 문항에 연결된 현장 조치 건을 선택해 주세요.');
    if (!actor || actor.length > 80) throw Error('기록자를 입력해 주세요.');
    const state = getVoiceCase(record, item);
    const previous = record.workerVoiceEvents || [];
    if (!id || previous.some(e => e.id === id)) throw Error('이미 저장한 변경입니다. 최신 이력을 확인해 주세요.');
    if (!Number.isFinite(Date.parse(timestamp)) || [item.latest, ...state.history].some(e => Date.parse(e.timestamp) > Date.parse(timestamp))) throw Error('최근 이력 이후 시각으로 저장해 주세요.');
    if (previous.length >= 1000) throw Error('이 기록의 회신 이력이 가득 찼습니다. 백업 후 새 기록을 열어 주세요.');
    let normalized = change;
    let riskFollowupEvents = record.riskFollowupEvents;
    if (change.kind === 'context') {
        const context = { site: change.context.site.trim(), location: change.context.location.trim(), trade: change.context.trade.trim(), hazard: change.context.hazard.trim() };
        if (Object.values(context).some(value => !value || value.length > 80)) throw Error('현장·구역·공종·위험유형을 각 80자 이내로 입력해 주세요.');
        normalized = { kind: 'context', context };
    } else {
        const linked = state.opinions.some(opinion => sameVoiceOpinion(opinion, change.opinion));
        if (change.kind === 'link') {
            const target = availableRecords.find(r => r.id === change.opinion.recordId);
            if (!state.context) throw Error('먼저 현장·구역·공종·위험유형을 확인해 주세요.');
            if (!target?.handwrittenAnswers?.some(a => voiceQuestionNumber(a.questionNumber) === change.opinion.questionNumber && a.answerText?.trim())) throw Error('현재 불러온 기록에서 원문이 있는 문항을 선택해 주세요.');
            if (linked) throw Error('이미 이 사건에 연결된 문항입니다.');
        }
        if (change.kind === 'unlink' && (!linked || sameVoiceOpinion(change.opinion, state.original))) throw Error('추가로 연결한 의견만 분리할 수 있습니다.');
        if (change.kind === 'reply') {
            if (!linked) throw Error('이 사건에 연결된 의견을 선택해 주세요.');
            const prior = state.replies.get(voiceOpinionKey(change.opinion));
            const language = change.language.trim();
            const message = change.message.trim();
            const response = change.response?.trim();
            if (change.state !== 'unreachable' && (!language || language.length > 80 || !message || message.length > 1800)) throw Error('근로자가 고른 언어와 그 언어로 작성한 회사 답변을 입력해 주세요.');
            if (change.state === 'unreachable' && !response) throw Error('회신 경로가 없는 사유를 남겨 주세요.');
            if (change.state === 'confirmed' || change.state === 'disputed') {
                if (prior?.state !== 'delivered' || prior.message !== message || prior.language !== language) throw Error('먼저 실제 전달한 답변을 저장하고 같은 답변에 대한 근로자 반응을 기록해 주세요.');
            }
            if (change.state === 'disputed' && !response) throw Error('근로자가 다르게 이해했다고 말한 지점이나 위치를 적어 주세요.');
            if (change.state === 'disputed' && item.latest.status === 'completed') {
                riskFollowupEvents = appendWorkerRiskFollowupEvent(riskFollowupEvents, {
                    id: id + '-reopen', caseId, questionNumber: item.opened.questionNumber, status: 'reopened',
                    timestamp, actor, owner: item.latest.owner, actionDetail: '근로자 재확인 요청 · ' + response,
                });
            }
            normalized = { ...change, language, message, response, completionId: item.latest.status === 'completed' ? item.latest.id : undefined };
        }
    }
    return { ...record, riskFollowupEvents, workerVoiceEvents: [...previous, { ...normalized, id, caseId, timestamp, actor }] };
};

/** Reject stale whole-record writes that would erase or modify already appended site history. */
export function isWorkerVoiceHistoryPreserved(previous: WorkerRecord | undefined, next: WorkerRecord): boolean {
    return (['riskFollowupEvents', 'workerVoiceEvents'] as const).every(field => {
        const before = previous?.[field] || [], after = next[field] || [];
        return before.length <= after.length && before.every((event, i) => JSON.stringify(event) === JSON.stringify(after[i]));
    });
}

const cutoff = (end: string, days: number) => {
    const date = new Date(end + 'T00:00:00Z');
    date.setUTCDate(date.getUTCDate() - days + 1);
    return date.toISOString().slice(0, 10);
};

export function summarizeWorkerVoice(records: readonly WorkerRecord[], today = getSeoulFollowupDay()) {
    const monthStart = cutoff(today, 28), weekStart = cutoff(today, 7);
    const groups = new Map<string, { context: WorkerVoiceIncidentContext; incidents: number; opinions: Set<string> }>();
    const result = { incidents: 0, unresolved: 0, completed: 0, reachable: 0, delivered: 0, waiting: 0, unreachable: 0, reopenedThisWeek: 0,
        thisWeek: 0, oldestWaitingDays: 0, unclassified: 0, conflictingRecords: 0 };
    const uniqueRecords = new Map<string, WorkerRecord>();
    const conflicts = new Set<string>();
    for (const record of records) {
        const past = uniqueRecords.get(record.id);
        if (!past) uniqueRecords.set(record.id, record);
        else if (isWorkerVoiceHistoryPreserved(past, record)) uniqueRecords.set(record.id, record);
        else if (!isWorkerVoiceHistoryPreserved(record, past)) conflicts.add(record.id);
    }
    for (const record of uniqueRecords.values()) {
        if (conflicts.has(record.id)) { result.conflictingRecords++; continue; }
        for (const item of collectWorkerRiskFollowupCases(record.riskFollowupEvents)) {
            const validEvents = item.events.filter(e => Number.isFinite(Date.parse(e.timestamp)) && getSeoulFollowupDay(new Date(e.timestamp)) <= today);
            if (!validEvents.length) continue;
            const asOf = { ...item, events: validEvents, opened:validEvents[0], latest:validEvents[validEvents.length - 1] };
            const view = getVoiceCase({...record, workerVoiceEvents:record.workerVoiceEvents?.filter(e => Number.isFinite(Date.parse(e.timestamp)) && getSeoulFollowupDay(new Date(e.timestamp)) <= today)}, asOf);
            const opened = getSeoulFollowupDay(new Date(asOf.opened.timestamp));
            result.incidents++;
            if (opened >= weekStart) result.thisWeek++;
            if (asOf.events.some(e => e.status === 'reopened' && getSeoulFollowupDay(new Date(e.timestamp)) >= weekStart)) result.reopenedThisWeek++;
            if (asOf.latest.status === 'completed') {
                result.completed++;
                const replies = view.opinions.map(opinion => view.replies.get(voiceOpinionKey(opinion))?.state);
                if (replies.every(s => s === 'unreachable')) result.unreachable++;
                else {
                    result.reachable++;
                    if (replies.every(s => s === 'delivered' || s === 'confirmed' || s === 'unreachable')) result.delivered++;
                    else {
                        result.waiting++;
                        const completed = getSeoulFollowupDay(new Date(asOf.latest.timestamp));
                        result.oldestWaitingDays = Math.max(result.oldestWaitingDays, Math.round((Date.parse(today) - Date.parse(completed)) / 86400000));
                    }
                }
            } else result.unresolved++;
            if (!view.context) { result.unclassified++; continue; }
            if (opened < monthStart) continue;
            const key = JSON.stringify([view.context.site, view.context.location, view.context.trade, view.context.hazard]);
            const group = groups.get(key) || { context: view.context, incidents: 0, opinions: new Set<string>() };
            group.incidents++;
            view.opinions.forEach(o => group.opinions.add(voiceOpinionKey(o)));
            groups.set(key, group);
        }
    }
    return { ...result, monthStart, weekStart, today, groups: [...groups.values()].map(g => ({ ...g.context, incidents:g.incidents, opinions:g.opinions.size })).sort((a,b) => b.incidents-a.incidents || b.opinions-a.opinions || a.site.localeCompare(b.site)) };
}

/** Only the meeting's aggregate counts and manager-entered site classifications leave this view. */
export function buildWorkerVoiceMeetingCsv(summary: ReturnType<typeof summarizeWorkerVoice>): string {
    const rows: (string | number)[][] = [
        ['집계 기준일', '집계 범위', '지표', '건수'],
        [summary.today, '현재 불러온 기록', '현장 확인 중', summary.unresolved],
        [summary.today, '현재 불러온 기록', '현장 확인 완료', summary.completed],
        [summary.today, '현재 불러온 기록', '회신 가능한 완료 사건', summary.reachable],
        [summary.today, '현재 불러온 기록', '완료 후 회신', summary.delivered],
        [summary.today, '현재 불러온 기록', '회신 대기', summary.waiting],
        [summary.today, '현재 불러온 기록', '회신 경로 없음', summary.unreachable],
        [summary.today, '최근 7일', '다시 열린 사건', summary.reopenedThisWeek],
        [],
        ['집계 시작', '집계 종료', '현장', '구역', '공종', '위험유형', '사건 수', '의견 수'],
        ...summary.groups.map(group => [summary.monthStart, summary.today, group.site, group.location, group.trade, group.hazard, group.incidents, group.opinions]),
    ];
    return '\uFEFF' + rows.map(row => row.map(escapeSpreadsheetCsvCell).join(',')).join('\r\n');
}
