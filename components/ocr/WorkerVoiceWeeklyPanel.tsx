import React, { useMemo } from 'react';
import type { WorkerRecord } from '../../types';
import { buildWorkerVoiceMeetingCsv, summarizeWorkerVoice } from '../../utils/workerVoiceFollowup';
import { getSeoulFollowupDay } from '../../utils/workerRiskFollowup';

export function WorkerVoiceWeeklyPanel({ records }: { records: readonly WorkerRecord[] }) {
    const today = getSeoulFollowupDay();
    const summary = useMemo(() => summarizeWorkerVoice(records, today), [records, today]);
    const download = () => {
        const url = URL.createObjectURL(new Blob([buildWorkerVoiceMeetingCsv(summary)], { type: 'text/csv;charset=utf-8' }));
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = `PSI-현장회의-집계-${today}.csv`;
        anchor.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    };
    return <details className="rounded-2xl border border-slate-200 bg-white p-4 text-slate-900" data-worker-voice-weekly>
        <summary className="min-h-10 cursor-pointer font-bold">주간 회의 · 반복 위험과 회사 답변 {summary.waiting > 0 && <span className="ml-2 text-sm text-amber-800">회신 대기 {summary.waiting}건</span>}</summary>
        <p className="my-2 text-sm text-slate-600">이 기기에 불러온 기록 기준 · {summary.today}</p>
        <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
            {Object.entries({ '현장 확인 중': summary.unresolved + '건', '현장 확인 완료': summary.completed + '건', '완료 후 회신': summary.delivered + ' / ' + summary.reachable + '건', '이번 주 다시 열린 사건': summary.reopenedThisWeek + '건' }).map(([label, value]) =>
                <div className="rounded-xl bg-slate-50 p-3" key={label}><dt>{label}</dt><dd className="mt-1 font-bold">{value}</dd></div>)}
        </dl>
        <p className="mt-3 text-sm">최근 7일 접수 {summary.thisWeek}건 · 회신 대기 {summary.waiting}건{summary.waiting > 0 && ' (최장 ' + summary.oldestWaitingDays + '일)'} · 모든 의견에 회신 경로가 없는 완료 사건 {summary.unreachable}건</p>
        <h4 className="mt-4 font-bold">최근 4주에 접수된 현장 위험</h4>
        <p className="my-1 text-xs text-slate-600">{summary.monthStart} ~ {today} · 관리자가 확인한 현장·구역·공종·위험유형별 집계입니다.</p>
        {summary.groups.length ? <ul className="mt-2 divide-y">
            {summary.groups.map(g => <li key={JSON.stringify([g.site, g.location, g.trade, g.hazard])} className="flex flex-wrap justify-between gap-2 py-2 text-sm">
                <span>{g.site} · {g.location} · {g.trade} · {g.hazard}</span><b>사건 {g.incidents}건 · 의견 {g.opinions}건</b>
            </li>)}
        </ul> : <p className="mt-2 text-sm text-slate-500">이 기간에 분류를 확인한 사건이 없습니다.</p>}
        {summary.unclassified > 0 && <p className="mt-2 text-xs">전체 사건 중 분류 대기 {summary.unclassified}건</p>}
        {summary.conflictingRecords > 0 && <p className="mt-2 text-xs">중복 ID의 이력이 서로 달라 집계를 보류한 기록 {summary.conflictingRecords}건</p>}
        <button type="button" onClick={download} className="mt-3 rounded-lg border px-3 py-2 text-sm font-bold">주간 회의 집계 내려받기 (CSV)</button>
    </details>;
}

