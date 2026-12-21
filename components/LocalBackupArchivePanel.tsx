import React, { useEffect, useRef, useState } from 'react';
import { readArchivedRecord, type ArchiveDirectory, type ArchiveEntry, type LocalArchiveIndex } from '../utils/localBackupArchive';
import { createEncryptedLocalArchive, openProtectedLocalArchive, validateArchivePassword, verifyLocalArchiveRestore } from '../utils/encryptedLocalBackupArchive';
import { formatBackupFileSize } from '../utils/backupTransferEngine';
import type { WorkerRecord } from '../types';

type PickerWindow = Window & { showDirectoryPicker?: (options: { mode: 'read' | 'readwrite' }) => Promise<ArchiveDirectory> };

export default function LocalBackupArchivePanel({ onResume, workingRecords = [], defaultOpen = false }: {
    onResume?: (record: Record<string, unknown>) => Promise<{ message: string; id?: string }>;
    workingRecords?: WorkerRecord[];
    defaultOpen?: boolean;
}) {
    const [source, setSource] = useState<File>();
    const [isDragging, setIsDragging] = useState(false);
    const [index, setIndex] = useState<LocalArchiveIndex>();
    const [query, setQuery] = useState('');
    const [page, setPage] = useState(0);
    const [busy, setBusy] = useState(false);
    const [progressCount, setProgressCount] = useState(0);
    const [progressTotal, setProgressTotal] = useState(0);
    const [password, setPassword] = useState('');
    const [confirmation, setConfirmation] = useState('');
    const [showPasswords, setShowPasswords] = useState(false);
    const [encrypted, setEncrypted] = useState(false);
    const [status, setStatus] = useState('원본 JSON은 그대로 보존됩니다. 운영 기록에는 합산하지 않습니다.');
    const [statusTone, setStatusTone] = useState<'neutral' | 'success' | 'warning' | 'error'>('neutral');
    const [record, setRecord] = useState<Record<string, unknown>>();
    const [showImage, setShowImage] = useState(false);
    const [resumedId, setResumedId] = useState<string>();
    const folder = useRef<ArchiveDirectory>();
    const controller = useRef<AbortController>();
    const alive = useRef(true);
    const working = useRef(false);

    useEffect(() => {
        alive.current = true;
        return () => {
            alive.current = false;
            controller.current?.abort();
            folder.current = undefined;
        };
    }, []);

    const clearArchive = () => {
        folder.current = undefined;
        setIndex(undefined);
        setRecord(undefined);
        setShowImage(false);
        setResumedId(undefined);
        setQuery('');
        setPage(0);
        setEncrypted(false);
    };

    const setStatusWithTone = (message: string, tone: 'neutral' | 'success' | 'warning' | 'error' = 'neutral') => {
        setStatus(message);
        setStatusTone(tone);
    };

    const execute = async (action: () => Promise<void>, keepRecord = false, clearPasswordsAfter = true) => {
        if (working.current) return;
        working.current = true;
        setBusy(true);
        setProgressCount(0);
        setProgressTotal(0);
        if (!keepRecord) {
            setRecord(undefined);
            setShowImage(false);
            setResumedId(undefined);
        }
        try {
            await action();
        } catch (error) {
            if (alive.current) {
                if (error instanceof DOMException && error.name === 'AbortError') {
                    setStatusWithTone('취소했습니다. 원본은 유지됩니다. index.json이 없는 생성 폴더는 미완료입니다.', 'warning');
                } else {
                    setStatusWithTone(`처리 중단: ${error instanceof Error ? error.message : '저장 권한과 공간을 확인해 주세요.'}`, 'error');
                }
            }
        } finally {
            working.current = false;
            if (alive.current) {
                setBusy(false);
                setProgressCount(0);
                setProgressTotal(0);
                if (clearPasswordsAfter) {
                    setPassword('');
                    setConfirmation('');
                }
            }
        }
    };

    const pick = async (mode: 'read' | 'readwrite') => {
        const picker = (window as PickerWindow).showDirectoryPicker;
        if (!picker) throw new Error('PC 보관함은 폴더 접근을 지원하는 데스크톱 Chrome/Edge에서 사용해 주세요.');
        return picker.call(window, { mode });
    };

    const createFromSource = async (input: Blob) => {
        validateArchivePassword(password);
        if (password !== confirmation) throw new Error('백업 비밀번호와 확인 입력이 다릅니다.');
        const cancellation = new AbortController();
        controller.current = cancellation;
        const parent = await pick('readwrite');
        if (!alive.current || cancellation.signal.aborted) throw new DOMException('취소되었습니다.', 'AbortError');
        clearArchive();
        const name = `PSI-보관-${new Date().toISOString().slice(0, 10)}-${crypto.randomUUID()}`;
        const target = await parent.getDirectoryHandle(name, { create: true });
        if (!alive.current || cancellation.signal.aborted) throw new DOMException('취소되었습니다.', 'AbortError');
        setStatusWithTone('기록별로 암호화하여 PC에 저장합니다. 원본 이미지는 제외하지 않습니다.', 'neutral');
        const opened = await createEncryptedLocalArchive(input, target, password, cancellation.signal, (count) => {
            if (alive.current) {
                setProgressCount(count);
                setStatusWithTone(`${count}건 저장·대조 중 · 완료 판정 전에는 원본을 삭제하지 마세요.`, 'neutral');
            }
        });
        if (!alive.current) return;
        const result = opened.index;
        folder.current = opened.directory;
        setIndex(result);
        setEncrypted(true);
        setPage(0);
        setQuery('');
        setStatusWithTone(`${result.records}건 보관 완료 · ${name} 폴더 전체를 함께 보관하세요. 원문 검증은 OCR 정확도 인증이 아닙니다.`, 'success');
    };

    const create = () => {
        if (!source) return;
        try {
            validateArchivePassword(password);
        } catch (error) {
            setStatusWithTone(error instanceof Error ? error.message : '비밀번호를 확인해 주세요.', 'warning');
            return;
        }
        if (password !== confirmation) {
            setStatusWithTone('백업 비밀번호와 확인 입력이 다릅니다. 입력값은 유지되니 확인 칸만 수정해 주세요.', 'warning');
            return;
        }
        void execute(async () => {
            await createFromSource(source);
        });
    };

    const open = () => execute(async () => {
        const target = await pick('read');
        if (!alive.current) return;
        clearArchive();
        const opened = await openProtectedLocalArchive(target, password);
        if (!alive.current) return;
        const result = opened.index;
        folder.current = opened.directory;
        setIndex(result);
        setEncrypted(opened.encrypted);
        setPage(0);
        setQuery('');
        setStatusWithTone(`${result.records}건 목록을 연결했습니다. 각 기록은 열 때 해시를 확인합니다.`, 'success');
    });

    const verify = () => execute(async () => {
        if (!folder.current || !index) return;
        controller.current = new AbortController();
        setProgressTotal(index.records);
        const result = await verifyLocalArchiveRestore(folder.current, index, controller.current.signal, (count) => {
            if (alive.current) {
                setProgressCount(count);
                setStatusWithTone(`${count} / ${index.records}건 복원 가능 여부 확인 중`, 'neutral');
            }
        });
        if (alive.current) {
            setStatusWithTone(`${result.records}건 전체 원문과 출처 정보 읽기·무결성 확인 완료. 운영 기록은 변경하지 않았습니다.`, 'success');
        }
    });

    const inspect = (entry: ArchiveEntry) => execute(async () => {
        if (!folder.current) return;
        const result = await readArchivedRecord(folder.current, entry);
        if (alive.current) {
            setRecord(result);
            setStatusWithTone('선택한 1건의 해시 대조 완료 · 원점수·원등급·날짜를 변경하지 않은 보관 원문입니다.', 'success');
        }
    }, false, false);

    const matches = index?.entries.filter((entry) => `${entry.name} ${entry.date}`.includes(query)) ?? [];
    const workingRecord = record ? workingRecords.find((item) => item.id === (resumedId || record.id)) : undefined;

    const resume = () => execute(async () => {
        if (!record || !onResume) return;
        const result = await onResume(record);
        if (alive.current) {
            setStatusWithTone(result.message, result.id ? 'success' : 'warning');
            setResumedId(result.id);
        }
    }, true, false);

    const saveWork = () => {
        if (!workingRecord) return;
        try {
            validateArchivePassword(password);
        } catch (error) {
            setStatusWithTone(error instanceof Error ? error.message : '비밀번호를 확인해 주세요.', 'warning');
            return;
        }
        if (password !== confirmation) {
            setStatusWithTone('백업 비밀번호와 확인 입력이 다릅니다. 입력값은 유지되니 확인 칸만 수정해 주세요.', 'warning');
            return;
        }
        void execute(async () => {
            const savedAt = new Date().toISOString();
            const blob = new Blob([JSON.stringify({ schemaVersion: 'psi-backup/v2', product: 'NEW-PSI', scope: 'work-resume-copy', exportedAt: savedAt, records: [workingRecord] })], { type: 'application/json' });
            if (blob.size >= 32 * 1024 * 1024) throw new Error('작업본이 32MiB 이상입니다. 대용량 보관 경로를 사용해 주세요.');
            await createFromSource(blob);
        }, true);
    };

    const rawImage = record?.originalImage ?? record?.imageBase64;
    const image = typeof rawImage === 'string' && /^data:image\/(png|jpeg);base64,/i.test(rawImage) ? rawImage : undefined;

    const passwordLengthOk = password.trim().length >= 12 && password.length <= 1024;
    const passwordMatchOk = confirmation.length > 0 && password === confirmation;
    const totalPages = Math.max(1, Math.ceil(matches.length / 20));
    const hasDirectoryPicker = typeof window !== 'undefined' && typeof (window as PickerWindow).showDirectoryPicker === 'function';

    const statusBoxClass = statusTone === 'success'
        ? 'border-emerald-400/40 bg-emerald-950/60 text-emerald-100'
        : statusTone === 'warning'
            ? 'border-amber-400/40 bg-amber-950/60 text-amber-100'
            : statusTone === 'error'
                ? 'border-rose-400/40 bg-rose-950/60 text-rose-100'
                : 'border-slate-700 bg-slate-900/90 text-slate-200';

    const handleDrop = (event: React.DragEvent<HTMLLabelElement>) => {
        event.preventDefault();
        setIsDragging(false);
        if (busy) return;
        const dropped = event.dataTransfer.files?.[0];
        if (dropped) {
            setSource(dropped);
            setStatusWithTone(`파일 선택됨: ${dropped.name} (${formatBackupFileSize(dropped.size)})`, 'neutral');
        }
    };

    return (
        <details open={defaultOpen || undefined} className="rounded-2xl border border-sky-400/35 bg-slate-950 p-4 sm:p-5 text-slate-100 shadow-lg">
            <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 text-sm font-black text-white">
                <span className="flex items-center gap-2">
                    <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-sky-500/20 text-sky-300" aria-hidden="true">
                        <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" /></svg>
                    </span>
                    <span>PC 저메모리 보관함 · 원본 보존</span>
                </span>
                <span className="rounded-full border border-sky-400/30 bg-sky-500/15 px-2.5 py-0.5 text-[11px] font-bold text-sky-200">AES-256-GCM 로컬 암호화</span>
            </summary>

            <div className="mt-4 space-y-4 text-sm leading-relaxed">
                <div className="rounded-xl border border-white/10 bg-white/5 px-3.5 py-3 text-xs leading-5 text-slate-200">
                    <p>목록만 읽고 원문은 1건씩 엽니다. 작업 이어하기를 선택한 기록만 운영 목록으로 가져옵니다. 보관함 조회·작업 재개는 유료 OCR을 실행하지 않습니다.</p>
                    <p className="mt-1.5 text-amber-200">새 보관함은 이름·날짜 목록과 원본을 함께 암호화합니다. 폴더 전체를 보관하고 비밀번호는 별도로 안전하게 보관하세요. 비밀번호를 잊으면 복원할 수 없습니다. 기존 평문 백업은 자동으로 암호화되지 않습니다.</p>
                    {!hasDirectoryPicker && (
                        <p className="mt-1.5 rounded-lg border border-amber-400/30 bg-amber-950/40 px-2.5 py-1.5 text-amber-100">
                            현재 브라우저는 폴더 직접 접근을 지원하지 않을 수 있습니다. 데스크톱 Chrome 또는 Edge 사용을 권장합니다.
                        </p>
                    )}
                </div>

                <div className="grid gap-4 lg:grid-cols-2">
                    <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/70 p-3.5">
                        <p className="text-xs font-black text-sky-300">1단계 · 원본 백업 파일 선택</p>
                        <label
                            onDragOver={(event) => { event.preventDefault(); if (!busy) setIsDragging(true); }}
                            onDragLeave={() => setIsDragging(false)}
                            onDrop={handleDrop}
                            className={`block cursor-pointer rounded-xl border-2 border-dashed p-3.5 transition-colors ${isDragging ? 'border-sky-400 bg-sky-950/40' : source ? 'border-emerald-400/50 bg-emerald-950/20' : 'border-slate-600 bg-slate-950/60 hover:border-sky-400/60'}`}
                        >
                            <span className="block text-xs font-bold text-slate-100">보관할 월별 JSON</span>
                            <span className="mt-1 block text-[11px] text-slate-300">
                                {source ? `${source.name} · ${formatBackupFileSize(source.size)}` : '클릭하거나 JSON 파일을 이 영역으로 끌어다 놓으세요.'}
                            </span>
                            <input
                                type="file"
                                accept=".json"
                                disabled={busy}
                                onChange={(event) => {
                                    const picked = event.target.files?.[0];
                                    setSource(picked);
                                    if (picked) {
                                        setStatusWithTone(`파일 선택됨: ${picked.name} (${formatBackupFileSize(picked.size)})`, 'neutral');
                                    }
                                }}
                                className="mt-2 block w-full text-xs text-slate-300 file:mr-3 file:rounded-lg file:border-0 file:bg-sky-700 file:px-3 file:py-1.5 file:text-xs file:font-bold file:text-white hover:file:bg-sky-600 disabled:opacity-50"
                            />
                        </label>
                    </div>

                    <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-900/70 p-3.5">
                        <div className="flex items-center justify-between gap-2">
                            <p className="text-xs font-black text-sky-300">2단계 · 암호화 비밀번호</p>
                            <button
                                type="button"
                                onClick={() => setShowPasswords((value) => !value)}
                                className="text-[11px] font-bold text-slate-300 underline-offset-2 hover:text-white hover:underline"
                            >
                                {showPasswords ? '숨기기' : '표시'}
                            </button>
                        </div>

                        <label className="block text-xs font-bold text-slate-200">
                            백업 비밀번호 (12자 이상)
                            <input
                                type={showPasswords ? 'text' : 'password'}
                                autoComplete="off"
                                value={password}
                                disabled={busy}
                                onChange={(event) => setPassword(event.target.value)}
                                placeholder="12자 이상 안전한 비밀번호 입력"
                                className="mt-1 block w-full rounded-lg border border-slate-600 bg-slate-950 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
                            />
                        </label>

                        <label className="block text-xs font-bold text-slate-200">
                            새 보관함 비밀번호 확인
                            <input
                                type={showPasswords ? 'text' : 'password'}
                                autoComplete="off"
                                value={confirmation}
                                disabled={busy}
                                onChange={(event) => setConfirmation(event.target.value)}
                                placeholder="새로 만들 때만 위와 동일하게 입력"
                                className="mt-1 block w-full rounded-lg border border-slate-600 bg-slate-950 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
                            />
                        </label>

                        <div className="flex flex-wrap gap-1.5 text-[11px] font-bold">
                            <span className={`rounded-full border px-2 py-0.5 ${passwordLengthOk ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-200' : 'border-slate-700 bg-slate-800 text-slate-400'}`}>
                                {passwordLengthOk ? '✓' : '·'} 12자 이상
                            </span>
                            <span className={`rounded-full border px-2 py-0.5 ${passwordMatchOk ? 'border-emerald-400/50 bg-emerald-500/20 text-emerald-200' : 'border-slate-700 bg-slate-800 text-slate-400'}`}>
                                {passwordMatchOk ? '✓' : '·'} 확인 일치
                            </span>
                        </div>
                        <p className="text-[11px] leading-4 text-slate-400">기존 암호화 보관함을 열 때는 비밀번호만 입력하세요. 기존 평문 보관함은 비밀번호 없이 열 수 있습니다. 수정본을 새로 보관할 때는 두 칸을 다시 입력하세요.</p>
                    </div>
                </div>

                <div className="flex flex-wrap gap-2">
                    <button
                        type="button"
                        disabled={busy || !source}
                        onClick={() => create()}
                        className="min-h-[42px] rounded-xl bg-sky-600 px-4 py-2 text-sm font-black text-white shadow transition-colors hover:bg-sky-500 disabled:cursor-not-allowed disabled:opacity-45"
                    >
                        새 암호화 PC 보관함 만들기
                    </button>
                    <button
                        type="button"
                        disabled={busy}
                        onClick={() => void open()}
                        className="min-h-[42px] rounded-xl border border-slate-600 bg-slate-800 px-4 py-2 text-sm font-bold text-white transition-colors hover:bg-slate-700 disabled:opacity-45"
                    >
                        보관 폴더 열기
                    </button>
                    {busy && (
                        <button
                            type="button"
                            onClick={() => controller.current?.abort()}
                            className="min-h-[42px] rounded-xl bg-rose-700 px-4 py-2 text-sm font-bold text-white transition-colors hover:bg-rose-600"
                        >
                            진행 중인 생성·검증 취소
                        </button>
                    )}
                </div>

                {busy && (
                    <div className="space-y-1.5" aria-hidden="true">
                        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
                            <div
                                className={`h-full rounded-full bg-gradient-to-r from-sky-500 to-emerald-400 transition-all duration-200 ${progressTotal > 0 ? '' : 'animate-pulse'}`}
                                style={{ width: progressTotal > 0 ? `${Math.min(100, Math.round((progressCount / progressTotal) * 100))}%` : '45%' }}
                            />
                        </div>
                        {progressCount > 0 && (
                            <p className="text-right text-[11px] font-bold text-sky-300 tabular-nums">
                                {progressTotal > 0 ? `${progressCount} / ${progressTotal}건 (${Math.round((progressCount / progressTotal) * 100)}%)` : `${progressCount}건 처리 중`}
                            </p>
                        )}
                    </div>
                )}

                <p role="status" aria-live="polite" className={`rounded-xl border px-3.5 py-2.5 text-xs font-bold leading-5 ${statusBoxClass}`}>
                    {status}
                </p>

                {index && (
                    <div className="space-y-3 rounded-2xl border border-slate-700 bg-slate-900/75 p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <p className={`rounded-full border px-3 py-1 text-xs font-black ${encrypted ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200' : 'border-amber-400/40 bg-amber-500/15 text-amber-200'}`}>
                                {encrypted ? '암호화 보관함 열림 · 사용 후 잠가 주세요.' : '기존 평문 보관함 · 암호화 보호 없음'}
                            </p>
                            <div className="flex flex-wrap gap-2">
                                <button type="button" disabled={busy} onClick={() => void verify()} className="min-h-[38px] rounded-lg bg-emerald-700 px-3.5 py-1.5 text-xs font-black text-white hover:bg-emerald-600 disabled:opacity-50">전체 복원 검증</button>
                                <button type="button" disabled={busy} onClick={() => { clearArchive(); setPassword(''); setConfirmation(''); setStatusWithTone('보관함을 닫았습니다. 다시 열려면 폴더와 비밀번호를 확인해 주세요.', 'neutral'); }} className="min-h-[38px] rounded-lg border border-slate-600 bg-slate-800 px-3.5 py-1.5 text-xs font-bold text-slate-100 hover:bg-slate-700 disabled:opacity-50">보관함 잠그기</button>
                            </div>
                        </div>

                        <label className="block text-xs font-bold text-slate-300">
                            이름·날짜 검색
                            <input
                                value={query}
                                onChange={(event) => { setQuery(event.target.value); setPage(0); }}
                                placeholder="예: 홍길동 또는 2025-11"
                                className="mt-1 block w-full rounded-lg border border-slate-600 bg-slate-950 px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
                            />
                        </label>

                        <p className="text-xs font-bold text-slate-300">{matches.length}건 · 한 화면 20건 · 이 목록은 운영 통계와 별도입니다.</p>

                        <ul className="space-y-1.5">
                            {matches.slice(page * 20, page * 20 + 20).map((entry) => (
                                <li key={entry.file}>
                                    <button
                                        type="button"
                                        disabled={busy}
                                        onClick={() => void inspect(entry)}
                                        className="flex w-full items-center justify-between gap-2 rounded-xl border border-slate-700 bg-slate-950/70 px-3.5 py-2.5 text-left text-xs font-bold text-slate-100 transition-colors hover:border-sky-400/60 hover:bg-slate-800/80 disabled:opacity-50"
                                    >
                                        <span className="truncate">{entry.name || '이름 미기재'} · {entry.date || '날짜 미기재'} · 원문 열기</span>
                                        <span className="shrink-0 text-[11px] font-black text-sky-300">→</span>
                                    </button>
                                </li>
                            ))}
                        </ul>

                        <div className="flex items-center justify-center gap-3 pt-1 text-xs font-bold">
                            <button type="button" disabled={page === 0} onClick={() => setPage((value) => value - 1)} className="rounded-lg border border-slate-600 bg-slate-800 px-3 py-1.5 text-slate-100 hover:bg-slate-700 disabled:opacity-40">이전</button>
                            <span className="tabular-nums text-slate-300">{page + 1} / {totalPages}</span>
                            <button type="button" disabled={(page + 1) * 20 >= matches.length} onClick={() => setPage((value) => value + 1)} className="rounded-lg border border-slate-600 bg-slate-800 px-3 py-1.5 text-slate-100 hover:bg-slate-700 disabled:opacity-40">다음</button>
                        </div>
                    </div>
                )}

                {record && (
                    <section aria-label="선택한 보관 원문" className="space-y-3 rounded-2xl border border-sky-400/40 bg-slate-900/90 p-4">
                        <div className="flex flex-wrap gap-2">
                            {onResume && (
                                <button type="button" disabled={busy} onClick={() => void resume()} className="min-h-[38px] rounded-xl bg-sky-600 px-3.5 py-2 text-xs font-black text-white hover:bg-sky-500 disabled:opacity-50">이 기록 작업 이어하기</button>
                            )}
                            <button type="button" disabled={busy || !workingRecord} onClick={() => saveWork()} className="min-h-[38px] rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-black text-white hover:bg-emerald-600 disabled:opacity-45">수정본 암호화 보관 (1건)</button>
                            <button type="button" onClick={() => { setRecord(undefined); setShowImage(false); }} className="min-h-[38px] rounded-xl border border-slate-600 bg-slate-800 px-3.5 py-2 text-xs font-bold text-slate-100 hover:bg-slate-700">원문 닫기 · 메모리 해제</button>
                        </div>
                        <p className="text-xs text-slate-300">같은 ID의 작업본이 있으면 현재 작업본을 엽니다. 수정 후 편집창에서 저장하고 새 백업을 만드세요. 원래 보관함은 수정되지 않습니다.</p>
                        <div className="rounded-lg border border-slate-700 bg-slate-950/70 px-3 py-2 text-xs font-black text-sky-200">
                            원점수: {String(record.safetyScore ?? '없음')} · 원등급: {String(record.safetyLevel ?? '없음')}
                        </div>
                        <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-words rounded-xl border border-slate-800 bg-slate-950 p-3 font-sans text-xs leading-5 text-slate-100">
                            {typeof record.fullText === 'string' ? record.fullText : '원문 텍스트 없음'}
                        </pre>
                        {image ? (
                            <div className="space-y-2">
                                <button
                                    type="button"
                                    onClick={() => setShowImage((value) => !value)}
                                    className="rounded-lg border border-sky-400/40 bg-sky-500/15 px-3 py-1.5 text-xs font-bold text-sky-200 hover:bg-sky-500/25"
                                >
                                    {showImage ? '이미지 닫기' : '원본 이미지 1장 보기'}
                                </button>
                                {showImage && (
                                    <div className="overflow-hidden rounded-xl border border-slate-700 bg-black/40 p-2">
                                        <img src={image} alt="선택한 보관 기록의 원본 문서" className="mx-auto max-h-96 w-full rounded-lg object-contain" />
                                    </div>
                                )}
                            </div>
                        ) : (
                            <p className="text-xs text-slate-400">이미지는 원본 JSON에 그대로 보관됩니다. 이 형식의 미리보기는 지원하지 않습니다.</p>
                        )}
                    </section>
                )}
            </div>
        </details>
    );
}
