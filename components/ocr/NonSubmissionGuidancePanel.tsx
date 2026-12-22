import React, { useMemo, useState } from 'react';
import type { WorkerRecord } from '../../types';
import {
    buildNonSubmissionAnalytics,
    buildNonSubmissionCsv,
    readNonSubmissionGuidanceMap,
    writeNonSubmissionGuidanceMap,
    getNonSubmissionWorkerKey,
    type NonSubmissionGuidanceMap,
} from '../../utils/nonSubmissionGuidance';
import { downloadText } from '../../utils/psiPaperReview';
import { formatWorkerLabelByPrivacy, type PrivacyExportMode } from '../../utils/rolePrivacyGate';

type Props = {
    records: readonly WorkerRecord[];
    privacyMode?: PrivacyExportMode;
    defaultOpen?: boolean;
};

export const NonSubmissionGuidancePanel: React.FC<Props> = ({
    records,
    privacyMode = 'internal-realname',
    defaultOpen = false,
}) => {
    const resolvedPrivacyMode: PrivacyExportMode = privacyMode === 'external-masked' ? 'external-masked' : 'internal-realname';
    const [guidanceMap, setGuidanceMap] = useState<NonSubmissionGuidanceMap>(() => readNonSubmissionGuidanceMap());
    const [tradeFilter, setTradeFilter] = useState('all');
    const [monthFilter, setMonthFilter] = useState('all');
    const [statusFilter, setStatusFilter] = useState<'all' | 'unguided' | 'guided'>('all');
    const [educatorName, setEducatorName] = useState('현장 안전관리자');
    const [noteDraft, setNoteDraft] = useState('미제출 개별 계도교육 실시');
    const [limit, setLimit] = useState(12);

    const analytics = useMemo(
        () => buildNonSubmissionAnalytics(records, guidanceMap),
        [records, guidanceMap],
    );

    const monthOptions = useMemo(() => {
        const counts = new Map<string, number>();
        for (const r of analytics.nonSubmittedRecords) {
            const month = (r.date || '').slice(0, 7) || '미확인';
            counts.set(month, (counts.get(month) || 0) + 1);
        }
        return Array.from(counts.entries()).sort((a, b) => {
            if (a[0] === '미확인') return 1;
            if (b[0] === '미확인') return -1;
            return b[0].localeCompare(a[0]);
        });
    }, [analytics.nonSubmittedRecords]);

    const tradeOptions = useMemo(
        () => analytics.byTrade.filter((t) => t.notSubmitted > 0),
        [analytics.byTrade],
    );

    if (analytics.notSubmittedTotal === 0) return null;

    const visibleList = analytics.nonSubmittedRecords.filter((r) => {
        if (tradeFilter !== 'all' && (r.jobField || '미확인') !== tradeFilter) return false;
        const recordMonth = (r.date || '').slice(0, 7) || '미확인';
        if (monthFilter !== 'all' && recordMonth !== monthFilter) return false;
        const guided = Boolean(guidanceMap[r.id]);
        if (statusFilter === 'unguided' && guided) return false;
        if (statusFilter === 'guided' && !guided) return false;
        return true;
    });

    const toggleGuided = (record: WorkerRecord) => {
        const next: NonSubmissionGuidanceMap = { ...guidanceMap };
        if (next[record.id]) {
            delete next[record.id];
        } else {
            const meta = (record.psiBigDataMeta || {}) as Record<string, unknown>;
            next[record.id] = {
                recordId: record.id,
                workerKey: getNonSubmissionWorkerKey(record),
                workerName: record.name || '성명 미확인',
                trade: record.jobField || '미확인',
                nationality: record.nationality || '미확인',
                month: (record.date || '').slice(0, 7) || '미확인',
                date: record.date || '',
                siteName: String(meta.siteName || record.siteId || ''),
                guidedAt: new Date().toISOString(),
                guidedBy: educatorName.trim() || '현장 안전관리자',
                note: noteDraft.trim() || '미제출 개별 계도교육 실시',
            };
        }
        setGuidanceMap(next);
        writeNonSubmissionGuidanceMap(next);
    };

    const handleDownloadCsv = () => {
        const csv = buildNonSubmissionCsv(analytics, guidanceMap);
        downloadText(csv, `PSI_미제출_계도교육_${new Date().toISOString().slice(0, 10)}.csv`, 'text/csv');
    };

    return (
        <details
            open={defaultOpen}
            className="mt-4 rounded-2xl border border-amber-300 bg-amber-50/60 p-4 text-slate-900 dark:border-amber-700/70 dark:bg-amber-950/25 dark:text-slate-100"
            data-psi-nonsubmission-panel="true"
        >
            <summary className="psi-nonsub-summary flex cursor-pointer flex-wrap items-center justify-between gap-2 text-sm font-black">
                <span>
                    출력부 미제출자 추적 · 계도교육 루프
                    <span className="ml-2 rounded-full bg-amber-200 px-2 py-0.5 text-xs font-extrabold text-amber-900 dark:bg-amber-800 dark:text-amber-100">
                        미제출 {analytics.notSubmittedTotal}건 · 계도 완료 {analytics.guidedTotal}건 ({analytics.guidanceRate}%)
                    </span>
                </span>
                <span className="text-xs font-bold text-amber-800 dark:text-amber-200">
                    참여율 {analytics.participationRate}% ({analytics.submittedTotal}/{analytics.rosterTotal})
                </span>
            </summary>

            <div className="mt-4 space-y-4">
                {/* Summary KPIs */}
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <div className="rounded-xl border border-amber-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900">
                        <p className="text-[11px] font-bold text-slate-500">출력부 총원</p>
                        <p className="mt-0.5 text-lg font-black">{analytics.rosterTotal.toLocaleString()}건</p>
                    </div>
                    <div className="rounded-xl border border-emerald-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900">
                        <p className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300">참여율</p>
                        <p className="mt-0.5 text-lg font-black text-emerald-700 dark:text-emerald-300">{analytics.participationRate}%</p>
                    </div>
                    <div className="rounded-xl border border-rose-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900">
                        <p className="text-[11px] font-bold text-rose-700 dark:text-rose-300">미제출</p>
                        <p className="mt-0.5 text-lg font-black text-rose-700 dark:text-rose-300">{analytics.notSubmittedTotal.toLocaleString()}건</p>
                    </div>
                    <div className="rounded-xl border border-teal-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900">
                        <p className="text-[11px] font-bold text-teal-700 dark:text-teal-300">계도교육 완료율</p>
                        <p className="mt-0.5 text-lg font-black text-teal-700 dark:text-teal-300">{analytics.guidanceRate}%</p>
                    </div>
                </div>

                {/* Repeat non-submitters alert */}
                {analytics.repeatAlerts.length > 0 && (
                    <div className="rounded-xl border border-rose-300 bg-rose-50 p-3 text-xs dark:border-rose-700 dark:bg-rose-950/40">
                        <p className="font-black text-rose-800 dark:text-rose-200">
                            2회 이상 반복 미제출자 경보 ({analytics.repeatAlerts.length}명)
                        </p>
                        <div className="mt-2 flex flex-wrap gap-1.5">
                            {analytics.repeatAlerts.slice(0, 12).map((alert, idx) => (
                                <span
                                    key={alert.workerKey}
                                    className="rounded-full border border-rose-300 bg-white px-2.5 py-1 font-bold text-rose-900 dark:border-rose-700 dark:bg-slate-900 dark:text-rose-200"
                                >
                                    {formatWorkerLabelByPrivacy(alert.workerName, resolvedPrivacyMode, idx)} · {alert.trade} · {alert.missCount}회
                                    {alert.unguidedCount > 0 ? ` (미계도 ${alert.unguidedCount})` : ' (계도 완료)'}
                                </span>
                            ))}
                        </div>
                    </div>
                )}

                {/* Trade participation bars */}
                <div className="rounded-xl border border-amber-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900">
                    <p className="mb-2 text-xs font-black text-slate-700 dark:text-slate-200">공종별 출력부 참여율 (미제출 많은 순)</p>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {analytics.byTrade.slice(0, 8).map((row) => (
                            <div key={row.trade} className="space-y-1 text-xs">
                                <div className="flex items-center justify-between font-bold">
                                    <span>{row.trade}</span>
                                    <span className="text-slate-500 dark:text-slate-400">
                                        {row.participationRate}% · 미제출 {row.notSubmitted}건 (계도 {row.guided})
                                    </span>
                                </div>
                                <div className="h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                                    <div
                                        className={`h-full rounded-full ${row.participationRate >= 85 ? 'bg-emerald-500' : row.participationRate >= 65 ? 'bg-amber-500' : 'bg-rose-500'}`}
                                        style={{ width: `${row.participationRate}%` }}
                                    />
                                </div>
                            </div>
                        ))}
                    </div>
                </div>

                {/* Controls */}
                <div className="flex flex-wrap items-end gap-2">
                    <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                        공종
                        <select
                            value={tradeFilter}
                            onChange={(e) => { setTradeFilter(e.target.value); setLimit(12); }}
                            className="mt-0.5 block rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold dark:border-slate-600 dark:bg-slate-800"
                        >
                            <option value="all">전체 공종</option>
                            {tradeOptions.map((t) => (
                                <option key={t.trade} value={t.trade}>{t.trade} ({t.notSubmitted})</option>
                            ))}
                        </select>
                    </label>
                    <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                        작성월
                        <select
                            value={monthFilter}
                            onChange={(e) => { setMonthFilter(e.target.value); setLimit(12); }}
                            className="mt-0.5 block rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold dark:border-slate-600 dark:bg-slate-800"
                        >
                            <option value="all">전체 월</option>
                            {monthOptions.map(([month, count]) => (
                                <option key={month} value={month}>{month} ({count})</option>
                            ))}
                        </select>
                    </label>
                    <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                        계도 상태
                        <select
                            value={statusFilter}
                            onChange={(e) => { setStatusFilter(e.target.value as 'all' | 'unguided' | 'guided'); setLimit(12); }}
                            className="mt-0.5 block rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold dark:border-slate-600 dark:bg-slate-800"
                        >
                            <option value="all">전체</option>
                            <option value="unguided">계도 미실시</option>
                            <option value="guided">계도 완료</option>
                        </select>
                    </label>
                    <label className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                        교육자
                        <input
                            type="text"
                            value={educatorName}
                            onChange={(e) => setEducatorName(e.target.value)}
                            className="mt-0.5 block w-32 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold dark:border-slate-600 dark:bg-slate-800"
                        />
                    </label>
                    <label className="flex-1 min-w-[160px] text-[11px] font-bold text-slate-600 dark:text-slate-300">
                        계도 메모
                        <input
                            type="text"
                            value={noteDraft}
                            onChange={(e) => setNoteDraft(e.target.value)}
                            className="mt-0.5 block w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold dark:border-slate-600 dark:bg-slate-800"
                        />
                    </label>
                    <button
                        type="button"
                        onClick={handleDownloadCsv}
                        className="min-h-[36px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-black text-slate-800 hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100"
                    >
                        미제출·계도 CSV 저장
                    </button>
                </div>

                {/* Non-submitted worker list */}
                <ul className="divide-y divide-amber-200/80 rounded-xl border border-amber-200 bg-white dark:divide-slate-700 dark:border-slate-700 dark:bg-slate-900">
                    {visibleList.slice(0, limit).map((r, idx) => {
                        const g = guidanceMap[r.id];
                        return (
                            <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-xs">
                                <div className="min-w-0">
                                    <p className="font-black">
                                        {formatWorkerLabelByPrivacy(r.name, resolvedPrivacyMode, idx)}
                                        <span className="ml-1.5 font-bold text-slate-500">· {r.jobField || '미확인'} · {r.nationality || '미확인'}</span>
                                    </p>
                                    <p className="text-[11px] text-slate-500">
                                        {r.date || '일자 미확인'}
                                        {g ? ` · 계도 완료 (${g.guidedBy}, ${g.guidedAt.slice(0, 10)}) — ${g.note}` : ' · 계도교육 미실시'}
                                    </p>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => toggleGuided(r)}
                                    className={`min-h-[34px] rounded-lg px-3 py-1 text-xs font-black transition-colors ${
                                        g
                                            ? 'border border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-200'
                                            : 'bg-amber-600 text-white hover:bg-amber-500'
                                    }`}
                                >
                                    {g ? '계도 완료 (취소)' : '계도교육 완료'}
                                </button>
                            </li>
                        );
                    })}
                    {visibleList.length === 0 && (
                        <li className="px-3 py-4 text-center text-xs font-bold text-slate-500">선택한 조건에 해당하는 미제출 기록이 없습니다.</li>
                    )}
                </ul>
                {visibleList.length > limit && (
                    <button
                        type="button"
                        onClick={() => setLimit((v) => v + 20)}
                        className="w-full rounded-xl border border-amber-300 bg-white py-2 text-xs font-black text-amber-900 hover:bg-amber-50 dark:border-slate-700 dark:bg-slate-900 dark:text-amber-200"
                    >
                        미제출 기록 더 보기 ({visibleList.length - limit}건 남음)
                    </button>
                )}
            </div>
        </details>
    );
};
