import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { WorkerRecord } from '../../types';
import { getPaperWorkspaceSession } from '../../utils/paperWorkspaceSession';
import { paperContent, type PaperRecordCorrection } from '../../utils/psiPaperReview';
import { formatWorkerLabelByPrivacy, type PrivacyExportMode } from '../../utils/rolePrivacyGate';
import { detectMinorityLatinScript } from '../../utils/nativeFieldLexicon';
import {
    WORKER_SUGGESTION_CATEGORIES,
    WORKER_SUGGESTION_STATUS_LABELS,
    WORKER_SUGGESTION_STATUS_OPTIONS,
    type WorkerSuggestionCategory,
    type WorkerSuggestionItem,
    type WorkerSuggestionStatus,
} from '../../utils/workerSuggestionIntake';

const SAFE_DATA_IMAGE_RE = /^data:image\/(jpeg|png|webp);base64,[a-z0-9+/=\s]+$/i;

const STATUS_BADGE_CLASS: Record<WorkerSuggestionStatus, string> = {
    received: 'bg-sky-100 text-sky-900 border-sky-300 dark:bg-sky-950/60 dark:text-sky-200 dark:border-sky-700',
    reviewing: 'bg-amber-100 text-amber-900 border-amber-300 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-700',
    applied: 'bg-emerald-100 text-emerald-900 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-200 dark:border-emerald-700',
    replied: 'bg-teal-100 text-teal-900 border-teal-300 dark:bg-teal-950/60 dark:text-teal-200 dark:border-teal-700',
    declined: 'bg-slate-200 text-slate-700 border-slate-300 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-600',
};

type AnswerTriple = [string, string, string];

function normalizeAnswersFromRecord(record?: WorkerRecord): AnswerTriple[] {
    if (!record || !Array.isArray(record.handwrittenAnswers)) return [];
    return record.handwrittenAnswers.map((a, idx) => [
        String(a?.questionNumber ?? idx + 1).trim() || String(idx + 1),
        typeof a?.answerText === 'string' ? a.answerText.trim() : '',
        typeof a?.koreanTranslation === 'string' ? a.koreanTranslation.trim() : '',
    ]);
}

function getSafeImage(src?: string): string {
    const clean = typeof src === 'string' ? src.trim() : '';
    return SAFE_DATA_IMAGE_RE.test(clean) ? clean : '';
}

function isOpinionSourceRow(qNum: string, rawText: string, koText: string, item: WorkerSuggestionItem): boolean {
    const digit = qNum.match(/[1-5]/)?.[0] || '';
    if (digit && item.sourceLabel.includes(`${digit}번`)) return true;
    const orig = item.originalText.trim();
    const opinion = item.opinionText.trim();
    if (orig && (rawText.includes(orig) || orig.includes(rawText)) && rawText.length >= 4) return true;
    if (opinion && (koText.includes(opinion) || opinion.includes(koText)) && koText.length >= 4) return true;
    return false;
}

export interface WorkerOpinionDetailModalProps {
    item: WorkerSuggestionItem;
    record?: WorkerRecord;
    privacyMode?: PrivacyExportMode;
    index: number;
    total: number;
    onPrev?: () => void;
    onNext?: () => void;
    onClose: () => void;
    onStatusChange?: (status: WorkerSuggestionStatus) => void;
    onCategoryChange?: (category: WorkerSuggestionCategory) => void;
}

export const WorkerOpinionDetailModal: React.FC<WorkerOpinionDetailModalProps> = ({
    item,
    record,
    privacyMode = 'internal-realname',
    index,
    total,
    onPrev,
    onNext,
    onClose,
    onStatusChange,
    onCategoryChange,
}) => {
    const isMasked = privacyMode === 'external-masked';
    const resolvedPrivacyMode: PrivacyExportMode = isMasked ? 'external-masked' : 'internal-realname';
    const dialogRef = useRef<HTMLDialogElement>(null);
    const fileCacheRef = useRef<Map<File, WorkerRecord[]>>(new Map());
    const [zoom, setZoom] = useState(1);
    const [highContrast, setHighContrast] = useState(false);

    const embeddedImage = useMemo(() => (isMasked ? '' : getSafeImage(record?.originalImage)), [isMasked, record?.originalImage]);
    const [loadedImage, setLoadedImage] = useState<string>('');
    const [loadedAnswers, setLoadedAnswers] = useState<AnswerTriple[] | null>(null);
    const [loadedCorrection, setLoadedCorrection] = useState<PaperRecordCorrection | undefined>(undefined);
    const [loadingSource, setLoadingSource] = useState(false);
    const [loadError, setLoadError] = useState(false);

    useEffect(() => {
        const el = dialogRef.current;
        if (!el || typeof el.showModal !== 'function') return;
        if (!el.open) el.showModal();
        return () => {
            if (el.open) el.close();
        };
    }, []);

    useEffect(() => {
        const onKeyDown = (e: KeyboardEvent) => {
            const target = e.target as HTMLElement | null;
            const tag = target?.tagName;
            if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) return;
            if (e.ctrlKey || e.metaKey || e.altKey) return;
            if (e.key === 'Escape') {
                e.preventDefault();
                onClose();
            } else if (e.key === 'ArrowLeft' && onPrev) {
                e.preventDefault();
                onPrev();
            } else if (e.key === 'ArrowRight' && onNext) {
                e.preventDefault();
                onNext();
            }
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
    }, [onClose, onPrev, onNext]);

    useEffect(() => {
        setZoom(1);
        setLoadedImage('');
        setLoadedAnswers(null);
        setLoadedCorrection(undefined);
        setLoadError(false);

        const session = getPaperWorkspaceSession();
        const paperKey = session.paperKeyByRecordId?.[item.recordId];
        const correction = paperKey ? session.corrections?.get(paperKey) : undefined;
        setLoadedCorrection(correction);

        if (isMasked || embeddedImage) {
            setLoadingSource(false);
            return;
        }

        if (!paperKey || !session.archive?.rows?.length) {
            setLoadingSource(false);
            return;
        }

        const matchedRow = session.archive.rows.find((r) => r.paper?.key === paperKey);
        const paper = matchedRow?.paper;
        const file = paper ? session.files?.[paper.file] : undefined;
        if (!paper || !file) {
            setLoadingSource(false);
            return;
        }

        let disposed = false;
        setLoadingSource(true);
        (async () => {
            try {
                let fileRecords = fileCacheRef.current.get(file);
                if (!fileRecords) {
                    const parsed = JSON.parse((await file.text()).replace(/^\uFEFF/, '')) as { records?: WorkerRecord[] };
                    if (disposed) return;
                    fileRecords = Array.isArray(parsed?.records) ? parsed.records : [];
                    fileCacheRef.current.set(file, fileRecords);
                }
                const rawRecord = fileRecords[paper.row];
                if (!rawRecord) throw new Error('missing-record');
                const content = await paperContent(rawRecord);
                if (content.key !== paper.key) throw new Error('key-mismatch');
                if (disposed) return;
                setLoadedImage(getSafeImage(content.image));
                setLoadedAnswers(content.answers);
            } catch {
                if (!disposed) setLoadError(true);
            } finally {
                if (!disposed) setLoadingSource(false);
            }
        })();

        return () => {
            disposed = true;
        };
    }, [item.recordId, isMasked, embeddedImage]);

    const displayImage = isMasked ? '' : (embeddedImage || loadedImage);
    const displayAnswers: AnswerTriple[] = useMemo(() => {
        if (loadedCorrection?.answers && loadedCorrection.answers.length > 0) {
            return loadedCorrection.answers;
        }
        if (loadedAnswers && loadedAnswers.length > 0) {
            return loadedAnswers;
        }
        return normalizeAnswersFromRecord(record);
    }, [loadedCorrection, loadedAnswers, record]);

    const q4SiteRequest = (loadedCorrection?.q4SiteRequest !== undefined
        ? loadedCorrection.q4SiteRequest
        : (record?.ra02Metadata?.q4SiteRequest || '')).trim();
    const q4PersonalAction = (loadedCorrection?.q4PersonalAction !== undefined
        ? loadedCorrection.q4PersonalAction
        : (record?.ra02Metadata?.q4PersonalAction || item.personalActionText || '')).trim();

    const nativeCoaching = (typeof record?.actionable_coaching_native === 'string' ? record.actionable_coaching_native : '').trim();
    const nativeImprovement = (typeof record?.improvement_native === 'string' ? record.improvement_native : '').trim();
    const nativeInsight = (typeof record?.aiInsights_native === 'string' ? record.aiInsights_native : '').trim();
    const nativeMeta = (record?.psiBigDataMeta as Record<string, unknown> | undefined)?.nativeEnrichment as
        | { targetLang?: string; reviewStatus?: string }
        | undefined;
    const hasNativeBlock = Boolean(nativeImprovement || nativeCoaching || nativeInsight);
    const hasMinorityScriptAlert = useMemo(
        () => detectMinorityLatinScript(String(nativeMeta?.targetLang || item.languageCode || ''), displayAnswers.map((a) => a[1])),
        [nativeMeta?.targetLang, item.languageCode, displayAnswers],
    );

    const displayName = formatWorkerLabelByPrivacy(
        loadedCorrection?.name !== undefined ? loadedCorrection.name : item.workerName,
        resolvedPrivacyMode,
        index,
    );
    const displayTrade = loadedCorrection?.jobField !== undefined ? loadedCorrection.jobField : item.trade;

    const modalBody = (
        <dialog
            ref={dialogRef}
            open={typeof document === 'undefined' ? true : undefined}
            aria-modal="true"
            aria-labelledby="psi-opinion-modal-title"
            data-psi-opinion-modal="true"
            onCancel={(e) => {
                e.preventDefault();
                onClose();
            }}
            onClick={(e) => {
                if (e.target === dialogRef.current) onClose();
            }}
            className="fixed inset-0 z-[1200] m-0 h-screen max-h-none w-screen max-w-none bg-slate-950/70 p-2 backdrop-blur-sm sm:p-5"
        >
            <div className="mx-auto flex h-full max-h-[calc(100vh-16px)] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-slate-300 bg-white text-slate-900 shadow-2xl dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 sm:max-h-[calc(100vh-40px)]">
                {/* Header */}
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-700 dark:bg-slate-800/80">
                    <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-extrabold">
                            <span className={`rounded-full border px-2 py-0.5 ${STATUS_BADGE_CLASS[item.status]}`}>
                                {WORKER_SUGGESTION_STATUS_LABELS[item.status]}
                            </span>
                            {item.matchBasis === 'ai_precomputed' && (
                                <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-indigo-900 dark:bg-indigo-900/70 dark:text-indigo-100">
                                    AI 문맥 판별
                                </span>
                            )}
                            {item.urgency === 'immediate' && (
                                <span className="rounded-full bg-rose-100 px-2 py-0.5 text-rose-900 dark:bg-rose-900/70 dark:text-rose-100">
                                    긴급 현장확인
                                </span>
                            )}
                            <span className="rounded-full bg-slate-200/80 px-2 py-0.5 text-slate-800 dark:bg-slate-700 dark:text-slate-100">
                                {item.generation} · {item.category}
                            </span>
                            {item.clusterKey && (
                                <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-200">
                                    #{item.clusterKey.replace(/_/g, ' ')}
                                </span>
                            )}
                        </div>
                        <h3 id="psi-opinion-modal-title" className="text-base font-black sm:text-lg">
                            {displayName} · {displayTrade}
                            <span className="ml-2 text-xs font-bold text-slate-500 dark:text-slate-400">
                                {item.nationality} ({item.languageCode}) · {item.date} · {item.sourceLabel}
                            </span>
                        </h3>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                        <span className="mr-1 text-xs font-bold tabular-nums text-slate-500 dark:text-slate-400">
                            {index + 1} / {total}
                        </span>
                        <button
                            type="button"
                            disabled={!onPrev}
                            onClick={onPrev}
                            aria-label="이전 의견 보기"
                            className="min-h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-bold text-slate-800 disabled:opacity-40 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100"
                        >
                            ‹ 이전
                        </button>
                        <button
                            type="button"
                            disabled={!onNext}
                            onClick={onNext}
                            aria-label="다음 의견 보기"
                            className="min-h-9 rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-bold text-slate-800 disabled:opacity-40 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100"
                        >
                            다음 ›
                        </button>
                        <button
                            type="button"
                            onClick={onClose}
                            aria-label="원본·해석 팝업 닫기"
                            className="min-h-9 rounded-lg bg-slate-900 px-3 text-xs font-extrabold text-white hover:bg-slate-700 dark:bg-slate-100 dark:text-slate-900"
                        >
                            닫기
                        </button>
                    </div>
                </div>

                {/* Body: Left original scan, Right interpreted & Q&A comparison */}
                <div className="grid min-h-0 flex-1 grid-cols-1 overflow-y-auto lg:grid-cols-2 lg:overflow-hidden">
                    {/* Original image pane */}
                    <section className="flex min-h-[260px] flex-col border-b border-slate-200 bg-slate-100 dark:border-slate-700 dark:bg-slate-950 lg:min-h-0 lg:border-b-0 lg:border-r">
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white/90 px-3 py-2 text-xs dark:border-slate-700 dark:bg-slate-900/90">
                            <b className="text-slate-800 dark:text-slate-100">원본 수기 기록지</b>
                            {displayImage && (
                                <div className="flex flex-wrap items-center gap-1">
                                    <button
                                        type="button"
                                        onClick={() => setZoom(1)}
                                        className="rounded-md border border-slate-300 bg-white px-2 py-1 font-bold text-slate-700 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                                    >
                                        맞춤
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => setZoom((z) => Math.max(1, Number((z - 0.5).toFixed(1))))}
                                        aria-label="이미지 축소"
                                        className="rounded-md border border-slate-300 bg-white px-2 py-1 font-bold text-slate-700 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                                    >
                                        −
                                    </button>
                                    <span className="min-w-[40px] text-center font-bold tabular-nums text-slate-600 dark:text-slate-300">
                                        {Math.round(zoom * 100)}%
                                    </span>
                                    <button
                                        type="button"
                                        onClick={() => setZoom((z) => Math.min(3, Number((z + 0.5).toFixed(1))))}
                                        aria-label="이미지 확대"
                                        className="rounded-md border border-slate-300 bg-white px-2 py-1 font-bold text-slate-700 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200"
                                    >
                                        ＋
                                    </button>
                                    <button
                                        type="button"
                                        aria-pressed={highContrast}
                                        onClick={() => setHighContrast((v) => !v)}
                                        className={`rounded-md border px-2 py-1 font-bold ${
                                            highContrast
                                                ? 'border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-900'
                                                : 'border-slate-300 bg-white text-slate-700 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-200'
                                        }`}
                                    >
                                        글씨 진하게
                                    </button>
                                </div>
                            )}
                        </div>
                        <div className="flex-1 overflow-auto p-3">
                            {isMasked ? (
                                <div className="flex h-full min-h-[200px] items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white/80 p-6 text-center text-xs font-bold leading-6 text-slate-600 dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-300">
                                    비식별 모드에서는 실명·서명 보호를 위해 원본 스캔 이미지를 표시하지 않습니다.
                                </div>
                            ) : loadingSource ? (
                                <div className="flex h-full min-h-[200px] items-center justify-center text-xs font-bold text-slate-600 dark:text-slate-300">
                                    원본 기록지 이미지를 불러오는 중입니다…
                                </div>
                            ) : displayImage ? (
                                <div className="flex justify-center">
                                    <img
                                        src={displayImage}
                                        alt={`${displayName} 수기 원본 기록지`}
                                        draggable={false}
                                        style={{
                                            width: zoom === 1 ? '100%' : `${Math.round(zoom * 100)}%`,
                                            maxWidth: zoom === 1 ? '100%' : 'none',
                                            filter: highContrast ? 'contrast(1.45) brightness(0.96)' : undefined,
                                        }}
                                        className="rounded-lg border border-slate-300 bg-white shadow-sm dark:border-slate-700"
                                    />
                                </div>
                            ) : (
                                <div className="flex h-full min-h-[200px] flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-white/80 p-6 text-center text-xs font-bold leading-6 text-slate-600 dark:border-slate-700 dark:bg-slate-900/60 dark:text-slate-300">
                                    <p>
                                        {loadError
                                            ? '연결된 원본 파일에서 이미지를 읽지 못했습니다.'
                                            : '원본 스캔 이미지가 연결되어 있지 않습니다.'}
                                    </p>
                                    <p className="font-semibold text-slate-500 dark:text-slate-400">
                                        월별 원본 폴더 또는 JSON 파일을 먼저 불러오면 원본 기록지와 해석된 글을 한 화면에서 대조할 수 있습니다.
                                    </p>
                                </div>
                            )}
                        </div>
                    </section>

                    {/* Interpreted opinion & Q&A comparison pane */}
                    <section className="flex min-h-0 flex-col space-y-4 p-4 lg:overflow-y-auto">
                        {/* Extracted suggestion summary */}
                        <div className="space-y-2 rounded-xl border border-teal-300 bg-teal-50/70 p-3.5 dark:border-teal-700 dark:bg-teal-950/35">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <p className="text-xs font-black text-teal-900 dark:text-teal-200">
                                    추출된 근로자 의견 청취 (해석·요약)
                                </p>
                                {(onCategoryChange || onStatusChange) && (
                                    <div className="flex flex-wrap items-center gap-1.5">
                                        {onCategoryChange && (
                                            <select
                                                aria-label="팝업 제안 유형 변경"
                                                value={item.category}
                                                onChange={(e) => onCategoryChange(e.target.value as WorkerSuggestionCategory)}
                                                className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] font-bold text-slate-800 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100"
                                            >
                                                {WORKER_SUGGESTION_CATEGORIES.map((cat) => (
                                                    <option key={cat} value={cat}>{cat}</option>
                                                ))}
                                            </select>
                                        )}
                                        {onStatusChange && (
                                            <select
                                                aria-label="팝업 처리 상태 변경"
                                                value={item.status}
                                                onChange={(e) => onStatusChange(e.target.value as WorkerSuggestionStatus)}
                                                className="rounded-lg border border-teal-500 bg-white px-2 py-1 text-[11px] font-extrabold text-teal-950 dark:border-teal-500 dark:bg-slate-800 dark:text-teal-100"
                                            >
                                                {WORKER_SUGGESTION_STATUS_OPTIONS.map((opt) => (
                                                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                                                ))}
                                            </select>
                                        )}
                                    </div>
                                )}
                            </div>
                            <p className="text-sm font-black leading-6 text-slate-900 dark:text-white">
                                {item.opinionText}
                            </p>
                            {item.originalText && item.originalText !== item.opinionText && (
                                <p className="rounded-lg bg-white/85 px-2.5 py-1.5 text-xs font-semibold leading-5 text-slate-700 dark:bg-slate-900/70 dark:text-slate-200">
                                    <b className="mr-1.5 text-slate-500 dark:text-slate-400">원문 발췌:</b>
                                    {item.originalText}
                                </p>
                            )}
                            {item.replyNote && (
                                <p className="text-xs font-bold text-teal-800 dark:text-teal-200">
                                    조치·회신: {item.replyNote} ({item.owner || '담당자 미지정'})
                                </p>
                            )}
                        </div>

                        {/* Pre-populated native-language coaching (*_native) */}
                        {hasNativeBlock && (
                            <div
                                data-psi-opinion-native="true"
                                className="space-y-1.5 rounded-xl border border-indigo-200 bg-indigo-50/65 p-3 text-xs dark:border-indigo-800 dark:bg-indigo-950/35"
                            >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                    <p className="font-black text-indigo-950 dark:text-indigo-100">
                                        근로자 모국어 전달 문구 ({String(nativeMeta?.targetLang || item.languageCode || '').toUpperCase()})
                                    </p>
                                    <div className="flex flex-wrap items-center gap-1">
                                        {hasMinorityScriptAlert && (
                                            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-extrabold text-amber-900 dark:bg-amber-900/70 dark:text-amber-100">
                                                소수민족/라틴 문자 감지 · 별도 통역 확인 권장
                                            </span>
                                        )}
                                        {nativeMeta?.reviewStatus && (
                                            <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-bold text-indigo-800 dark:bg-slate-900 dark:text-indigo-200">
                                                {nativeMeta.reviewStatus === 'native_verified'
                                                    ? '원어민 확정'
                                                    : nativeMeta.reviewStatus === 'cross_audited'
                                                        ? '교차검수 완료'
                                                        : nativeMeta.reviewStatus === 'pre_verified'
                                                            ? '사전 검증'
                                                            : '원어민 확인 권장'}
                                            </span>
                                        )}
                                    </div>
                                </div>
                                {nativeImprovement && (
                                    <p className="font-bold leading-5 text-slate-900 dark:text-white">{nativeImprovement}</p>
                                )}
                                {nativeCoaching && nativeCoaching !== nativeImprovement && (
                                    <p className="font-semibold leading-5 text-slate-700 dark:text-slate-200">{nativeCoaching}</p>
                                )}
                                {!nativeImprovement && nativeInsight && (
                                    <p className="font-semibold leading-5 text-slate-700 dark:text-slate-200">{nativeInsight}</p>
                                )}
                            </div>
                        )}

                        {/* 3rd-gen separated request vs personal pledge */}
                        {(q4SiteRequest || q4PersonalAction) && (
                            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                {q4SiteRequest && (
                                    <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-3 text-xs dark:border-sky-800 dark:bg-sky-950/30">
                                        <p className="font-black text-sky-900 dark:text-sky-200">현장 개선 요청란</p>
                                        <p className="mt-1 font-semibold leading-5 text-slate-800 dark:text-slate-100">{q4SiteRequest}</p>
                                    </div>
                                )}
                                {q4PersonalAction && (
                                    <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 text-xs dark:border-emerald-800 dark:bg-emerald-950/30">
                                        <p className="font-black text-emerald-900 dark:text-emerald-200">개인 실천 다짐 (분리)</p>
                                        <p className="mt-1 font-semibold leading-5 text-slate-800 dark:text-slate-100">{q4PersonalAction}</p>
                                    </div>
                                )}
                            </div>
                        )}

                        {/* Full Q&A original vs translated comparison */}
                        <div className="space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <h4 className="text-xs font-black text-slate-800 dark:text-slate-100">
                                    문항별 원문 · 해석된 글 전체 대조
                                </h4>
                                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                                    {displayAnswers.length > 0 ? `총 ${displayAnswers.length}개 문항` : '문항 기록 없음'}
                                </span>
                            </div>
                            {displayAnswers.length > 0 ? (
                                <div className="space-y-2">
                                    {displayAnswers.map(([qNum, rawText, koText], idx) => {
                                        const isHighlighted = isOpinionSourceRow(qNum, rawText, koText, item);
                                        const isBlank = !rawText && !koText;
                                        return (
                                            <article
                                                key={`${qNum}-${idx}`}
                                                className={`rounded-xl border p-3 text-xs ${
                                                    isHighlighted
                                                        ? 'border-teal-400 bg-teal-50/50 ring-1 ring-teal-300 dark:border-teal-600 dark:bg-teal-950/30'
                                                        : 'border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-800/50'
                                                }`}
                                            >
                                                <div className="mb-1.5 flex items-center gap-2">
                                                    <span className="rounded-md bg-slate-900 px-2 py-0.5 text-[11px] font-black text-white dark:bg-slate-100 dark:text-slate-900">
                                                        {qNum}번
                                                    </span>
                                                    {isHighlighted && (
                                                        <span className="rounded-full bg-teal-200 px-2 py-0.5 text-[10px] font-black text-teal-950 dark:bg-teal-800 dark:text-teal-50">
                                                            의견 출처
                                                        </span>
                                                    )}
                                                    {isBlank && (
                                                        <span className="text-[11px] font-semibold text-slate-400">
                                                            미기재 (공백 제출)
                                                        </span>
                                                    )}
                                                </div>
                                                {!isBlank && (
                                                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                                                        <div className="rounded-lg bg-slate-50 p-2 dark:bg-slate-900/70">
                                                            <p className="text-[10px] font-bold text-slate-500 dark:text-slate-400">원문 (수기 판독)</p>
                                                            <p className="mt-0.5 whitespace-pre-wrap break-words font-semibold leading-5 text-slate-800 dark:text-slate-100">
                                                                {rawText || '미기재'}
                                                            </p>
                                                        </div>
                                                        <div className="rounded-lg bg-sky-50/70 p-2 dark:bg-sky-950/35">
                                                            <p className="text-[10px] font-bold text-sky-700 dark:text-sky-300">해석된 글 (한국어)</p>
                                                            <p className="mt-0.5 whitespace-pre-wrap break-words font-bold leading-5 text-slate-900 dark:text-white">
                                                                {koText || rawText || '미기재'}
                                                            </p>
                                                        </div>
                                                    </div>
                                                )}
                                            </article>
                                        );
                                    })}
                                </div>
                            ) : (
                                <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 text-xs font-semibold text-slate-600 dark:border-slate-700 dark:bg-slate-800/40 dark:text-slate-300">
                                    상세 문항별 판독 데이터가 아직 연결되지 않았습니다. 위 요약 문구와 원문 발췌를 기준으로 확인해 주세요.
                                </div>
                            )}
                        </div>
                    </section>
                </div>
            </div>
        </dialog>
    );

    return typeof document !== 'undefined' ? createPortal(modalBody, document.body) : modalBody;
};
