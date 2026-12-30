import React, { useMemo, useState } from 'react';
import type { WorkerRecord } from '../../types';
import {
    buildWorkerSuggestionAnalytics,
    buildWorkerSuggestionDeidentifiedCsv,
    buildWorkerSuggestionInternalCsv,
    readWorkerSuggestionLedgerMap,
    WORKER_SUGGESTION_CATEGORIES,
    WORKER_SUGGESTION_STATUS_LABELS,
    WORKER_SUGGESTION_STATUS_OPTIONS,
    writeWorkerSuggestionLedgerMap,
    type WorkerSuggestionCategory,
    type WorkerSuggestionLedgerMap,
    type WorkerSuggestionStatus,
} from '../../utils/workerSuggestionIntake';
import { downloadText } from '../../utils/psiPaperReview';
import { formatWorkerLabelByPrivacy, type PrivacyExportMode } from '../../utils/rolePrivacyGate';
import { WorkerOpinionDetailModal } from './WorkerOpinionDetailModal';

type Props = {
    records: readonly WorkerRecord[];
    privacyMode?: PrivacyExportMode;
    defaultOpen?: boolean;
    onLesson?:(question:string)=>void;
};

const STATUS_BADGE_CLASS: Record<WorkerSuggestionStatus, string> = {
    received: 'bg-sky-100 text-sky-900 border-sky-300 dark:bg-sky-950/60 dark:text-sky-200 dark:border-sky-700',
    reviewing: 'bg-amber-100 text-amber-900 border-amber-300 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-700',
    applied: 'bg-emerald-100 text-emerald-900 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-200 dark:border-emerald-700',
    replied: 'bg-teal-100 text-teal-900 border-teal-300 dark:bg-teal-950/60 dark:text-teal-200 dark:border-teal-700',
    declined: 'bg-slate-200 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-600',
};

export const WorkerSuggestionIntakePanel: React.FC<Props> = ({
    records,
    privacyMode = 'internal-realname',
    defaultOpen = false, onLesson,
}) => {
    const resolvedPrivacyMode: PrivacyExportMode = privacyMode === 'external-masked' ? 'external-masked' : 'internal-realname';
    const [ledgerMap, setLedgerMap] = useState<WorkerSuggestionLedgerMap>(() => readWorkerSuggestionLedgerMap());
    const [categoryFilter, setCategoryFilter] = useState('all');
    const [tradeFilter, setTradeFilter] = useState('all');
    const [monthFilter, setMonthFilter] = useState('all');
    const [statusFilter, setStatusFilter] = useState<'all' | WorkerSuggestionStatus>('all');
    const [ownerDraft, setOwnerDraft] = useState('현장 안전담당자');
    const [replyDraft, setReplyDraft] = useState('');
    const [limit, setLimit] = useState(12);
    const [selectedRecordId, setSelectedRecordId] = useState<string | null>(null);

    const recordById = useMemo(() => {
        const map = new Map<string, WorkerRecord>();
        for (const r of records) {
            if (r?.id && !map.has(r.id)) map.set(r.id, r);
        }
        return map;
    }, [records]);

    const analytics = useMemo(
        () => buildWorkerSuggestionAnalytics(records, ledgerMap),
        [records, ledgerMap],
    );

    const monthOptions = useMemo(() => {
        const counts = new Map<string, number>();
        for (const item of analytics.items) {
            counts.set(item.month, (counts.get(item.month) || 0) + 1);
        }
        return Array.from(counts.entries()).sort((a, b) => {
            if (a[0] === '미확인') return 1;
            if (b[0] === '미확인') return -1;
            return b[0].localeCompare(a[0]);
        });
    }, [analytics.items]);

    if (analytics.submittedTotal === 0) return defaultOpen?<div className="p-4" role="status">저장된 제출 기록이 없습니다. 파일 검토 후 등록한 기록의 건의를 여기에서 확인합니다.</div>:null;

    const visibleItems = analytics.items.filter((item) => {
        if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
        if (tradeFilter !== 'all' && item.trade !== tradeFilter) return false;
        if (monthFilter !== 'all' && item.month !== monthFilter) return false;
        if (statusFilter !== 'all' && item.status !== statusFilter) return false;
        return true;
    });
    const selectedIndex = selectedRecordId
        ? visibleItems.findIndex((item) => item.recordId === selectedRecordId)
        : -1;
    const selectedItem = selectedIndex >= 0 ? visibleItems[selectedIndex] : null;

    const updateEntry = (
        recordId: string,
        patch: Partial<{ status: WorkerSuggestionStatus; categoryOverride: WorkerSuggestionCategory; owner: string; replyNote: string }>,
    ) => {
        const prev = ledgerMap[recordId];
        const next: WorkerSuggestionLedgerMap = {
            ...ledgerMap,
            [recordId]: {
                recordId,
                status: patch.status ?? prev?.status ?? 'received',
                owner: patch.owner ?? (prev?.owner || ownerDraft.trim() || '현장 안전담당자'),
                replyNote: patch.replyNote ?? (replyDraft.trim() || prev?.replyNote || ''),
                categoryOverride: patch.categoryOverride ?? prev?.categoryOverride,
                updatedAt: new Date().toISOString(),
            },
        };
        setLedgerMap(next);
        writeWorkerSuggestionLedgerMap(next);
    };

    // A filtered ledger is a subset of the original submissions. Do not use
    // its size as the all-submission denominator.
    const filtered=categoryFilter!=='all'||tradeFilter!=='all'||monthFilter!=='all'||statusFilter!=='all';
    const exportSelection=()=>{
        if(!filtered)return analytics;
        const ids=new Set(visibleItems.map(item=>item.recordId));
        return buildWorkerSuggestionAnalytics(records.filter(r=>ids.has(r.id)),ledgerMap);
    };
    const handleDownloadInternalCsv = () => {
        downloadText(
            buildWorkerSuggestionInternalCsv(exportSelection()),
            `PSI_근로자제안제도_의견청취_${new Date().toISOString().slice(0, 10)}.csv`,
            'text/csv',
        );
    };

    const handleDownloadDeidentifiedCsv = () => {
        downloadText(
            buildWorkerSuggestionDeidentifiedCsv(exportSelection(),filtered),
            `PSI_근로자제안제도_비식별요약_${new Date().toISOString().slice(0, 10)}.csv`,
            'text/csv',
        );
    };

    return (
        <details
            open={defaultOpen}
            className="mt-4 rounded-2xl border border-teal-300 bg-teal-50/55 p-4 text-slate-900 dark:border-teal-700/70 dark:bg-teal-950/25 dark:text-slate-100"
            data-psi-suggestion-panel="true"
        >
            <summary className="psi-nonsub-summary flex cursor-pointer flex-wrap items-center justify-between gap-2 text-sm font-black">
                <span>
                    근로자 제안제도 활성화 · 근로자 의견 청취
                    <span className="ml-2 rounded-full bg-teal-200 px-2 py-0.5 text-xs font-extrabold text-teal-950 dark:bg-teal-800 dark:text-teal-50">
                        의견 청취 {analytics.opinionTotal}건 · 조치·회신 {analytics.appliedOrRepliedTotal}건 ({analytics.actionRate}%)
                    </span>
                </span>
                <span className="text-xs font-bold text-teal-800 dark:text-teal-200">
                    시행령 제4조 제7호 · 개인 다짐 {analytics.personalOnlyTotal}건 분리
                </span>
            </summary>

            <div className="mt-4 space-y-4">
                <p className="text-xs font-semibold text-teal-900/85 dark:text-teal-100/85">
                    변환 시 미리 판별한 <b>AI 문맥 판별 결과(추가 비용 0원)</b>를 우선 사용하고, 없는 구자료는 3차 요청란·키워드 기준으로 자동 분류합니다.
                    {(analytics.aiPrecomputedCount > 0 || analytics.legacyKeywordCount > 0) && (
                        <span className="ml-1.5 font-bold text-teal-800 dark:text-teal-200">
                            (AI 문맥 판별 {analytics.aiPrecomputedCount}건 · 키워드 자동 {analytics.legacyKeywordCount}건{analytics.immediateTotal > 0 ? ` · 긴급 ${analytics.immediateTotal}건` : ''})
                        </span>
                    )}
                </p>

                {/* KPIs */}
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <div className="rounded-xl border border-teal-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900">
                        <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">제출 기록지</p>
                        <p className="mt-0.5 text-lg font-black">{analytics.submittedTotal.toLocaleString()}건</p>
                    </div>
                    <div className="rounded-xl border border-sky-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900">
                        <p className="text-[11px] font-bold text-sky-700 dark:text-sky-300">근로자 의견 청취</p>
                        <p className="mt-0.5 text-lg font-black text-sky-700 dark:text-sky-300">{analytics.opinionTotal.toLocaleString()}건</p>
                        <p className="text-[10px] font-bold text-slate-500 dark:text-slate-400">개인 다짐 {analytics.personalOnlyTotal}건 분리</p>
                    </div>
                    <div className="rounded-xl border border-amber-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900">
                        <p className="text-[11px] font-bold text-amber-700 dark:text-amber-300">검토·조치 대기</p>
                        <p className="mt-0.5 text-lg font-black text-amber-700 dark:text-amber-300">{analytics.pendingTotal.toLocaleString()}건</p>
                        <p className="text-[10px] font-bold text-slate-500 dark:text-slate-400">‘없음’ 등 제외 {analytics.excludedNoneTotal}건</p>
                    </div>
                    <div className="rounded-xl border border-emerald-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900">
                        <p className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300">조치·회신 완료율</p>
                        <p className="mt-0.5 text-lg font-black text-emerald-700 dark:text-emerald-300">{analytics.actionRate}%</p>
                        <p className="text-[10px] font-bold text-slate-500 dark:text-slate-400">회신·고지 {analytics.repliedTotal}건</p>
                    </div>
                </div>

                {/* Common cluster strip */}
                {analytics.clusters.length > 0 && (
                    <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-3 text-xs dark:border-indigo-700/70 dark:bg-indigo-950/30">
                        <p className="mb-2 font-black text-indigo-900 dark:text-indigo-200">
                            반복 공통 제안 (같은 주제 묶음 · {analytics.clusters.length}개 주제)
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                            {analytics.clusters.slice(0, 10).map((cl) => (
                                <span
                                    key={cl.clusterKey}
                                    className="rounded-full border border-indigo-300 bg-white px-2.5 py-1 font-bold text-indigo-950 dark:border-indigo-600 dark:bg-slate-900 dark:text-indigo-100"
                                >
                                    #{cl.label} · {cl.total}건
                                    {cl.immediateCount > 0 ? ` (긴급 ${cl.immediateCount})` : ''}
                                </span>
                            ))}
                        </div>
                    </div>
                )}

                {/* Category & Generation summary */}
                {analytics.byCategory.length > 0 && (
                    <div className="rounded-xl border border-teal-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900">
                        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                            <p className="font-black text-slate-700 dark:text-slate-200">제안 유형별 현황</p>
                            <span className="font-bold text-slate-500 dark:text-slate-400">
                                {analytics.byGeneration.map((g) => `${g.label} ${g.total}건`).join(' · ')}
                            </span>
                        </div>
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                            {analytics.byCategory.map((row) => {
                                const share = analytics.opinionTotal > 0 ? Math.round((row.total / analytics.opinionTotal) * 100) : 0;
                                return (
                                    <div key={row.label} className="space-y-1 text-xs">
                                        <div className="flex items-center justify-between font-bold">
                                            <span>{row.label}</span>
                                            <span className="text-slate-500 dark:text-slate-400">
                                                {row.total}건 ({share}%) · 완료 {row.completed}건
                                            </span>
                                        </div>
                                        <div className="h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                                            <div className="h-full rounded-full bg-teal-600 dark:bg-teal-400" style={{ width: `${share}%` }} />
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                )}

                {/* Filters & Export */}
                <div className="flex flex-wrap items-center gap-2 rounded-xl border border-teal-200 bg-white p-3 text-xs dark:border-slate-700 dark:bg-slate-900">
                    <select
                        aria-label="제안 유형 필터"
                        value={categoryFilter}
                        onChange={(e) => { setCategoryFilter(e.target.value); setLimit(12); }}
                        className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 font-bold text-slate-900 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100"
                    >
                        <option value="all">전체 유형</option>
                        {WORKER_SUGGESTION_CATEGORIES.map((cat) => (
                            <option key={cat} value={cat}>{cat}</option>
                        ))}
                    </select>
                    <select
                        aria-label="제안 공종 필터"
                        value={tradeFilter}
                        onChange={(e) => { setTradeFilter(e.target.value); setLimit(12); }}
                        className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 font-bold text-slate-900 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100"
                    >
                        <option value="all">전체 공종</option>
                        {analytics.byTrade.map((t) => (
                            <option key={t.label} value={t.label}>{t.label} ({t.total})</option>
                        ))}
                    </select>
                    <select
                        aria-label="제안 작성월 필터"
                        value={monthFilter}
                        onChange={(e) => { setMonthFilter(e.target.value); setLimit(12); }}
                        className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 font-bold text-slate-900 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100"
                    >
                        <option value="all">전체 월</option>
                        {monthOptions.map(([m, cnt]) => (
                            <option key={m} value={m}>{m} ({cnt})</option>
                        ))}
                    </select>
                    <select
                        aria-label="제안 처리 상태 필터"
                        value={statusFilter}
                        onChange={(e) => { setStatusFilter(e.target.value as 'all' | WorkerSuggestionStatus); setLimit(12); }}
                        className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 font-bold text-slate-900 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100"
                    >
                        <option value="all">전체 상태</option>
                        {WORKER_SUGGESTION_STATUS_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>{opt.label}</option>
                        ))}
                    </select>
                    <input
                        value={ownerDraft}
                        onChange={(e) => setOwnerDraft(e.target.value)}
                        placeholder="기본 담당자"
                        aria-label="의견 청취 담당자"
                        className="w-28 rounded-lg border border-slate-300 bg-white px-2 py-1.5 font-semibold text-slate-900 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100"
                    />
                    <input
                        value={replyDraft}
                        onChange={(e) => setReplyDraft(e.target.value)}
                        placeholder="조치·회신 메모(선택)"
                        aria-label="조치·회신 메모"
                        className="min-w-[140px] flex-1 rounded-lg border border-slate-300 bg-white px-2 py-1.5 font-semibold text-slate-900 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100"
                    />
                    <span role="status">상단은 전체 자료 기준 · CSV는 {filtered?'필터에 맞는':'전체'} 의견 {visibleItems.length}건</span>
                    <button
                        type="button"
                        onClick={handleDownloadInternalCsv}
                        disabled={!visibleItems.length || resolvedPrivacyMode==='external-masked'}
                        className="rounded-lg border border-teal-700 bg-teal-700 px-3 py-1.5 font-extrabold text-white disabled:opacity-45"
                    >
                        의견청취 관리대장 CSV (내부용)
                    </button>
                    <button
                        type="button"
                        onClick={handleDownloadDeidentifiedCsv} disabled={!visibleItems.length}
                        className="rounded-lg border border-teal-300 bg-white px-3 py-1.5 font-extrabold text-teal-900 dark:border-teal-600 dark:bg-slate-800 dark:text-teal-100"
                    >
                        제안제도 요약 CSV (비식별·보고용)
                    </button>
                </div>

                {/* Opinion list */}
                {visibleItems.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-teal-300 bg-white/80 p-4 text-xs font-bold text-slate-600 dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-300">
                        {analytics.opinionTotal === 0
                            ? `현재 자료에서는 현장 개선 요청·제안 문구가 추출되지 않았습니다. (개인 실천 다짐 ${analytics.personalOnlyTotal}건 분리, ‘없음’ 등 제외 ${analytics.excludedNoneTotal}건)`
                            : '선택한 조건에 맞는 근로자 의견이 없습니다.'}
                    </div>
                ) : (
                    <div className="space-y-2">
                        {visibleItems.slice(0, limit).map((item, idx) => (
                            <div
                                key={item.recordId}
                                className="rounded-xl border border-slate-200 bg-white p-3 text-xs transition hover:border-teal-400 hover:shadow-sm dark:border-slate-700 dark:bg-slate-900 dark:hover:border-teal-600"
                            >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <button
                                        type="button"
                                        onClick={() => setSelectedRecordId(item.recordId)}
                                        aria-label={`${formatWorkerLabelByPrivacy(item.workerName, resolvedPrivacyMode, idx)} 원본과 해석된 글 팝업 보기`}
                                        className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5 rounded-lg text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-500"
                                    >
                                        <span className={`rounded-full border px-2 py-0.5 text-[11px] font-extrabold ${STATUS_BADGE_CLASS[item.status]}`}>
                                            {WORKER_SUGGESTION_STATUS_LABELS[item.status]}
                                        </span>
                                        {item.matchBasis === 'ai_precomputed' && (
                                            <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-extrabold text-indigo-900 dark:bg-indigo-900/70 dark:text-indigo-100">
                                                AI 문맥 판별
                                            </span>
                                        )}
                                        {item.urgency === 'immediate' && (
                                            <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-extrabold text-rose-900 dark:bg-rose-900/70 dark:text-rose-100">
                                                긴급 현장확인
                                            </span>
                                        )}
                                        <span className="rounded-full bg-slate-100 px-2 py-0.5 font-bold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                                            {item.category}
                                        </span>
                                        {item.clusterKey && (
                                            <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10px] font-bold text-indigo-700 dark:bg-indigo-950 dark:text-indigo-200">
                                                #{item.clusterKey.replace(/_/g, ' ')}
                                            </span>
                                        )}
                                        <b className="text-slate-900 underline decoration-teal-400/70 underline-offset-2 dark:text-slate-100">
                                            {formatWorkerLabelByPrivacy(item.workerName, resolvedPrivacyMode, idx)} · {item.trade}
                                        </b>
                                        <span className="text-slate-500 dark:text-slate-400">
                                            {item.date} · {item.sourceLabel}
                                        </span>
                                        <span className="rounded-full bg-teal-100 px-2 py-0.5 text-[10px] font-black text-teal-900 dark:bg-teal-900/70 dark:text-teal-100">
                                            원본·해석 보기 →
                                        </span>
                                    </button>
                                    <div className="flex flex-wrap items-center gap-1.5">
                                        <select
                                            aria-label={`${item.recordId} 제안 유형 변경`}
                                            value={item.category}
                                            onChange={(e) => updateEntry(item.recordId, { categoryOverride: e.target.value as WorkerSuggestionCategory })}
                                            className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] font-bold text-slate-800 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100"
                                        >
                                            {WORKER_SUGGESTION_CATEGORIES.map((cat) => (
                                                <option key={cat} value={cat}>{cat}</option>
                                            ))}
                                        </select>
                                        <select
                                            aria-label={`${item.recordId} 처리 상태 변경`}
                                            value={item.status}
                                            onChange={(e) => updateEntry(item.recordId, { status: e.target.value as WorkerSuggestionStatus })}
                                            className="rounded-lg border border-teal-400 bg-teal-50 px-2 py-1 text-[11px] font-extrabold text-teal-950 dark:border-teal-600 dark:bg-teal-950 dark:text-teal-100"
                                        >
                                            {WORKER_SUGGESTION_STATUS_OPTIONS.map((opt) => (
                                                <option key={opt.value} value={opt.value}>{opt.label}</option>
                                            ))}
                                        </select>
                                    </div>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => setSelectedRecordId(item.recordId)}
                                    className="mt-2 block w-full rounded-lg bg-slate-50 px-3 py-2 text-left text-[13px] font-bold text-slate-900 transition hover:bg-teal-50/80 focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-teal-950/40"
                                >
                                    {item.opinionText}
                                </button>
                                {onLesson && (item.status==='applied'||item.status==='replied') &&
                                    <button type="button" className="mt-2 min-h-11 rounded-xl border border-teal-600 px-3 text-sm font-bold"
                                      onClick={()=>onLesson('오늘 작업에서 '+(WORKER_SUGGESTION_CATEGORIES.includes(item.category)?item.category:'일반 안전 의견')+' 관련 위험을 어디서 발견했고, 어떤 개선이 필요할까요?')}>
                                      익명 교육 질문 검토 · 유형만 전달
                                    </button>}
                                {(item.originalText && item.originalText !== item.opinionText) || item.personalActionText || item.replyNote ? (
                                    <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                                        {item.originalText && item.originalText !== item.opinionText && (
                                            <span>원문: {item.originalText}</span>
                                        )}
                                        {item.personalActionText && (
                                            <span>개인 행동(분리): {item.personalActionText}</span>
                                        )}
                                        {item.replyNote && (
                                            <span className="text-teal-700 dark:text-teal-300">
                                                회신·조치: {item.replyNote} ({item.owner || '담당자 미지정'})
                                            </span>
                                        )}
                                    </div>
                                ) : null}
                            </div>
                        ))}
                        {visibleItems.length > limit && (
                            <button
                                type="button"
                                onClick={() => setLimit((v) => v + 20)}
                                className="w-full rounded-lg border border-teal-300 bg-white px-3 py-2 text-xs font-extrabold text-teal-900 dark:border-teal-700 dark:bg-slate-900 dark:text-teal-200"
                            >
                                의견 더 보기 · {visibleItems.length - limit}건 남음
                            </button>
                        )}
                    </div>
                )}
            </div>
            {selectedItem && (
                <WorkerOpinionDetailModal
                    item={selectedItem}
                    record={recordById.get(selectedItem.recordId)}
                    privacyMode={resolvedPrivacyMode}
                    index={selectedIndex}
                    total={visibleItems.length}
                    onPrev={selectedIndex > 0 ? () => setSelectedRecordId(visibleItems[selectedIndex - 1].recordId) : undefined}
                    onNext={selectedIndex < visibleItems.length - 1 ? () => setSelectedRecordId(visibleItems[selectedIndex + 1].recordId) : undefined}
                    onClose={() => setSelectedRecordId(null)}
                    onStatusChange={(status) => updateEntry(selectedItem.recordId, { status })}
                    onCategoryChange={(categoryOverride) => updateEntry(selectedItem.recordId, { categoryOverride })}
                />
            )}
        </details>
    );
};
