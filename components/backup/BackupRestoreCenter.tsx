import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Page, SafetyCheckRecord, WorkerRecord } from '../../types';
import { registerMonthlyArchiveReceipt } from '../../services/archiveManifestService';
import {
    BACKUP_HARD_FILE_LIMIT_BYTES,
    BACKUP_LARGE_FILE_WARNING_BYTES,
    BACKUP_STREAMING_RECOVERY_THRESHOLD_BYTES,
} from '../../utils/backupDataQuality';
import {
    estimateBrowserStorageHealth,
    exportBackupRecordsToFile,
    formatBackupFileSize,
    inspectBackupFileForRestore,
    type BackupRestoreInspectionResult,
    type BackupTransferProgress,
    type BrowserStorageHealth,
} from '../../utils/backupTransferEngine';
import { extractMessage } from '../../utils/errorUtils';
import {
    buildWorkerMonthlyContinuitySummaries,
    getMonthlyArchiveRecordMonth,
    loadMonthlyArchiveRegistry,
    PSI_MONTHLY_ARCHIVE_UPDATED_EVENT,
    saveMonthlyArchiveRegistryEntry,
} from '../../utils/monthlyArchive';
import { emitPsiToast } from '../../utils/psiToast';
import { requestPsiConfirm } from '../../utils/psiConfirm';
import { collectWorkspaceSnapshot, restoreWorkspaceSnapshot } from '../../utils/workspaceBackupSnapshot';
import LocalBackupArchivePanel from '../LocalBackupArchivePanel';

export type BackupCenterTab = 'export' | 'restore' | 'archive';

export interface BackupRestoreCenterProps {
    workerRecords: WorkerRecord[];
    safetyCheckRecords?: SafetyCheckRecord[];
    onImport?: (records: WorkerRecord[]) => Promise<WorkerRecord[]>;
    onRollbackRecords?: (removeIds: string[], restorePrevious: WorkerRecord[]) => Promise<void>;
    onRestoreSafetyChecks?: (records: SafetyCheckRecord[]) => Promise<number>;
    onNavigateToPage?: (page: Page) => void;
    onResumeArchiveRecord?: (source: Record<string, unknown>) => Promise<{ message: string; id?: string }>;
    defaultTab?: BackupCenterTab;
    compact?: boolean;
    onAfterRestore?: (firstRecord?: WorkerRecord) => void;
}

interface CommitSummary {
    fileName: string;
    newCount: number;
    updatedCount: number;
    protectedLocalCount: number;
    excludedCount: number;
    totalAfter: number;
    restoredSettings: boolean;
    restoredSafetyChecks: number;
    restoredOperationalKeys: number;
    archiveReceiptNote?: string;
    firstRecord?: WorkerRecord;
}

interface BatchQueueItem {
    id: string;
    file: File;
    status: 'pending' | 'inspecting' | 'ready' | 'blocked' | 'restoring' | 'done' | 'error';
    newCount?: number;
    updateCount?: number;
    protectedLocalCount?: number;
    message?: string;
}

interface BatchRollbackSnapshot {
    fileCount: number;
    addedIds: string[];
    previousOverwritten: WorkerRecord[];
}

const prepareRecordsForBatchImport = (
    records: WorkerRecord[],
    lightweightStatsMode: boolean,
): WorkerRecord[] => {
    if (!lightweightStatsMode) return records;
    return records.map((record) => {
        const rawImage = typeof record.originalImage === 'string' ? record.originalImage : '';
        if (rawImage.length <= 2048) return record;
        const prevMeta = (record as unknown as { psiBigDataMeta?: Record<string, unknown> }).psiBigDataMeta;
        return {
            ...record,
            originalImage: '',
            psiBigDataMeta: {
                ...(prevMeta || {}),
                imageOmittedForLightweightStats: true,
            },
        } as WorkerRecord;
    });
};

export const BackupRestoreCenter: React.FC<BackupRestoreCenterProps> = ({
    workerRecords,
    safetyCheckRecords = [],
    onImport,
    onRollbackRecords,
    onRestoreSafetyChecks,
    onNavigateToPage,
    onResumeArchiveRecord,
    defaultTab = 'export',
    compact = false,
    onAfterRestore,
}) => {
    const [activeTab, setActiveTab] = useState<BackupCenterTab>(defaultTab);
    const [storageHealth, setStorageHealth] = useState<BrowserStorageHealth>({
        supported: false,
        usageBytes: 0,
        quotaBytes: 0,
        usagePercent: 0,
    });
    const [monthlyRegistry, setMonthlyRegistry] = useState(loadMonthlyArchiveRegistry);

    // Export state
    const [includeWorkspaceSnapshot, setIncludeWorkspaceSnapshot] = useState(true);
    const [selectedMonth, setSelectedMonth] = useState('');
    const [isExporting, setIsExporting] = useState(false);
    const [exportProgress, setExportProgress] = useState<BackupTransferProgress | null>(null);
    const [exportBanner, setExportBanner] = useState<{ tone: 'success' | 'warning' | 'error'; title: string; detail: string; fileName?: string } | null>(null);
    const exportBusyRef = useRef(false);

    // Restore state
    const fileInputRef = useRef<HTMLInputElement>(null);
    const [isDragging, setIsDragging] = useState(false);
    const [selectedFile, setSelectedFile] = useState<File | null>(null);
    const [isInspecting, setIsInspecting] = useState(false);
    const [isCommitting, setIsCommitting] = useState(false);
    const [restoreProgress, setRestoreProgress] = useState<BackupTransferProgress | null>(null);
    const [inspection, setInspection] = useState<BackupRestoreInspectionResult | null>(null);
    const [restoreSettingsOption, setRestoreSettingsOption] = useState(true);
    const [restoreOperationalOption, setRestoreOperationalOption] = useState(true);
    const [restoreSafetyChecksOption, setRestoreSafetyChecksOption] = useState(true);
    const [commitSummary, setCommitSummary] = useState<CommitSummary | null>(null);
    const [showDiagnostics, setShowDiagnostics] = useState(false);
    const [batchQueue, setBatchQueue] = useState<BatchQueueItem[]>([]);
    const [isBatchRunning, setIsBatchRunning] = useState(false);
    const [lightweightStatsMode, setLightweightStatsMode] = useState(false);
    const [batchProgress, setBatchProgress] = useState<{ current: number; total: number } | null>(null);
    const [lastBatchRollback, setLastBatchRollback] = useState<BatchRollbackSnapshot | null>(null);
    const batchCancelRef = useRef(false);

    const refreshStorageAndRegistry = useCallback(async () => {
        setMonthlyRegistry(loadMonthlyArchiveRegistry());
        const estimate = await estimateBrowserStorageHealth();
        setStorageHealth(estimate);
    }, []);

    useEffect(() => {
        void refreshStorageAndRegistry();
        const onArchiveUpdated = () => setMonthlyRegistry(loadMonthlyArchiveRegistry());
        window.addEventListener(PSI_MONTHLY_ARCHIVE_UPDATED_EVENT, onArchiveUpdated);
        return () => window.removeEventListener(PSI_MONTHLY_ARCHIVE_UPDATED_EVENT, onArchiveUpdated);
    }, [refreshStorageAndRegistry]);

    const dataStats = useMemo(() => {
        const monthCounts = new Map<string, number>();
        let imageCount = 0;
        let minDate = '';
        let maxDate = '';

        for (const record of workerRecords) {
            if (record.originalImage || record.profileImage) imageCount += 1;
            const month = getMonthlyArchiveRecordMonth(record);
            if (month) {
                monthCounts.set(month, (monthCounts.get(month) || 0) + 1);
            }
            const dateKey = String(record.date || '').slice(0, 10);
            if (/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) {
                if (!minDate || dateKey < minDate) minDate = dateKey;
                if (!maxDate || dateKey > maxDate) maxDate = dateKey;
            }
        }

        const months = Array.from(monthCounts.entries())
            .sort((a, b) => b[0].localeCompare(a[0]));

        return {
            totalRecords: workerRecords.length,
            imageCount,
            monthEntries: months,
            monthCount: months.length,
            minDate,
            maxDate,
            latestMonth: months[0]?.[0] || '',
        };
    }, [workerRecords]);

    useEffect(() => {
        if (!selectedMonth && dataStats.latestMonth) {
            setSelectedMonth(dataStats.latestMonth);
        } else if (selectedMonth && dataStats.monthEntries.length > 0 && !dataStats.monthEntries.some(([m]) => m === selectedMonth)) {
            setSelectedMonth(dataStats.latestMonth);
        }
    }, [dataStats.latestMonth, dataStats.monthEntries, selectedMonth]);

    const selectedMonthCount = useMemo(
        () => dataStats.monthEntries.find(([month]) => month === selectedMonth)?.[1] || 0,
        [dataStats.monthEntries, selectedMonth],
    );

    const latestArchive = monthlyRegistry[0] || null;
    const workspaceReadySummary = useMemo(() => {
        let operationalCount = 0;
        let hasSettings = false;
        if (typeof window !== 'undefined' && window.localStorage) {
            const snapshot = collectWorkspaceSnapshot(safetyCheckRecords);
            hasSettings = Boolean(snapshot.appSettings);
            operationalCount = snapshot.operationalStorage ? Object.keys(snapshot.operationalStorage).length : 0;
        }
        return { hasSettings, operationalCount, safetyCheckCount: safetyCheckRecords.length };
    }, [safetyCheckRecords]);

    const handleExport = async (mode: 'full' | 'monthly') => {
        if (exportBusyRef.current) return;
        exportBusyRef.current = true;
        setIsExporting(true);
        setExportBanner(null);
        setExportProgress({
            phase: 'preparing',
            current: 0,
            total: mode === 'monthly' ? selectedMonthCount : workerRecords.length,
            percent: 2,
            message: mode === 'monthly' ? `${selectedMonth} 월 마감 백업을 준비하고 있습니다.` : '전체 백업 파일을 준비하고 있습니다.',
        });

        try {
            const snapshot = mode === 'full' && includeWorkspaceSnapshot
                ? collectWorkspaceSnapshot(safetyCheckRecords)
                : undefined;

            const result = await exportBackupRecordsToFile({
                mode,
                records: workerRecords,
                periodMonth: mode === 'monthly' ? selectedMonth : undefined,
                workspaceSnapshot: snapshot,
                onProgress: (progress) => setExportProgress(progress),
            });

            if (result.status === 'cancelled') {
                setExportBanner({
                    tone: 'warning',
                    title: '백업 저장을 취소했습니다.',
                    detail: '파일을 만들지 않았으며 기존 데이터는 그대로 유지됩니다.',
                });
                return;
            }

            const sizeLabel = result.byteSize > 0 ? ` · ${formatBackupFileSize(result.byteSize)}` : '';
            const scopeDetail = mode === 'monthly'
                ? '저장한 파일을 [백업 복구 · 검증] 탭에서 한 번 불러오면 위변조 확인값 검증이 완료됩니다.'
                : result.includedWorkspaceSnapshot
                    ? '위험성평가 기록(이미지 포함)과 현장 설정·안전점검·지적사항을 함께 담았습니다. 연결키는 보안상 제외되었습니다.'
                    : '위험성평가 기록과 원본 이미지를 전체 백업으로 저장했습니다.';

            setExportBanner({
                tone: 'success',
                title: result.status === 'saved' ? '백업 파일 저장 완료' : '백업 파일 다운로드 요청 완료',
                detail: `${result.recordCount.toLocaleString()}건${sizeLabel} · ${scopeDetail}`,
                fileName: result.fileName,
            });
            emitPsiToast({
                title: mode === 'monthly' ? `${selectedMonth} 월 마감 백업 완료` : '전체 백업 저장 완료',
                detail: `${result.fileName}${sizeLabel}`,
                tone: 'success',
            });
            await refreshStorageAndRegistry();
        } catch (error) {
            const message = extractMessage(error) || '백업 파일 생성 중 문제가 발생했습니다.';
            setExportBanner({
                tone: 'error',
                title: '백업 내보내기 실패',
                detail: message,
            });
            emitPsiToast({ title: '백업 내보내기 실패', detail: message, tone: 'danger' });
        } finally {
            exportBusyRef.current = false;
            setIsExporting(false);
            setExportProgress(null);
        }
    };

    const runInspection = async (file: File, allowStreamingWithoutImages = false) => {
        setSelectedFile(file);
        setCommitSummary(null);
        setShowDiagnostics(false);
        setIsInspecting(true);
        setRestoreProgress({
            phase: 'parsing',
            current: 0,
            total: file.size || 1,
            percent: 5,
            message: `${file.name} 파일을 검사하는 중입니다.`,
        });

        try {
            const result = await inspectBackupFileForRestore(file, workerRecords, {
                allowStreamingWithoutImages,
                onProgress: (progress) => setRestoreProgress(progress),
            });
            setInspection(result);
            setRestoreSettingsOption(Boolean(result.workspaceSummary?.hasSettings));
            setRestoreOperationalOption(Boolean((result.workspaceSummary?.operationalKeyCount || 0) > 0));
            setRestoreSafetyChecksOption(Boolean((result.workspaceSummary?.safetyCheckCount || 0) > 0));
            if (result.status === 'ready') {
                setShowDiagnostics((result.warnings.length || 0) > 0);
            }
        } finally {
            setIsInspecting(false);
            setRestoreProgress(null);
            if (fileInputRef.current) fileInputRef.current.value = '';
        }
    };

    const handleCommitRestore = async () => {
        if (!inspection || inspection.status !== 'ready' || !inspection.validation || !inspection.safeMergePreview) return;
        if (!onImport) {
            emitPsiToast({ title: '복구 연결이 필요합니다', detail: '위험성평가 분석 화면에서 복원을 실행해 주세요.', tone: 'warning' });
            return;
        }

        setIsCommitting(true);
        try {
            const safeImportRecords = inspection.safeMergePreview.safeImportRecords;
            const importedRecords = safeImportRecords.length > 0
                ? await Promise.resolve(onImport(safeImportRecords))
                : [];

            let restoredSettings = false;
            let restoredOperationalKeys = 0;
            let restoredSafetyChecks = 0;

            if (inspection.workspaceSnapshot) {
                const wsResult = restoreWorkspaceSnapshot(inspection.workspaceSnapshot, {
                    restoreSettings: restoreSettingsOption,
                    restoreOperationalData: restoreOperationalOption,
                });
                restoredSettings = wsResult.restoredSettings;
                restoredOperationalKeys = wsResult.restoredKeys.length;

                if (restoreSafetyChecksOption && inspection.workspaceSnapshot.safetyCheckRecords?.length && onRestoreSafetyChecks) {
                    restoredSafetyChecks = await onRestoreSafetyChecks(inspection.workspaceSnapshot.safetyCheckRecords);
                }
            }

            let archiveReceiptNote: string | undefined;
            if (inspection.verifiedArchiveEntry) {
                saveMonthlyArchiveRegistryEntry({
                    ...inspection.verifiedArchiveEntry,
                    fileName: inspection.fileName || inspection.verifiedArchiveEntry.fileName,
                    status: 'verified',
                    byteSize: inspection.fileSize,
                    verifiedAt: inspection.verifiedArchiveEntry.verifiedAt,
                });
                try {
                    const workerSummaries = buildWorkerMonthlyContinuitySummaries(inspection.validation.validRecords);
                    const receipt = await registerMonthlyArchiveReceipt(inspection.verifiedArchiveEntry, workerSummaries);
                    const serverReceiptAt = receipt.receivedAt || new Date().toISOString();
                    saveMonthlyArchiveRegistryEntry({
                        ...inspection.verifiedArchiveEntry,
                        fileName: inspection.fileName || inspection.verifiedArchiveEntry.fileName,
                        status: 'verified',
                        byteSize: inspection.fileSize,
                        verifiedAt: inspection.verifiedArchiveEntry.verifiedAt,
                        serverReceiptAt,
                    });
                    archiveReceiptNote = receipt.continuityCurrent
                        ? '원문 없는 월 요약 영수증 등록 및 현재 세대 반영 완료'
                        : '이전 세대 영수증만 보관했습니다. 최신 월 요약은 유지됩니다.';
                } catch (receiptError) {
                    archiveReceiptNote = `요약 영수증 등록 보류 (${extractMessage(receiptError) || '로그인 또는 연결 상태 확인 필요'})`;
                }
            }

            const actualImported = Array.isArray(importedRecords) ? importedRecords : [];
            const existingIdSet = new Set(workerRecords.map((record) => record.id));
            const newCount = actualImported.filter((record) => !existingIdSet.has(record.id)).length;
            const updatedCount = actualImported.length - newCount;
            const protectedAtCommit = inspection.safeMergePreview.protectedLocalCount
                + Math.max(0, safeImportRecords.length - actualImported.length);

            const summary: CommitSummary = {
                fileName: inspection.fileName,
                newCount,
                updatedCount,
                protectedLocalCount: protectedAtCommit,
                excludedCount: inspection.validation.problematicRecordCount + inspection.validation.invalidObjectCount,
                totalAfter: workerRecords.length + newCount,
                restoredSettings,
                restoredSafetyChecks,
                restoredOperationalKeys,
                archiveReceiptNote,
                firstRecord: actualImported[0],
            };

            setCommitSummary(summary);
            setInspection(null);
            setSelectedFile(null);
            emitPsiToast({
                title: '백업 복원이 완료되었습니다',
                detail: `신규 ${newCount}건 · 갱신 ${updatedCount}건 · 기존 보호 ${protectedAtCommit}건`,
                tone: 'success',
            });
            await refreshStorageAndRegistry();
            onAfterRestore?.(summary.firstRecord);
        } catch (error) {
            const message = extractMessage(error) || '저장 공간 또는 권한 상태를 확인해 주세요.';
            emitPsiToast({ title: '백업 복원 중 오류가 발생했습니다', detail: message, tone: 'danger' });
            setInspection((current) => current ? {
                ...current,
                status: 'error',
                errorMessage: message,
                blockerReasons: [message],
            } : current);
        } finally {
            setIsCommitting(false);
        }
    };

    const runBatchInspection = async (files: File[]) => {
        setInspection(null);
        setSelectedFile(null);
        setCommitSummary(null);
        const sorted = [...files].sort((a, b) => a.name.localeCompare(b.name));
        const items: BatchQueueItem[] = sorted.map((file, idx) => ({
            id: `${Date.now()}-${idx}-${file.name}`,
            file,
            status: 'pending',
        }));
        setBatchQueue(items);
        setIsBatchRunning(true);

        try {
            let workingSnapshot = [...workerRecords];
            for (const item of items) {
                setBatchQueue((prev) => prev.map((q) => q.id === item.id ? { ...q, status: 'inspecting' } : q));
                const result = await inspectBackupFileForRestore(item.file, workingSnapshot);
                if (result.status === 'ready' && result.safeMergePreview) {
                    setBatchQueue((prev) => prev.map((q) => q.id === item.id ? {
                        ...q,
                        status: 'ready',
                        newCount: result.safeMergePreview!.newCount,
                        updateCount: result.safeMergePreview!.updateCount,
                        protectedLocalCount: result.safeMergePreview!.protectedLocalCount,
                        message: `신규 +${result.safeMergePreview!.newCount}건 · 보호 ${result.safeMergePreview!.protectedLocalCount}건`,
                    } : q));
                    workingSnapshot = [...workingSnapshot, ...result.safeMergePreview.safeImportRecords];
                } else {
                    const reason = result.errorMessage || result.blockerReasons[0] || result.warnings[0] || '사전검증 보류';
                    setBatchQueue((prev) => prev.map((q) => q.id === item.id ? {
                        ...q,
                        status: result.status === 'error' ? 'error' : 'blocked',
                        message: reason,
                    } : q));
                }
            }
        } finally {
            setIsBatchRunning(false);
            if (fileInputRef.current) fileInputRef.current.value = '';
        }
    };

    const handleCommitBatchRestore = async () => {
        if (!onImport || isBatchRunning) return;
        const readyItems = batchQueue.filter((item) => item.status === 'ready');
        if (readyItems.length === 0) return;

        batchCancelRef.current = false;
        setIsBatchRunning(true);
        setBatchProgress({ current: 0, total: readyItems.length });
        let runningRecords = [...workerRecords];
        const baselineById = new Map<string, WorkerRecord>(workerRecords.map((r) => [r.id, r]));
        const addedIds = new Set<string>();
        const overwrittenById = new Map<string, WorkerRecord>();
        let totalNew = 0;
        let totalUpdated = 0;
        let totalProtected = 0;
        let completedFiles = 0;
        let cancelled = false;
        let firstRestored: WorkerRecord | undefined;

        try {
            for (let idx = 0; idx < readyItems.length; idx += 1) {
                if (batchCancelRef.current) {
                    cancelled = true;
                    break;
                }
                const item = readyItems[idx];
                setBatchProgress({ current: idx + 1, total: readyItems.length });
                setBatchQueue((prev) => prev.map((q) => q.id === item.id ? { ...q, status: 'restoring' } : q));
                const inspected = await inspectBackupFileForRestore(item.file, runningRecords);
                if (inspected.status !== 'ready' || !inspected.safeMergePreview) {
                    setBatchQueue((prev) => prev.map((q) => q.id === item.id ? {
                        ...q,
                        status: 'blocked',
                        message: inspected.blockerReasons[0] || '재검사 단계에서 보류됨',
                    } : q));
                    continue;
                }
                const recordsToImport = prepareRecordsForBatchImport(
                    inspected.safeMergePreview.safeImportRecords,
                    lightweightStatsMode,
                );
                const imported = recordsToImport.length > 0
                    ? await Promise.resolve(onImport(recordsToImport))
                    : [];
                const actualImported = Array.isArray(imported) ? imported : [];
                if (!firstRestored && actualImported[0]) firstRestored = actualImported[0];
                const existingIds = new Set(runningRecords.map((r) => r.id));
                for (const rec of actualImported) {
                    const orig = baselineById.get(rec.id);
                    if (orig) {
                        if (!overwrittenById.has(rec.id)) overwrittenById.set(rec.id, orig);
                    } else {
                        addedIds.add(rec.id);
                    }
                }
                const newCount = actualImported.filter((r) => !existingIds.has(r.id)).length;
                const updatedCount = actualImported.length - newCount;
                const protectedCount = inspected.safeMergePreview.protectedLocalCount;
                runningRecords = [...actualImported, ...runningRecords.filter((r) => !actualImported.some((a) => a.id === r.id))];
                totalNew += newCount;
                totalUpdated += updatedCount;
                totalProtected += protectedCount;
                completedFiles += 1;
                setBatchQueue((prev) => prev.map((q) => q.id === item.id ? {
                    ...q,
                    status: 'done',
                    newCount,
                    updateCount: updatedCount,
                    protectedLocalCount: protectedCount,
                    message: `완료${lightweightStatsMode ? '(경량)' : ''} · 신규 +${newCount} / 보호 ${protectedCount}`,
                } : q));
            }
            if (addedIds.size > 0 || overwrittenById.size > 0) {
                setLastBatchRollback({
                    fileCount: completedFiles,
                    addedIds: Array.from(addedIds),
                    previousOverwritten: Array.from(overwrittenById.values()),
                });
            }
            setCommitSummary({
                fileName: `${cancelled ? '부분 복원(중단됨)' : '일괄 복원'} ${completedFiles}개 파일${lightweightStatsMode ? ' · 통계 경량' : ''}`,
                newCount: totalNew,
                updatedCount: totalUpdated,
                protectedLocalCount: totalProtected,
                excludedCount: 0,
                totalAfter: workerRecords.length + totalNew,
                restoredSettings: false,
                restoredSafetyChecks: 0,
                restoredOperationalKeys: 0,
                firstRecord: firstRestored,
            });
            emitPsiToast({
                title: cancelled ? `일괄 복원 중단 (${completedFiles}/${readyItems.length} 완료)` : `다중 파일 ${completedFiles}건 일괄 복원 완료`,
                detail: `신규 ${totalNew}건 · 갱신 ${totalUpdated}건 · 기존 보호 ${totalProtected}건${lightweightStatsMode ? ' · 이미지 제외 경량' : ''}`,
                tone: cancelled ? 'warning' : 'success',
                durationMs: 5000,
            });
            await refreshStorageAndRegistry();
            onAfterRestore?.(firstRestored);
        } finally {
            setIsBatchRunning(false);
            setBatchProgress(null);
            batchCancelRef.current = false;
        }
    };

    const handleRollbackLastBatch = async () => {
        if (!onRollbackRecords || !lastBatchRollback || isBatchRunning) return;
        const { fileCount, addedIds, previousOverwritten } = lastBatchRollback;
        const confirmed = await requestPsiConfirm({
            title: '직전 일괄 복원 되돌리기',
            message: `직전 복원(${fileCount}개 파일)으로 추가된 신규 ${addedIds.length}건을 제거하고, 갱신된 ${previousOverwritten.length}건을 복원 이전 상태로 되돌립니다.\n\n계속하시겠습니까?`,
            confirmLabel: '되돌리기 실행',
            tone: 'warning',
        });
        if (!confirmed) return;

        setIsBatchRunning(true);
        try {
            await onRollbackRecords(addedIds, previousOverwritten);
            setLastBatchRollback(null);
            setCommitSummary(null);
            setBatchQueue((prev) => prev.map((q) => q.status === 'done' ? { ...q, status: 'ready', message: '되돌리기 완료 · 재복원 가능' } : q));
            await refreshStorageAndRegistry();
            emitPsiToast({
                title: '직전 일괄 복원을 되돌렸습니다',
                detail: `신규 제거 ${addedIds.length}건 · 이전본 복원 ${previousOverwritten.length}건`,
                tone: 'info',
                durationMs: 5000,
            });
        } catch (error) {
            emitPsiToast({
                title: '되돌리기 중 오류가 발생했습니다',
                detail: extractMessage(error),
                tone: 'danger',
            });
        } finally {
            setIsBatchRunning(false);
        }
    };

    const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
        event.preventDefault();
        setIsDragging(false);
        if (isInspecting || isCommitting || isBatchRunning) return;
        const droppedFiles = Array.from<File>(event.dataTransfer.files || []).filter((f) => f.name.toLowerCase().endsWith('.json') || f.type.includes('json'));
        if (droppedFiles.length > 1) {
            void runBatchInspection(droppedFiles);
        } else if (droppedFiles[0]) {
            void runInspection(droppedFiles[0]);
        }
    };

    const storageHealthTone = storageHealth.usagePercent >= 85
        ? 'text-rose-700 bg-rose-50 border-rose-200 dark:bg-rose-950/40 dark:text-rose-200 dark:border-rose-500/40'
        : storageHealth.usagePercent >= 65
            ? 'text-amber-700 bg-amber-50 border-amber-200 dark:bg-amber-950/40 dark:text-amber-200 dark:border-amber-500/40'
            : 'text-emerald-700 bg-emerald-50 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-200 dark:border-emerald-500/40';

    const tabs: Array<{ id: BackupCenterTab; label: string; hint: string }> = [
        { id: 'export', label: '백업 내보내기', hint: '전체·월마감' },
        { id: 'restore', label: '백업 복구 · 검증', hint: '끌어다 놓기' },
        { id: 'archive', label: 'PC 암호화 보관함', hint: '대용량' },
    ];

    return (
        <div className={`space-y-5 ${compact ? '' : 'rounded-3xl border border-slate-200 bg-white p-5 sm:p-7 shadow-xl dark:border-slate-700 dark:bg-slate-900'}`}>
            {/* Header + Storage Health */}
            <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                <div>
                    <p className="text-[11px] font-black uppercase tracking-[0.18em] text-indigo-600 dark:text-indigo-300">LOCAL-FIRST BACKUP CENTER</p>
                    <h3 className="mt-1 text-xl sm:text-2xl font-black text-slate-900 dark:text-white">데이터 백업 · 복구 센터</h3>
                    <p className="mt-1.5 text-xs sm:text-sm font-semibold leading-6 text-slate-600 dark:text-slate-300">
                        원본 이미지·수기 문장·현장 설정은 이 기기 저장소와 PC 백업 파일에 우선 보관합니다. 복원 시 기존 PC의 최신 수정본을 자동으로 보호합니다.
                    </p>
                </div>

                <div className={`min-w-[230px] rounded-2xl border px-4 py-3 ${storageHealthTone}`}>
                    <div className="flex items-center justify-between gap-2 text-xs font-black">
                        <span>이 기기 저장 공간</span>
                        <span className="tabular-nums">{storageHealth.supported ? `${storageHealth.usagePercent}% 사용` : '자동 확인 대기'}</span>
                    </div>
                    {storageHealth.supported ? (
                        <>
                            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-black/10 dark:bg-white/10">
                                <div
                                    className="h-full rounded-full bg-current transition-all duration-300"
                                    style={{ width: `${Math.max(2, storageHealth.usagePercent)}%` }}
                                />
                            </div>
                            <p className="mt-1.5 text-[11px] font-bold opacity-85 tabular-nums">
                                사용 {formatBackupFileSize(storageHealth.usageBytes)} / 할당 {formatBackupFileSize(storageHealth.quotaBytes)}
                            </p>
                        </>
                    ) : (
                        <p className="mt-1.5 text-[11px] font-bold opacity-85">브라우저가 정확한 남은 용량을 제공하지 않습니다.</p>
                    )}
                </div>
            </div>

            {/* 4 Live KPI Summary Tiles */}
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-700 dark:bg-slate-800/70">
                    <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">위험성평가 기록</p>
                    <p className="mt-1 text-xl font-black text-slate-900 dark:text-white tabular-nums">{dataStats.totalRecords.toLocaleString()}건</p>
                    <p className="mt-0.5 text-[11px] font-bold text-slate-500 dark:text-slate-400">이미지 보유 {dataStats.imageCount.toLocaleString()}건</p>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-700 dark:bg-slate-800/70">
                    <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">보유 기간</p>
                    <p className="mt-1 text-xl font-black text-indigo-700 dark:text-indigo-300 tabular-nums">{dataStats.monthCount}개월</p>
                    <p className="mt-0.5 truncate text-[11px] font-bold text-slate-500 dark:text-slate-400">
                        {dataStats.minDate ? `${dataStats.minDate} ~ ${dataStats.maxDate}` : '아직 기록 없음'}
                    </p>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-700 dark:bg-slate-800/70">
                    <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">함께 백업되는 항목</p>
                    <p className="mt-1 text-xl font-black text-emerald-700 dark:text-emerald-300 tabular-nums">
                        점검 {workspaceReadySummary.safetyCheckCount}건
                    </p>
                    <p className="mt-0.5 text-[11px] font-bold text-slate-500 dark:text-slate-400">
                        현장설정 {workspaceReadySummary.hasSettings ? '포함 가능' : '기본값'} · 운영자료 {workspaceReadySummary.operationalCount}종
                    </p>
                </div>
                <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 dark:border-slate-700 dark:bg-slate-800/70">
                    <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400">최근 월 마감 상태</p>
                    <p className="mt-1 text-base font-black text-slate-900 dark:text-white">
                        {latestArchive ? `${latestArchive.periodMonth} (G${String(latestArchive.generation).padStart(3, '0')})` : '아직 없음'}
                    </p>
                    <p className={`mt-0.5 text-[11px] font-bold ${latestArchive?.status === 'verified' ? 'text-emerald-600 dark:text-emerald-300' : 'text-amber-600 dark:text-amber-300'}`}>
                        {latestArchive
                            ? latestArchive.status === 'verified'
                                ? `검증 완료${latestArchive.serverReceiptAt ? ' · 영수증 등록됨' : ''}`
                                : '파일 저장 후 재검증 권장'
                            : '월 마감 백업을 권장합니다'}
                    </p>
                </div>
            </div>

            {/* Segmented Tab Switcher */}
            <div role="tablist" aria-label="백업 및 복구 작업 선택" className="grid grid-cols-3 gap-2 rounded-2xl border border-slate-200 bg-slate-100 p-1.5 dark:border-slate-700 dark:bg-slate-800">
                {tabs.map((tab) => {
                    const selected = activeTab === tab.id;
                    return (
                        <button
                            key={tab.id}
                            role="tab"
                            type="button"
                            aria-selected={selected}
                            onClick={() => setActiveTab(tab.id)}
                            className={`flex flex-col items-center justify-center rounded-xl px-2 py-2.5 text-center transition-all sm:flex-row sm:gap-2 ${selected
                                ? 'bg-white text-indigo-700 shadow-sm dark:bg-slate-950 dark:text-indigo-300'
                                : 'text-slate-600 hover:bg-white/60 dark:text-slate-300 dark:hover:bg-slate-900/50'
                            }`}
                        >
                            <span className="text-xs sm:text-sm font-black">{tab.label}</span>
                            <span className="hidden text-[11px] font-bold opacity-70 md:inline">({tab.hint})</span>
                        </button>
                    );
                })}
            </div>

            {/* TAB 1: EXPORT */}
            {activeTab === 'export' && (
                <div className="space-y-4">
                    <div className="grid gap-4 lg:grid-cols-2">
                        {/* Full Snapshot Export */}
                        <section className="flex flex-col justify-between rounded-2xl border border-indigo-200 bg-indigo-50/50 p-5 dark:border-indigo-500/30 dark:bg-indigo-950/20">
                            <div>
                                <div className="flex items-center justify-between gap-2">
                                    <span className="rounded-full bg-indigo-600 px-2.5 py-0.5 text-[11px] font-black text-white">권장 · 전체 복원용</span>
                                    <span className="text-[11px] font-bold text-indigo-700 dark:text-indigo-300">psi-backup/v2</span>
                                </div>
                                <h4 className="mt-3 text-lg font-black text-slate-900 dark:text-white">전체 데이터 백업</h4>
                                <p className="mt-1.5 text-xs leading-5 text-slate-600 dark:text-slate-300">
                                    현재 브라우저의 모든 위험성평가 기록(원본 이미지 포함)을 한 파일로 안전하게 내려받습니다. 대용량이어도 멈추지 않도록 순차 저장 방식으로 처리합니다.
                                </p>

                                <label className="mt-4 flex cursor-pointer items-start gap-2.5 rounded-xl border border-indigo-200/80 bg-white/85 p-3 text-xs dark:border-indigo-500/30 dark:bg-slate-900/70">
                                    <input
                                        type="checkbox"
                                        checked={includeWorkspaceSnapshot}
                                        onChange={(event) => setIncludeWorkspaceSnapshot(event.target.checked)}
                                        className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600"
                                    />
                                    <span>
                                        <span className="block font-black text-slate-900 dark:text-white">현장 설정·안전점검·지적사항 함께 포함</span>
                                        <span className="mt-0.5 block font-semibold text-slate-500 dark:text-slate-400">
                                            점검일지 {workspaceReadySummary.safetyCheckCount}건, 현장설정, 운영자료 {workspaceReadySummary.operationalCount}종 포함 · 분석 서비스 연결키는 자동 제외
                                        </span>
                                    </span>
                                </label>
                            </div>

                            <button
                                type="button"
                                disabled={isExporting || workerRecords.length === 0}
                                onClick={() => void handleExport('full')}
                                className="mt-5 min-h-[46px] w-full rounded-xl bg-indigo-600 px-5 py-3 text-sm font-black text-white shadow-md transition-colors hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                                {isExporting ? '백업 파일 저장 중…' : `전체 백업 저장 (${workerRecords.length.toLocaleString()}건)`}
                            </button>
                        </section>

                        {/* Monthly Sealed Archive Export */}
                        <section className="flex flex-col justify-between rounded-2xl border border-sky-200 bg-sky-50/50 p-5 dark:border-sky-500/30 dark:bg-sky-950/20">
                            <div>
                                <div className="flex items-center justify-between gap-2">
                                    <span className="rounded-full bg-sky-700 px-2.5 py-0.5 text-[11px] font-black text-white">월별 마감 · 위변조 검증</span>
                                    <span className="text-[11px] font-bold text-sky-800 dark:text-sky-300">원문 서버 저장 안 함</span>
                                </div>
                                <h4 className="mt-3 text-lg font-black text-slate-900 dark:text-white">월 마감 백업 봉인</h4>
                                <p className="mt-1.5 text-xs leading-5 text-slate-600 dark:text-slate-300">
                                    선택한 월의 위험성평가 기록만 따로 묶고 위변조 확인값을 기록합니다. 대용량 누적 자료는 월별로 나누어 보관하면 복구와 검수가 훨씬 안정적입니다.
                                </p>

                                <label className="mt-4 block text-xs font-black text-slate-700 dark:text-slate-200">
                                    마감 대상 월 선택
                                    <select
                                        value={selectedMonth}
                                        disabled={dataStats.monthEntries.length === 0}
                                        onChange={(event) => setSelectedMonth(event.target.value)}
                                        className="mt-1.5 block w-full rounded-xl border border-sky-200 bg-white px-3 py-2.5 text-sm font-bold text-slate-900 dark:border-sky-500/40 dark:bg-slate-900 dark:text-white"
                                    >
                                        {dataStats.monthEntries.length === 0 && (
                                            <option value="">저장된 기록 없음</option>
                                        )}
                                        {dataStats.monthEntries.map(([month, count]) => (
                                            <option key={month} value={month}>
                                                {month} ({count.toLocaleString()}건)
                                            </option>
                                        ))}
                                    </select>
                                </label>
                            </div>

                            <button
                                type="button"
                                disabled={isExporting || !selectedMonth || selectedMonthCount === 0}
                                onClick={() => void handleExport('monthly')}
                                className="mt-5 min-h-[46px] w-full rounded-xl bg-sky-700 px-5 py-3 text-sm font-black text-white shadow-md transition-colors hover:bg-sky-800 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                                {isExporting ? '월 마감 처리 중…' : selectedMonth ? `${selectedMonth} 월 마감 백업 (${selectedMonthCount.toLocaleString()}건)` : '대상 월 없음'}
                            </button>
                        </section>
                    </div>

                    {exportProgress && (
                        <div className="rounded-2xl border border-indigo-200 bg-indigo-50 px-4 py-3 dark:border-indigo-500/40 dark:bg-indigo-950/30" role="status" aria-live="polite">
                            <div className="flex items-center justify-between gap-2 text-xs font-black text-indigo-900 dark:text-indigo-200">
                                <span>{exportProgress.message}</span>
                                <span className="tabular-nums">{exportProgress.percent}%</span>
                            </div>
                            <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-indigo-200/70 dark:bg-indigo-900">
                                <div
                                    className="h-full rounded-full bg-indigo-600 transition-all duration-200"
                                    style={{ width: `${Math.max(3, exportProgress.percent)}%` }}
                                />
                            </div>
                        </div>
                    )}

                    {exportBanner && (
                        <div
                            role="status"
                            className={`rounded-2xl border px-4 py-3.5 text-xs font-bold leading-5 ${
                                exportBanner.tone === 'success'
                                    ? 'border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-500/40 dark:bg-emerald-950/40 dark:text-emerald-100'
                                    : exportBanner.tone === 'warning'
                                        ? 'border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-500/40 dark:bg-amber-950/40 dark:text-amber-100'
                                        : 'border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-500/40 dark:bg-rose-950/40 dark:text-rose-100'
                            }`}
                        >
                            <p className="text-sm font-black">{exportBanner.title}</p>
                            {exportBanner.fileName && <p className="mt-1 font-mono text-[11px]">파일명: {exportBanner.fileName}</p>}
                            <p className="mt-1">{exportBanner.detail}</p>
                        </div>
                    )}

                    {/* Monthly Archive History */}
                    <section className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-700 dark:bg-slate-800/50">
                        <div className="flex items-center justify-between gap-2">
                            <h4 className="text-sm font-black text-slate-900 dark:text-white">월 마감 백업 이력</h4>
                            <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">최근 {Math.min(monthlyRegistry.length, 6)}건</span>
                        </div>
                        {monthlyRegistry.length === 0 ? (
                            <p className="mt-2 text-xs font-semibold text-slate-500 dark:text-slate-400">아직 생성된 월 마감 백업 이력이 없습니다.</p>
                        ) : (
                            <ul className="mt-3 space-y-2">
                                {monthlyRegistry.slice(0, 6).map((entry) => (
                                    <li key={entry.archiveId} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs dark:border-slate-700 dark:bg-slate-900">
                                        <div className="min-w-0">
                                            <p className="font-black text-slate-900 dark:text-white">
                                                {entry.periodMonth} · G{String(entry.generation).padStart(3, '0')} · {entry.recordCount.toLocaleString()}건
                                            </p>
                                            <p className="mt-0.5 truncate text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                                                {entry.minDate} ~ {entry.maxDate}{entry.byteSize ? ` · ${formatBackupFileSize(entry.byteSize)}` : ''} · {entry.fileName}
                                            </p>
                                        </div>
                                        <span className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-black ${entry.status === 'verified'
                                            ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-950/50 dark:text-emerald-200'
                                            : 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/40 dark:bg-amber-950/50 dark:text-amber-200'
                                        }`}>
                                            {entry.status === 'verified'
                                                ? entry.serverReceiptAt ? '검증 · 영수증 완료' : '검증 완료'
                                                : '재검증 필요'}
                                        </span>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </section>
                </div>
            )}

            {/* TAB 2: RESTORE */}
            {activeTab === 'restore' && (
                <div className="space-y-4">
                    <input
                        ref={fileInputRef}
                        type="file"
                        accept=".json,application/json"
                        multiple
                        className="sr-only"
                        onChange={(event) => {
                            const selectedFiles = Array.from<File>(event.target.files || []);
                            if (selectedFiles.length > 1) {
                                void runBatchInspection(selectedFiles);
                            } else if (selectedFiles[0]) {
                                void runInspection(selectedFiles[0]);
                            }
                        }}
                    />

                    {/* Drag & Drop Zone */}
                    <div
                        onDragOver={(event) => { event.preventDefault(); if (!isInspecting && !isCommitting) setIsDragging(true); }}
                        onDragLeave={() => setIsDragging(false)}
                        onDrop={handleDrop}
                        className={`rounded-2xl border-2 border-dashed p-6 sm:p-8 text-center transition-all ${isDragging
                            ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/40'
                            : 'border-slate-300 bg-slate-50/70 hover:border-indigo-400 dark:border-slate-600 dark:bg-slate-800/50'
                        }`}
                    >
                        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-100 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300" aria-hidden="true">
                            <svg className="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" /></svg>
                        </div>
                        <p className="mt-3 text-base font-black text-slate-900 dark:text-white">백업 파일 불러오기(JSON)</p>
                        <p className="mt-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
                            파일 1개는 즉시 미리보기, 여러 개(월별 JSON)를 동시에 선택·드롭하면 순차 일괄 복원 대기열로 처리합니다.
                        </p>
                        <div className="mt-4 flex flex-wrap justify-center gap-2 text-[11px] font-bold">
                            <span className="rounded-full bg-white px-2.5 py-1 text-slate-700 shadow-sm dark:bg-slate-900 dark:text-slate-200">{formatBackupFileSize(BACKUP_LARGE_FILE_WARNING_BYTES)} 미만 · 즉시 전체 복구</span>
                            <span className="rounded-full bg-white px-2.5 py-1 text-indigo-700 shadow-sm dark:bg-slate-900 dark:text-indigo-300">50~300 MB · 대용량 안전 분할 저장</span>
                            <span className="rounded-full bg-white px-2.5 py-1 text-amber-700 shadow-sm dark:bg-slate-900 dark:text-amber-300">300 MB~{formatBackupFileSize(BACKUP_HARD_FILE_LIMIT_BYTES)} · 순차 핵심 복구</span>
                        </div>
                        <label className="mx-auto mt-4 flex max-w-xl cursor-pointer items-start gap-2.5 rounded-xl border border-indigo-200 bg-white/90 px-3.5 py-2.5 text-left text-xs shadow-sm dark:border-indigo-500/40 dark:bg-slate-900/85">
                            <input
                                type="checkbox"
                                checked={lightweightStatsMode}
                                disabled={isBatchRunning}
                                onChange={(event) => setLightweightStatsMode(event.target.checked)}
                                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                            />
                            <span>
                                <span className="block font-black text-slate-900 dark:text-slate-100">
                                    통계 전용 경량 적재 (원본 이미지 제외 · 16개월 대용량 권장)
                                </span>
                                <span className="mt-0.5 block text-[11px] font-semibold leading-4 text-slate-600 dark:text-slate-300">
                                    점수·수기 문항·공종·국적·현장 정보는 모두 보존하고 대용량 원본 이미지만 제외해 저장 공간과 복원 시간을 크게 절감합니다.
                                </span>
                            </span>
                        </label>
                        <button
                            type="button"
                            disabled={isInspecting || isCommitting || isBatchRunning}
                            onClick={() => fileInputRef.current?.click()}
                            className="mt-4 min-h-[44px] rounded-xl bg-indigo-600 px-6 py-2.5 text-sm font-black text-white shadow-md transition-colors hover:bg-indigo-700 disabled:opacity-50"
                        >
                            {isInspecting || isBatchRunning ? '처리 중…' : '백업 파일 선택하기 (단일·다중)'}
                        </button>
                    </div>

                    {lastBatchRollback && onRollbackRecords && (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950 dark:border-amber-500/40 dark:bg-amber-950/35 dark:text-amber-100">
                            <p className="font-bold">
                                직전 일괄 복원({lastBatchRollback.fileCount}개 파일 · 신규 {lastBatchRollback.addedIds.length}건 · 갱신 {lastBatchRollback.previousOverwritten.length}건) 롤백 가능
                            </p>
                            <button
                                type="button"
                                disabled={isBatchRunning}
                                onClick={() => void handleRollbackLastBatch()}
                                className="rounded-lg border border-amber-500 bg-white px-3 py-1.5 font-black text-amber-800 hover:bg-amber-100 disabled:opacity-50 dark:bg-amber-900/40 dark:text-amber-100"
                            >
                                직전 일괄 복원 되돌리기
                            </button>
                        </div>
                    )}

                    {/* Multi-file Batch Restore Queue */}
                    {batchQueue.length > 0 && (
                        <div className="space-y-3 rounded-2xl border border-indigo-200 bg-white p-4 sm:p-5 shadow-sm dark:border-indigo-500/40 dark:bg-slate-900">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <div>
                                    <h4 className="text-base font-black text-slate-900 dark:text-white">다중 파일 일괄 복원 대기열</h4>
                                    <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                                        전체 {batchQueue.length}개 · 통과 {batchQueue.filter((q) => q.status === 'ready').length}개 · 완료 {batchQueue.filter((q) => q.status === 'done').length}개 · 보류 {batchQueue.filter((q) => q.status === 'blocked' || q.status === 'error').length}개
                                    </p>
                                </div>
                                <div className="flex flex-wrap gap-2">
                                    {isBatchRunning && batchProgress && (
                                        <button
                                            type="button"
                                            onClick={() => { batchCancelRef.current = true; }}
                                            className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-black text-rose-700 hover:bg-rose-100 dark:border-rose-500/40 dark:bg-rose-950/50 dark:text-rose-200"
                                        >
                                            일괄 복원 중단 ({batchProgress.current}/{batchProgress.total})
                                        </button>
                                    )}
                                    <button
                                        type="button"
                                        disabled={isBatchRunning}
                                        onClick={() => setBatchQueue([])}
                                        className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-600 dark:text-slate-300"
                                    >
                                        목록 비우기
                                    </button>
                                    <button
                                        type="button"
                                        disabled={isBatchRunning || !batchQueue.some((q) => q.status === 'ready')}
                                        onClick={() => void handleCommitBatchRestore()}
                                        className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-black text-white shadow hover:bg-emerald-700 disabled:opacity-45"
                                    >
                                        {isBatchRunning ? '순차 처리 중…' : '검증 통과 파일 일괄 안전 복원 실행'}
                                    </button>
                                </div>
                            </div>
                            <ul className="max-h-72 space-y-2 overflow-y-auto pr-1">
                                {batchQueue.map((item) => {
                                    const badge = item.status === 'done'
                                        ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-950/50 dark:text-emerald-200'
                                        : item.status === 'ready'
                                            ? 'border-sky-300 bg-sky-50 text-sky-800 dark:border-sky-500/40 dark:bg-sky-950/50 dark:text-sky-200'
                                            : item.status === 'blocked' || item.status === 'error'
                                                ? 'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-500/40 dark:bg-rose-950/50 dark:text-rose-200'
                                                : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300';
                                    const label = item.status === 'done' ? '복원 완료' : item.status === 'ready' ? '복원 가능' : item.status === 'restoring' ? '복원 중' : item.status === 'inspecting' ? '검사 중' : item.status === 'blocked' || item.status === 'error' ? '보류' : '대기';
                                    return (
                                        <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50/70 px-3.5 py-2.5 text-xs dark:border-slate-700 dark:bg-slate-800/50">
                                            <div className="min-w-0">
                                                <p className="truncate font-black text-slate-900 dark:text-white">{item.file.name} <span className="font-semibold text-slate-400">({formatBackupFileSize(item.file.size)})</span></p>
                                                {item.message && <p className="mt-0.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300">{item.message}</p>}
                                            </div>
                                            <span className={`shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-black ${badge}`}>{label}</span>
                                        </li>
                                    );
                                })}
                            </ul>
                        </div>
                    )}

                    {restoreProgress && (
                        <div className="rounded-2xl border border-indigo-200 bg-indigo-50 px-4 py-3 dark:border-indigo-500/40 dark:bg-indigo-950/30" role="status" aria-live="polite">
                            <div className="flex items-center justify-between gap-2 text-xs font-black text-indigo-900 dark:text-indigo-200">
                                <span>{restoreProgress.message}</span>
                                <span className="tabular-nums">{restoreProgress.percent}%</span>
                            </div>
                            <div className="mt-2 h-2.5 w-full overflow-hidden rounded-full bg-indigo-200/70 dark:bg-indigo-900">
                                <div
                                    className="h-full rounded-full bg-indigo-600 transition-all duration-200"
                                    style={{ width: `${Math.max(4, restoreProgress.percent)}%` }}
                                />
                            </div>
                        </div>
                    )}

                    {/* Streaming Confirmation for >= 300 MB */}
                    {inspection?.status === 'needs-streaming-confirmation' && selectedFile && (
                        <div className="space-y-3 rounded-2xl border border-amber-300 bg-amber-50 p-5 text-amber-950 dark:border-amber-500/50 dark:bg-amber-950/40 dark:text-amber-100">
                            <h4 className="text-base font-black">초대용량 백업 감지 ({formatBackupFileSize(inspection.fileSize)})</h4>
                            <p className="text-xs leading-5">{inspection.warnings[0]}</p>
                            <div className="flex flex-wrap gap-2">
                                <button
                                    type="button"
                                    onClick={() => void runInspection(selectedFile, true)}
                                    className="min-h-[40px] rounded-xl bg-amber-600 px-4 py-2 text-xs font-black text-white hover:bg-amber-700"
                                >
                                    순차 핵심 복구 진행 (이미지 제외)
                                </button>
                                <button
                                    type="button"
                                    onClick={() => { setInspection(null); setActiveTab('archive'); }}
                                    className="min-h-[40px] rounded-xl border border-amber-400 bg-white px-4 py-2 text-xs font-black text-amber-900 hover:bg-amber-100"
                                >
                                    PC 암호화 보관함으로 이동
                                </button>
                                <button
                                    type="button"
                                    onClick={() => { setInspection(null); setSelectedFile(null); }}
                                    className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700"
                                >
                                    취소
                                </button>
                            </div>
                        </div>
                    )}

                    {/* Blocked or Error Card */}
                    {(inspection?.status === 'blocked' || inspection?.status === 'error') && (
                        <div role="alert" className="space-y-3 rounded-2xl border border-rose-300 bg-rose-50 p-5 text-rose-950 dark:border-rose-500/50 dark:bg-rose-950/40 dark:text-rose-100">
                            <div className="flex items-start justify-between gap-2">
                                <div>
                                    <h4 className="text-base font-black">복원을 중단했습니다 · 기존 기록은 변경되지 않았습니다</h4>
                                    <p className="mt-1 text-xs font-bold opacity-85">{inspection.fileName} ({formatBackupFileSize(inspection.fileSize)})</p>
                                </div>
                                <button
                                    type="button"
                                    onClick={() => { setInspection(null); setSelectedFile(null); }}
                                    className="rounded-lg border border-rose-300 bg-white/80 px-2.5 py-1 text-xs font-bold text-rose-900 dark:bg-slate-900 dark:text-rose-100"
                                >
                                    닫기
                                </button>
                            </div>
                            <ul className="list-disc space-y-1 pl-5 text-xs font-semibold leading-5">
                                {inspection.blockerReasons.map((reason, idx) => (
                                    <li key={`${idx}-${reason.slice(0, 16)}`}>{reason}</li>
                                ))}
                            </ul>
                            {inspection.validation?.details && (
                                <details className="rounded-xl border border-rose-200 bg-white/70 p-3 dark:border-rose-500/30 dark:bg-slate-900/60">
                                    <summary className="cursor-pointer text-xs font-black">상세 진단 내용 보기</summary>
                                    <pre className="mt-2 max-h-52 overflow-auto whitespace-pre-wrap text-[11px] leading-5">{inspection.validation.details}</pre>
                                </details>
                            )}
                        </div>
                    )}

                    {/* Pre-Import Diff & Confirmation Card */}
                    {inspection?.status === 'ready' && inspection.validation && inspection.safeMergePreview && (
                        <div className="space-y-4 rounded-2xl border border-emerald-300 bg-white p-5 shadow-md dark:border-emerald-500/40 dark:bg-slate-900">
                            <div className="flex flex-wrap items-start justify-between gap-3">
                                <div>
                                    <div className="flex flex-wrap items-center gap-2">
                                        <span className="rounded-full bg-emerald-600 px-2.5 py-0.5 text-[11px] font-black text-white">사전검증 통과</span>
                                        {inspection.verifiedArchiveEntry && (
                                            <span className="rounded-full border border-sky-300 bg-sky-50 px-2.5 py-0.5 text-[11px] font-black text-sky-800 dark:border-sky-500/40 dark:bg-sky-950/40 dark:text-sky-200">
                                                월 마감 위변조 확인 완료
                                            </span>
                                        )}
                                        {inspection.largeFileWarning && (
                                            <span className="rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-[11px] font-black text-amber-800 dark:border-amber-500/40 dark:bg-amber-950/40 dark:text-amber-200">
                                                대용량 안전 분할 저장 대상
                                            </span>
                                        )}
                                    </div>
                                    <h4 className="mt-2 text-lg font-black text-slate-900 dark:text-white">{inspection.fileName}</h4>
                                    <p className="mt-0.5 text-xs font-semibold text-slate-500 dark:text-slate-400">
                                        {formatBackupFileSize(inspection.fileSize)} · {inspection.schemaVersion} · 기간 {inspection.validation.minDate || '-'} ~ {inspection.validation.maxDate || '-'} ({inspection.validation.distinctMonthCount}개월)
                                    </p>
                                </div>
                                <button
                                    type="button"
                                    disabled={isCommitting}
                                    onClick={() => { setInspection(null); setSelectedFile(null); }}
                                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-300 dark:hover:bg-slate-800"
                                >
                                    취소
                                </button>
                            </div>

                            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                                <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-3 dark:border-emerald-500/30 dark:bg-emerald-950/30">
                                    <p className="text-[11px] font-bold text-emerald-700 dark:text-emerald-300">신규 추가</p>
                                    <p className="mt-1 text-xl font-black text-emerald-800 dark:text-emerald-200 tabular-nums">+{inspection.safeMergePreview.newCount.toLocaleString()}건</p>
                                </div>
                                <div className="rounded-xl border border-sky-200 bg-sky-50 px-3.5 py-3 dark:border-sky-500/30 dark:bg-sky-950/30">
                                    <p className="text-[11px] font-bold text-sky-700 dark:text-sky-300">최신본 갱신</p>
                                    <p className="mt-1 text-xl font-black text-sky-800 dark:text-sky-200 tabular-nums">{inspection.safeMergePreview.updateCount.toLocaleString()}건</p>
                                </div>
                                <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 dark:border-amber-500/30 dark:bg-amber-950/30">
                                    <p className="text-[11px] font-bold text-amber-700 dark:text-amber-300">기존 PC 기록 보호</p>
                                    <p className="mt-1 text-xl font-black text-amber-800 dark:text-amber-200 tabular-nums">{inspection.safeMergePreview.protectedLocalCount.toLocaleString()}건</p>
                                </div>
                                <div className="rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-3 dark:border-indigo-500/30 dark:bg-indigo-950/30">
                                    <p className="text-[11px] font-bold text-indigo-700 dark:text-indigo-300">복원 후 예상 총계</p>
                                    <p className="mt-1 text-xl font-black text-indigo-800 dark:text-indigo-200 tabular-nums">{(workerRecords.length + inspection.safeMergePreview.newCount).toLocaleString()}건</p>
                                </div>
                            </div>

                            {inspection.workspaceSummary && (inspection.workspaceSummary.hasSettings || inspection.workspaceSummary.safetyCheckCount > 0 || inspection.workspaceSummary.operationalKeyCount > 0) && (
                                <div className="space-y-2 rounded-xl border border-indigo-200 bg-indigo-50/50 p-3.5 dark:border-indigo-500/30 dark:bg-indigo-950/20">
                                    <p className="text-xs font-black text-indigo-900 dark:text-indigo-200">함께 복원할 현장 설정 · 운영 자료</p>
                                    <div className="grid gap-2 sm:grid-cols-3 text-xs font-bold text-slate-700 dark:text-slate-200">
                                        {inspection.workspaceSummary.hasSettings && (
                                            <label className="flex cursor-pointer items-center gap-2 rounded-lg bg-white/80 px-3 py-2 dark:bg-slate-900/70">
                                                <input type="checkbox" checked={restoreSettingsOption} onChange={(e) => setRestoreSettingsOption(e.target.checked)} />
                                                <span>현장 설정{inspection.workspaceSummary.siteName ? ` (${inspection.workspaceSummary.siteName})` : ''}</span>
                                            </label>
                                        )}
                                        {inspection.workspaceSummary.safetyCheckCount > 0 && (
                                            <label className="flex cursor-pointer items-center gap-2 rounded-lg bg-white/80 px-3 py-2 dark:bg-slate-900/70">
                                                <input type="checkbox" checked={restoreSafetyChecksOption} onChange={(e) => setRestoreSafetyChecksOption(e.target.checked)} />
                                                <span>안전점검 일지 ({inspection.workspaceSummary.safetyCheckCount}건)</span>
                                            </label>
                                        )}
                                        {inspection.workspaceSummary.operationalKeyCount > 0 && (
                                            <label className="flex cursor-pointer items-center gap-2 rounded-lg bg-white/80 px-3 py-2 dark:bg-slate-900/70">
                                                <input type="checkbox" checked={restoreOperationalOption} onChange={(e) => setRestoreOperationalOption(e.target.checked)} />
                                                <span>지적·사고·교육 자료 ({inspection.workspaceSummary.operationalKeyCount}종)</span>
                                            </label>
                                        )}
                                    </div>
                                    <p className="text-[11px] font-semibold text-indigo-700/85 dark:text-indigo-300/85">분석 서비스 연결키는 기존 PC 값을 유지하며 백업으로 덮어쓰지 않습니다.</p>
                                </div>
                            )}

                            {(inspection.legacyRecoveryNote || inspection.largeRecoveryNote) && (
                                <div className="space-y-1 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs font-semibold text-slate-700 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-200">
                                    {inspection.legacyRecoveryNote && <p>{inspection.legacyRecoveryNote}</p>}
                                    {inspection.largeRecoveryNote && <p>{inspection.largeRecoveryNote}</p>}
                                </div>
                            )}

                            {inspection.warnings.length > 0 && (
                                <div className="rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 dark:border-amber-500/30 dark:bg-amber-950/30">
                                    <p className="text-xs font-black text-amber-900 dark:text-amber-200">주의 안내 ({inspection.warnings.length}건)</p>
                                    <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[11px] font-semibold text-amber-900 dark:text-amber-100">
                                        {inspection.warnings.slice(0, 6).map((warning, idx) => (
                                            <li key={`${idx}-${warning.slice(0, 12)}`}>{warning}</li>
                                        ))}
                                    </ul>
                                </div>
                            )}

                            <button
                                type="button"
                                onClick={() => setShowDiagnostics((value) => !value)}
                                className="text-xs font-bold text-slate-500 underline-offset-2 hover:text-slate-800 hover:underline dark:text-slate-400 dark:hover:text-slate-200"
                            >
                                {showDiagnostics ? '세부 진단 내역 접기' : '세부 진단 내역 펼치기'}
                            </button>
                            {showDiagnostics && (
                                <pre className="max-h-56 overflow-auto whitespace-pre-wrap rounded-xl border border-slate-200 bg-slate-950 p-3.5 text-[11px] leading-5 text-slate-100 dark:border-slate-700">
                                    {inspection.validation.details}
                                </pre>
                            )}

                            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-slate-200 pt-4 dark:border-slate-700">
                                <button
                                    type="button"
                                    disabled={isCommitting}
                                    onClick={() => { setInspection(null); setSelectedFile(null); }}
                                    className="min-h-[44px] rounded-xl border border-slate-300 px-4 py-2 text-xs sm:text-sm font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-200 dark:hover:bg-slate-800"
                                >
                                    복원 취소
                                </button>
                                <button
                                    type="button"
                                    disabled={isCommitting}
                                    onClick={() => void handleCommitRestore()}
                                    className="min-h-[44px] rounded-xl bg-emerald-600 px-6 py-2.5 text-xs sm:text-sm font-black text-white shadow-md transition-colors hover:bg-emerald-700 disabled:opacity-50"
                                >
                                    {isCommitting ? '안전하게 저장 중…' : '안전하게 합산 복원 실행'}
                                </button>
                            </div>
                        </div>
                    )}

                    {/* Commit Completed Summary Card */}
                    {commitSummary && (
                        <div role="status" className="space-y-3 rounded-2xl border border-emerald-300 bg-emerald-50 p-5 text-emerald-950 dark:border-emerald-500/40 dark:bg-emerald-950/35 dark:text-emerald-100">
                            <h4 className="text-base font-black">백업 복원이 완료되었습니다</h4>
                            <p className="text-xs font-semibold leading-5">
                                {commitSummary.fileName} · 신규 <strong>{commitSummary.newCount.toLocaleString()}건</strong>, 갱신 <strong>{commitSummary.updatedCount.toLocaleString()}건</strong>, 기존 PC 보호 <strong>{commitSummary.protectedLocalCount.toLocaleString()}건</strong>, 제외 {commitSummary.excludedCount.toLocaleString()}건 · 복원 후 예상 총계 <strong>{commitSummary.totalAfter.toLocaleString()}건</strong>
                            </p>
                            {(commitSummary.restoredSettings || commitSummary.restoredSafetyChecks > 0 || commitSummary.restoredOperationalKeys > 0) && (
                                <p className="text-xs font-bold">
                                    함께 복원됨: {commitSummary.restoredSettings ? '현장 설정 ' : ''}{commitSummary.restoredSafetyChecks > 0 ? `안전점검 ${commitSummary.restoredSafetyChecks}건 ` : ''}{commitSummary.restoredOperationalKeys > 0 ? `운영 자료 ${commitSummary.restoredOperationalKeys}종` : ''}
                                </p>
                            )}
                            {commitSummary.archiveReceiptNote && (
                                <p className="text-xs font-semibold opacity-90">{commitSummary.archiveReceiptNote}</p>
                            )}
                            <div className="flex flex-wrap gap-2">
                                {onNavigateToPage && (
                                    <button
                                        type="button"
                                        onClick={() => onNavigateToPage('ocr-analysis')}
                                        className="min-h-[38px] rounded-xl bg-emerald-700 px-4 py-1.5 text-xs font-black text-white hover:bg-emerald-800"
                                    >
                                        위험성평가 기록 확인
                                    </button>
                                )}
                                <button
                                    type="button"
                                    onClick={() => setCommitSummary(null)}
                                    className="min-h-[38px] rounded-xl border border-emerald-400 bg-white/80 px-4 py-1.5 text-xs font-bold text-emerald-900 dark:bg-slate-900 dark:text-emerald-100"
                                >
                                    확인
                                </button>
                            </div>
                        </div>
                    )}
                </div>
            )}

            {/* TAB 3: ENCRYPTED PC ARCHIVE */}
            {activeTab === 'archive' && (
                <div className="space-y-3">
                    <p className="text-xs font-semibold leading-5 text-slate-600 dark:text-slate-300">
                        수백 MB 이상의 월별 백업은 운영 저장소에 한꺼번에 올리지 않고, PC 폴더에 기록별 AES-256-GCM 암호화 보관함으로 나누어 저장한 뒤 필요한 기록만 1건씩 열람·작업 재개할 수 있습니다.
                    </p>
                    <LocalBackupArchivePanel
                        defaultOpen
                        workingRecords={workerRecords}
                        onResume={onResumeArchiveRecord}
                    />
                </div>
            )}
        </div>
    );
};

export default BackupRestoreCenter;
