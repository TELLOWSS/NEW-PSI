import React, { useMemo, useState } from 'react';
import type { WorkerRecord } from '../../types';
import { buildWorkerVoiceMeetingCsv, summarizeWorkerVoice } from '../../utils/workerVoiceFollowup';
import { getSeoulFollowupDay } from '../../utils/workerRiskFollowup';
import { summarizePsiRa02Rounds } from '../../utils/psiRa02V22';
import { publishV22FeedbackToEducation } from '../../utils/v22EducationFeedbackBridge';

export function WorkerVoiceWeeklyPanel({
    records,
    onNavigateToEducation,
}: {
    records: readonly WorkerRecord[];
    onNavigateToEducation?: () => void;
}) {
    const today = getSeoulFollowupDay();
    const summary = useMemo(() => summarizeWorkerVoice(records, today), [records, today]);
    const ra02Rounds = useMemo(() => summarizePsiRa02Rounds(records), [records]);
    const [bridgeNotice, setBridgeNotice] = useState('');
    const download = () => {
        const url = URL.createObjectURL(new Blob([buildWorkerVoiceMeetingCsv(summary)], { type: 'text/csv;charset=utf-8' }));
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = `PSI-현장회의-집계-${today}.csv`;
        anchor.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    };
    const sendFeedbackToA4 = () => {
        const payload = publishV22FeedbackToEducation(records);
        setBridgeNotice(
            `성명·서명을 제외한 익명 조치 요약 ${payload.items.length}건을 다음 회차 A4 교육자료에 전달했습니다.`,
        );
        onNavigateToEducation?.();
    };
    return <details className="rounded-2xl border border-slate-200 bg-white p-4 text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100" data-worker-voice-weekly>
        <summary className="min-h-10 cursor-pointer font-bold">주간 회의 · 반복 위험과 회사 답변 {summary.waiting > 0 && <span className="ml-2 text-sm text-amber-800 dark:text-amber-300">회신 대기 {summary.waiting}건</span>}</summary>
        <p className="my-2 text-sm text-slate-600 dark:text-slate-300">이 기기에 불러온 기록 기준 · {summary.today} (주간 교육이 없는 현장의 접수 0건은 참여 저하로 해석하지 않습니다)</p>
        <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
            {Object.entries({ '현장 확인 중': summary.unresolved + '건', '현장 확인 완료': summary.completed + '건', '완료 후 회신': summary.delivered + ' / ' + summary.reachable + '건', '이번 주 다시 열린 사건': summary.reopenedThisWeek + '건' }).map(([label, value]) =>
                <div className="rounded-xl bg-slate-50 p-3 dark:bg-slate-800 dark:text-slate-100" key={label}><dt>{label}</dt><dd className="mt-1 font-bold">{value}</dd></div>)}
        </dl>
        <div className="mt-3 rounded-xl border border-teal-200 bg-teal-50/70 p-3 text-xs text-teal-950 dark:border-teal-700/60 dark:bg-teal-950/60 dark:text-teal-50" data-psi-ra02-round-metrics="true">
            <p className="font-black">회차별 4대 분리 지표 (V2.2 PSI-RA-02 · 1안·2안 병행)</p>
            <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                <div className="rounded-lg bg-white px-2.5 py-2 dark:bg-slate-900/90 dark:text-slate-100"><span className="text-slate-600 dark:text-slate-300">의견 수</span><strong className="mt-0.5 block text-sm">{ra02Rounds.opinionCount}건</strong></div>
                <div className="rounded-lg bg-white px-2.5 py-2 dark:bg-slate-900/90 dark:text-slate-100"><span className="text-slate-600 dark:text-slate-300">확인 사건 수(예상 제외)</span><strong className="mt-0.5 block text-sm">{ra02Rounds.confirmedIncidentCount}건</strong></div>
                <div className="rounded-lg bg-white px-2.5 py-2 dark:bg-slate-900/90 dark:text-slate-100"><span className="text-slate-600 dark:text-slate-300">현장 조치 수</span><strong className="mt-0.5 block text-sm">{ra02Rounds.actionCount}건</strong></div>
                <div className="rounded-lg bg-white px-2.5 py-2 dark:bg-slate-900/90 dark:text-slate-100"><span className="text-slate-600 dark:text-slate-300">모국어 전달 수</span><strong className="mt-0.5 block text-sm">{ra02Rounds.nativeReplyCount}건</strong></div>
            </div>
        </div>
        <p className="mt-3 text-sm">최근 7일 접수 {summary.thisWeek}건 · 회신 대기 {summary.waiting}건{summary.waiting > 0 && ' (최장 ' + summary.oldestWaitingDays + '일)'} · 모든 의견에 회신 경로가 없는 완료 사건 {summary.unreachable}건</p>
        <h4 className="mt-4 font-bold">최근 4주에 접수된 현장 위험</h4>
        <p className="my-1 text-xs text-slate-600 dark:text-slate-300">{summary.monthStart} ~ {today} · 관리자가 확인한 현장·구역·공종·위험유형별 집계입니다.</p>
        {summary.groups.length ? <ul className="mt-2 divide-y dark:divide-slate-700">
            {summary.groups.map(g => <li key={JSON.stringify([g.site, g.location, g.trade, g.hazard])} className="flex flex-wrap justify-between gap-2 py-2 text-sm">
                <span>{g.site} · {g.location} · {g.trade} · {g.hazard}</span><b>사건 {g.incidents}건 · 의견 {g.opinions}건</b>
            </li>)}
        </ul> : <p className="mt-2 text-sm text-slate-500 dark:text-slate-300">이 기간에 분류를 확인한 사건이 없습니다.</p>}
        {summary.unclassified > 0 && <p className="mt-2 text-xs">전체 사건 중 분류 대기 {summary.unclassified}건</p>}
        {summary.conflictingRecords > 0 && <p className="mt-2 text-xs">중복 ID의 이력이 서로 달라 집계를 보류한 기록 {summary.conflictingRecords}건</p>}
        <div className="mt-3 flex flex-wrap items-center gap-2">
            <button type="button" onClick={download} className="rounded-lg border px-3 py-2 text-sm font-bold dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100">주간 회의 집계 내려받기 (CSV)</button>
            <button
                type="button"
                onClick={sendFeedbackToA4}
                data-v22-education-bridge="send"
                className="rounded-lg border border-teal-300 bg-teal-50 px-3 py-2 text-sm font-bold text-teal-900 hover:bg-teal-100 dark:border-teal-600 dark:bg-teal-900/60 dark:text-teal-100 dark:hover:bg-teal-900"
            >
                다음 회차 A4 교육자료에 회신 반영 →
            </button>
        </div>
        {bridgeNotice && <p className="mt-2 text-xs font-semibold text-teal-800 dark:text-teal-300">{bridgeNotice}</p>}
    </details>;
}

