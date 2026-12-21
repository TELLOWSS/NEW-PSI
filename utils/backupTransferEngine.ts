import type { WorkerRecord } from '../types';
import { normalizeArchiveWorkDate } from './archiveWorkResume';
import {
    analyzeBackupImport,
    BACKUP_HARD_FILE_LIMIT_BYTES,
    BACKUP_LARGE_FILE_WARNING_BYTES,
    BACKUP_STREAMING_RECOVERY_THRESHOLD_BYTES,
    createBackupEnvelope,
    resolveBackupPayload,
    type BackupImportAnalysis,
} from './backupDataQuality';
import { selectSafeBackupImports, selectSafeLegacyBackupImports, type SafeLegacyBackupImportSelection } from './backupMerge';
import { migrateLegacyBackupRecords } from './legacyBackupMigration';
import {
    buildMonthlyArchiveManifest,
    getMonthlyArchiveRecordMonth,
    getNextMonthlyArchiveGeneration,
    saveMonthlyArchiveRegistryEntry,
    verifyMonthlyArchiveMetadata,
    verifyMonthlyArchiveRecords,
    type MonthlyArchiveManifest,
} from './monthlyArchive';
import { recoverBackupRecordsWithoutImages } from './streamingBackupRecovery';
import {
    summarizeWorkspaceSnapshot,
    type PsiWorkspaceSnapshot,
    type WorkspaceSnapshotSummary,
} from './workspaceBackupSnapshot';

type BackupWritableTarget = {
    write: (data: string | Blob) => Promise<void>;
    close: () => Promise<void>;
    abort?: () => Promise<void>;
};

type BackupFileHandle = {
    name?: string;
    createWritable: () => Promise<BackupWritableTarget>;
    getFile?: () => Promise<File>;
};

type BackupSaveFilePickerWindow = Window & {
    showSaveFilePicker?: (options: {
        suggestedName?: string;
        types?: Array<{
            description: string;
            accept: Record<string, string[]>;
        }>;
    }) => Promise<BackupFileHandle>;
};

export interface BrowserStorageHealth {
    supported: boolean;
    usageBytes: number;
    quotaBytes: number;
    usagePercent: number;
}

export interface BackupTransferProgress {
    phase: 'preparing' | 'hashing' | 'writing' | 'parsing' | 'validating' | 'complete';
    current: number;
    total: number;
    percent: number;
    message: string;
}

export interface BackupExportOptions {
    mode: 'full' | 'monthly';
    records: WorkerRecord[];
    periodMonth?: string;
    workspaceSnapshot?: PsiWorkspaceSnapshot;
    onProgress?: (progress: BackupTransferProgress) => void;
    preferFilePicker?: boolean;
}

export interface BackupExportResult {
    status: 'saved' | 'downloaded' | 'cancelled';
    fileName: string;
    byteSize: number;
    recordCount: number;
    monthlyArchive?: MonthlyArchiveManifest;
    includedWorkspaceSnapshot: boolean;
}

export interface BackupRestoreInspectionResult {
    status: 'ready' | 'blocked' | 'needs-streaming-confirmation' | 'error';
    fileName: string;
    fileSize: number;
    schemaVersion: string;
    largeFileWarning: boolean;
    hardLimitExceeded?: boolean;
    streamingUsed: boolean;
    validation?: BackupImportAnalysis;
    safeMergePreview?: {
        safeImportRecords: WorkerRecord[];
        newCount: number;
        updateCount: number;
        protectedLocalCount: number;
    };
    legacySafety?: SafeLegacyBackupImportSelection;
    legacyRecoveryNote: string;
    largeRecoveryNote: string;
    monthlyArchive?: MonthlyArchiveManifest;
    verifiedArchiveEntry?: MonthlyArchiveManifest & { byteSize: number; verifiedAt: string };
    workspaceSnapshot?: PsiWorkspaceSnapshot;
    workspaceSummary?: WorkspaceSnapshotSummary;
    errorMessage?: string;
    blockerReasons: string[];
    warnings: string[];
}

export const formatBackupFileSize = (bytes: number): string => {
    if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
    if (bytes < 1024) return `${Math.round(bytes)} B`;
    if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
    if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
};

const yieldToBrowser = (): Promise<void> => new Promise((resolve) => {
    if (typeof window !== 'undefined' && typeof window.setTimeout === 'function') {
        window.setTimeout(resolve, 0);
    } else {
        setTimeout(resolve, 0);
    }
});

export const estimateBrowserStorageHealth = async (): Promise<BrowserStorageHealth> => {
    if (typeof navigator === 'undefined' || !navigator.storage?.estimate) {
        return { supported: false, usageBytes: 0, quotaBytes: 0, usagePercent: 0 };
    }
    try {
        const estimate = await navigator.storage.estimate();
        const usageBytes = Math.max(0, Number(estimate.usage || 0));
        const quotaBytes = Math.max(0, Number(estimate.quota || 0));
        const usagePercent = quotaBytes > 0 ? Math.min(100, Number(((usageBytes / quotaBytes) * 100).toFixed(1))) : 0;
        return { supported: true, usageBytes, quotaBytes, usagePercent };
    } catch {
        return { supported: false, usageBytes: 0, quotaBytes: 0, usagePercent: 0 };
    }
};

export const buildBackupJsonPrefix = (
    records: WorkerRecord[],
    options: { monthlyArchive?: MonthlyArchiveManifest; workspaceSnapshot?: PsiWorkspaceSnapshot } = {},
): string => {
    const envelope = createBackupEnvelope(records, new Date(), {
        monthlyArchive: options.monthlyArchive,
        workspaceSnapshot: options.workspaceSnapshot,
    });
    const metadata: Partial<ReturnType<typeof createBackupEnvelope>> = { ...envelope };
    delete metadata.records;

    const metadataJson = JSON.stringify(metadata, null, 2);
    const closingBraceIndex = metadataJson.lastIndexOf('\n}');
    const metadataWithoutClosingBrace = closingBraceIndex >= 0
        ? metadataJson.slice(0, closingBraceIndex)
        : metadataJson.replace(/\}$/, '');

    return `${metadataWithoutClosingBrace},\n  "records": [\n`;
};

export const writeBackupJsonChunks = async (
    records: WorkerRecord[],
    writeChunk: (chunk: string) => Promise<void>,
    onProgress?: (writtenRecords: number, totalRecords: number) => void,
    options: { monthlyArchive?: MonthlyArchiveManifest; workspaceSnapshot?: PsiWorkspaceSnapshot } = {},
): Promise<void> => {
    await writeChunk(buildBackupJsonPrefix(records, options));

    for (let index = 0; index < records.length; index += 1) {
        let recordJson = '';
        try {
            recordJson = JSON.stringify(records[index]);
        } catch (error) {
            const message = error instanceof Error ? error.message : String(error || '알 수 없는 오류');
            throw new Error(`백업 ${index + 1}번째 기록 변환 실패: ${message}`);
        }

        await writeChunk(`${index > 0 ? ',\n' : ''}${recordJson}`);

        const writtenRecords = index + 1;
        if (writtenRecords === 1 || writtenRecords % 20 === 0 || writtenRecords === records.length) {
            onProgress?.(writtenRecords, records.length);
            await yieldToBrowser();
        }
    }

    await writeChunk('\n  ]\n}\n');
};

const triggerBrowserDownload = (blob: Blob, fileName: string) => {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
};

export const exportBackupRecordsToFile = async (
    options: BackupExportOptions,
): Promise<BackupExportResult> => {
    const {
        mode,
        records,
        periodMonth,
        workspaceSnapshot,
        onProgress,
        preferFilePicker = true,
    } = options;

    const targetRecords = mode === 'monthly'
        ? records.filter((record) => getMonthlyArchiveRecordMonth(record) === periodMonth)
        : records;

    if (mode === 'monthly' && !periodMonth) {
        throw new Error('월 마감 백업 대상 월을 선택해 주세요.');
    }
    if (targetRecords.length === 0) {
        throw new Error(mode === 'monthly' ? `${periodMonth}에 해당하는 기록이 없습니다.` : '내보낼 분석 기록이 없습니다.');
    }

    const generation = mode === 'monthly' && periodMonth ? getNextMonthlyArchiveGeneration(periodMonth) : 0;
    const provisionalName = mode === 'monthly' && periodMonth
        ? `PSI_월마감_${periodMonth}_G${String(generation).padStart(3, '0')}.json`
        : `PSI_Backup_${new Date().toISOString().slice(0, 10)}.json`;

    let selectedFileHandle: BackupFileHandle | null = null;
    const saveFilePicker = preferFilePicker && typeof window !== 'undefined'
        ? (window as BackupSaveFilePickerWindow).showSaveFilePicker
        : undefined;

    if (saveFilePicker) {
        try {
            selectedFileHandle = await saveFilePicker({
                suggestedName: provisionalName,
                types: [{
                    description: mode === 'monthly' ? 'NEW-PSI 월 마감 백업 JSON' : 'NEW-PSI 전체 백업 JSON',
                    accept: { 'application/json': ['.json'] },
                }],
            });
        } catch (pickerError) {
            const pickerErrorName = pickerError instanceof DOMException
                ? pickerError.name
                : String((pickerError as { name?: unknown })?.name || '');
            if (pickerErrorName === 'AbortError') {
                return {
                    status: 'cancelled',
                    fileName: provisionalName,
                    byteSize: 0,
                    recordCount: 0,
                    includedWorkspaceSnapshot: false,
                };
            }
            console.warn('[PSI][Backup] 파일 저장 선택창을 사용할 수 없어 브라우저 다운로드로 전환합니다.', pickerError);
        }
    }

    let manifest: MonthlyArchiveManifest | undefined;
    let finalFileName = selectedFileHandle?.name || provisionalName;
    const includeSnapshot = mode === 'full' && Boolean(workspaceSnapshot);

    if (mode === 'monthly' && periodMonth) {
        onProgress?.({
            phase: 'hashing',
            current: 0,
            total: targetRecords.length,
            percent: 5,
            message: `${periodMonth} 월 마감 위변조 확인값을 계산하고 있습니다.`,
        });
        const built = await buildMonthlyArchiveManifest({
            records: targetRecords,
            periodMonth,
            generation,
            fileName: provisionalName,
        });
        finalFileName = selectedFileHandle?.name
            || `PSI_월마감_${periodMonth}_G${String(generation).padStart(3, '0')}_${built.manifest.contentRootHash.slice(0, 8)}.json`;
        manifest = { ...built.manifest, fileName: finalFileName };
    }

    const writeOptions = mode === 'monthly'
        ? { monthlyArchive: manifest }
        : { workspaceSnapshot: includeSnapshot ? workspaceSnapshot : undefined };

    if (selectedFileHandle) {
        let writable: BackupWritableTarget | null = null;
        try {
            writable = await selectedFileHandle.createWritable();
            onProgress?.({
                phase: 'writing',
                current: 0,
                total: targetRecords.length,
                percent: 10,
                message: `기록 ${targetRecords.length}건을 PC 파일에 안전하게 저장 중입니다.`,
            });
            await writeBackupJsonChunks(
                targetRecords,
                (chunk) => writable!.write(chunk),
                (written, total) => onProgress?.({
                    phase: 'writing',
                    current: written,
                    total,
                    percent: Math.min(99, Math.round((written / Math.max(1, total)) * 90) + 10),
                    message: `${written}/${total}건 저장 중입니다.`,
                }),
                writeOptions,
            );
            await writable.close();
            const savedFile = selectedFileHandle.getFile ? await selectedFileHandle.getFile().catch(() => null) : null;
            const byteSize = savedFile?.size || 0;
            if (manifest) {
                saveMonthlyArchiveRegistryEntry({
                    ...manifest,
                    status: 'saved-needs-verification',
                    ...(byteSize > 0 ? { byteSize } : {}),
                });
            }
            onProgress?.({
                phase: 'complete',
                current: targetRecords.length,
                total: targetRecords.length,
                percent: 100,
                message: `${finalFileName} 저장 완료`,
            });
            return {
                status: 'saved',
                fileName: finalFileName,
                byteSize,
                recordCount: targetRecords.length,
                monthlyArchive: manifest,
                includedWorkspaceSnapshot: includeSnapshot,
            };
        } catch (pickerError) {
            if (writable?.abort) {
                await writable.abort().catch(() => undefined);
            }
            const pickerErrorName = pickerError instanceof DOMException
                ? pickerError.name
                : String((pickerError as { name?: unknown })?.name || '');
            if (pickerErrorName === 'AbortError') {
                return {
                    status: 'cancelled',
                    fileName: finalFileName,
                    byteSize: 0,
                    recordCount: 0,
                    includedWorkspaceSnapshot: false,
                };
            }
            console.warn('[PSI][Backup] 직접 쓰기에 실패하여 브라우저 다운로드로 전환합니다.', pickerError);
        }
    }

    onProgress?.({
        phase: 'writing',
        current: 0,
        total: targetRecords.length,
        percent: 10,
        message: `브라우저 다운로드 파일(${targetRecords.length}건)을 조립 중입니다.`,
    });
    await yieldToBrowser();

    const parts: BlobPart[] = [];
    await writeBackupJsonChunks(
        targetRecords,
        async (chunk) => {
            parts.push(chunk);
        },
        (written, total) => onProgress?.({
            phase: 'writing',
            current: written,
            total,
            percent: Math.min(98, Math.round((written / Math.max(1, total)) * 88) + 10),
            message: `${written}/${total}건 묶는 중입니다.`,
        }),
        writeOptions,
    );

    const blob = new Blob(parts, { type: 'application/json;charset=utf-8' });
    triggerBrowserDownload(blob, finalFileName);
    if (manifest) {
        saveMonthlyArchiveRegistryEntry({
            ...manifest,
            status: 'download-requested',
            byteSize: blob.size,
        });
    }
    onProgress?.({
        phase: 'complete',
        current: targetRecords.length,
        total: targetRecords.length,
        percent: 100,
        message: `${finalFileName} 다운로드 요청 완료`,
    });
    return {
        status: 'downloaded',
        fileName: finalFileName,
        byteSize: blob.size,
        recordCount: targetRecords.length,
        monthlyArchive: manifest,
        includedWorkspaceSnapshot: includeSnapshot,
    };
};

export const inspectBackupFileForRestore = async (
    file: File,
    existingRecords: WorkerRecord[],
    options: {
        allowStreamingWithoutImages?: boolean;
        today?: Date;
        onProgress?: (progress: BackupTransferProgress) => void;
    } = {},
): Promise<BackupRestoreInspectionResult> => {
    const baseResult: BackupRestoreInspectionResult = {
        status: 'error',
        fileName: file.name || 'backup.json',
        fileSize: file.size || 0,
        schemaVersion: 'unknown',
        largeFileWarning: file.size >= BACKUP_LARGE_FILE_WARNING_BYTES,
        streamingUsed: false,
        legacyRecoveryNote: '',
        largeRecoveryNote: '',
        blockerReasons: [],
        warnings: [],
    };

    if (file.size >= BACKUP_HARD_FILE_LIMIT_BYTES) {
        const reason = `파일 크기(${formatBackupFileSize(file.size)})가 브라우저 안전 한도(${formatBackupFileSize(BACKUP_HARD_FILE_LIMIT_BYTES)})를 초과했습니다. 월별 파일로 나누어 순서대로 복원해 주세요.`;
        return {
            ...baseResult,
            status: 'blocked',
            hardLimitExceeded: true,
            blockerReasons: [reason],
            warnings: [reason],
        };
    }

    if (file.size >= BACKUP_STREAMING_RECOVERY_THRESHOLD_BYTES && !options.allowStreamingWithoutImages) {
        return {
            ...baseResult,
            status: 'needs-streaming-confirmation',
            warnings: [
                `초대용량 백업(${formatBackupFileSize(file.size)})은 브라우저 중단을 막기 위해 원본·프로필 이미지를 제외한 스트리밍 핵심 복구로 진행하거나, PC 암호화 보관함에서 1건씩 열람하는 것을 권장합니다.`,
            ],
        };
    }

    let records: unknown[] = [];
    let schemaVersion = 'unknown';
    let monthlyArchive: MonthlyArchiveManifest | undefined;
    let workspaceSnapshot: PsiWorkspaceSnapshot | undefined;
    let streamedContentRootHash = '';
    let largeRecoveryNote = '';
    let streamingUsed = false;

    try {
        if (file.size >= BACKUP_STREAMING_RECOVERY_THRESHOLD_BYTES) {
            streamingUsed = true;
            options.onProgress?.({
                phase: 'parsing',
                current: 0,
                total: file.size,
                percent: 5,
                message: '초대용량 백업을 순차 판독하고 있습니다. 창을 닫지 마세요.',
            });
            const recovered = await recoverBackupRecordsWithoutImages(file, {
                onProgress: ({ bytesRead, totalBytes, recoveredRecords }) => {
                    const percent = totalBytes > 0 ? Math.min(80, Math.round((bytesRead / totalBytes) * 80)) : 0;
                    options.onProgress?.({
                        phase: 'parsing',
                        current: bytesRead,
                        total: totalBytes,
                        percent,
                        message: `순차 판독 ${percent}% · ${recoveredRecords}건 확인`,
                    });
                },
            });
            records = recovered.records;
            schemaVersion = 'psi-backup/v2-streaming-metadata-recovery';
            largeRecoveryNote = `원본·프로필 이미지 문자 약 ${formatBackupFileSize(recovered.removedImageCharacters)}를 제외하고 핵심 기록을 추출했습니다.`;
            monthlyArchive = recovered.monthlyArchive;
            streamedContentRootHash = recovered.contentRootHash || '';
        } else {
            options.onProgress?.({
                phase: 'parsing',
                current: 0,
                total: file.size,
                percent: 15,
                message: baseResult.largeFileWarning
                    ? `대용량 파일(${formatBackupFileSize(file.size)})을 안전하게 읽는 중입니다.`
                    : '백업 파일을 읽고 형식을 검사하는 중입니다.',
            });
            await yieldToBrowser();

            let parsed: unknown;
            try {
                const rawText = (await file.text()).replace(/^\uFEFF/, '');
                parsed = JSON.parse(rawText);
            } catch {
                return {
                    ...baseResult,
                    status: 'error',
                    errorMessage: '선택한 파일이 올바른 백업 JSON 형식이 아니거나 손상되었습니다. 파일을 다시 확인해 주세요.',
                    blockerReasons: ['올바른 백업 JSON 형식이 아닙니다.'],
                };
            }

            const resolved = resolveBackupPayload(parsed);
            records = resolved.records;
            schemaVersion = resolved.schemaVersion;
            monthlyArchive = resolved.monthlyArchive;
            workspaceSnapshot = resolved.workspaceSnapshot;

            if (baseResult.largeFileWarning) {
                largeRecoveryNote = `대용량 백업(${formatBackupFileSize(file.size)})을 이미지 포함 상태로 읽었습니다. 저사양 PC에서는 복원 후 PC 암호화 보관함에 별도 보관하는 것을 권장합니다.`;
            }

            if (monthlyArchive) {
                options.onProgress?.({
                    phase: 'hashing',
                    current: 0,
                    total: records.length,
                    percent: 35,
                    message: '월 마감 파일의 원본 위변조 확인값을 대조하고 있습니다.',
                });
                const originalVerification = await verifyMonthlyArchiveRecords(records as WorkerRecord[], monthlyArchive);
                if (!originalVerification.valid) {
                    const reason = '월 마감 파일 원본 위변조 확인값 불일치로 복원을 중단했습니다. 파일이 변경되었거나 저장 도중 복사되었을 수 있습니다.';
                    return {
                        ...baseResult,
                        schemaVersion,
                        status: 'blocked',
                        monthlyArchive,
                        blockerReasons: [reason],
                        warnings: [reason],
                    };
                }
                streamedContentRootHash = originalVerification.actualHash;
            }
        }

        if (records.length === 0) {
            return {
                ...baseResult,
                schemaVersion,
                status: 'blocked',
                blockerReasons: ['복구 가능한 근로자 기록을 찾지 못했습니다. (배열 또는 records/workerRecords 항목 필요)'],
            };
        }

        options.onProgress?.({
            phase: 'validating',
            current: 0,
            total: records.length,
            percent: 55,
            message: `구형 백업 호환 검사 및 형식 검증 중 (${records.length}건)`,
        });
        const migration = await migrateLegacyBackupRecords(records, {
            preserveExistingEvaluation: true,
            onProgress: (completed, total) => {
                options.onProgress?.({
                    phase: 'validating',
                    current: completed,
                    total,
                    percent: Math.min(82, 55 + Math.round((completed / Math.max(1, total)) * 27)),
                    message: `구형 백업 호환 검사 ${completed}/${total}건`,
                });
            },
        });

        if (migration.report.quarantinedRecordCount > 0) {
            const reasons = migration.report.issues.slice(0, 8).map((issue) => `#${issue.recordIndex}: ${issue.message}`);
            return {
                ...baseResult,
                schemaVersion,
                streamingUsed,
                status: 'blocked',
                blockerReasons: [
                    `구형 백업에 안전하게 변환할 수 없는 항목 ${migration.report.quarantinedRecordCount}건이 있어 전체 복원을 중단했습니다.`,
                    ...reasons,
                ],
                warnings: reasons,
            };
        }

        records = monthlyArchive
            ? migration.records
            : migration.records.map((record) => (record && typeof record === 'object' && !Array.isArray(record)
                ? normalizeArchiveWorkDate(record as Record<string, unknown>)
                : record));

        const legacyRecordCount = records.filter((record) => Boolean((record as WorkerRecord)?.legacyBackup)).length;
        let legacyRecoveryNote = legacyRecordCount > 0
            ? `구형 백업 ${legacyRecordCount}건: 원점수·원등급 보존, 누락 기록 ID ${migration.report.generatedIdCount}건 생성, 이미지 항목 ${migration.report.movedImageCount}건 연결. 재분석·유료 호출 없이 이 기기에서만 처리됩니다.`
            : '';

        const validation = analyzeBackupImport(records, existingRecords, {
            fileName: file.name,
            fileSize: file.size,
            schemaVersion,
            today: options.today,
        });

        const warnings = [...validation.warnings];
        if (validation.blocked) {
            return {
                ...baseResult,
                schemaVersion,
                streamingUsed,
                status: 'blocked',
                validation,
                legacyRecoveryNote,
                largeRecoveryNote,
                monthlyArchive,
                workspaceSnapshot,
                workspaceSummary: summarizeWorkspaceSnapshot(workspaceSnapshot),
                warnings,
                blockerReasons: warnings.length > 0 ? warnings : ['검증을 통과한 유효 기록이 없습니다.'],
            };
        }

        options.onProgress?.({
            phase: 'validating',
            current: validation.validRecords.length,
            total: validation.validRecords.length,
            percent: 90,
            message: '기존 PC 기록과의 중복·보호 범위를 계산하고 있습니다.',
        });
        const legacySafety = await selectSafeLegacyBackupImports(validation.validRecords, existingRecords);
        if (legacySafety.unreadableIncomingImageCount > 0) {
            const reason = `복원 대상 이미지 ${legacySafety.unreadableIncomingImageCount}건의 중복 검사를 완료하지 못해 저장하지 않았습니다.`;
            return {
                ...baseResult,
                schemaVersion,
                streamingUsed,
                status: 'blocked',
                validation,
                legacySafety,
                legacyRecoveryNote,
                largeRecoveryNote,
                blockerReasons: [reason],
                warnings: [...warnings, reason],
            };
        }
        if (legacySafety.unreadableExistingImageCount > 0) {
            const note = `기존 PC 이미지 ${legacySafety.unreadableExistingImageCount}건은 형식을 읽을 수 없어 중복 대조에서 제외되었습니다.`;
            legacyRecoveryNote = [legacyRecoveryNote, note].filter(Boolean).join('\n');
            warnings.push(note);
        }
        if (legacySafety.heldRecordCount > 0) {
            const reason = `기존 PC 기록에 동일 문서 또는 원본이 다른 ID로 저장되어 있습니다 (${legacySafety.heldRecordCount}건). 자동 덮어쓰기를 방지하기 위해 복원을 보류했습니다.`;
            return {
                ...baseResult,
                schemaVersion,
                streamingUsed,
                status: 'blocked',
                validation,
                legacySafety,
                legacyRecoveryNote,
                largeRecoveryNote,
                blockerReasons: [
                    reason,
                    ...legacySafety.matches.slice(0, 8).map((match) => `${match.incomingId} → ${match.existingIds.join(', ')} (${match.reason})`),
                ],
                warnings: [...warnings, reason],
            };
        }

        let verifiedArchiveEntry: (MonthlyArchiveManifest & { byteSize: number; verifiedAt: string }) | undefined;
        if (monthlyArchive) {
            const verification = streamedContentRootHash
                ? {
                    valid: verifyMonthlyArchiveMetadata(validation.validRecords, monthlyArchive)
                        && streamedContentRootHash === monthlyArchive.contentRootHash,
                    actualHash: streamedContentRootHash,
                    actualCount: validation.validRecords.length,
                }
                : await verifyMonthlyArchiveRecords(validation.validRecords, monthlyArchive);
            if (!verification.valid) {
                const reason = `월 마감 파일 위변조 확인값 불일치 (기대 ${monthlyArchive.recordCount}건 / 실제 ${verification.actualCount}건)`;
                return {
                    ...baseResult,
                    schemaVersion,
                    streamingUsed,
                    status: 'blocked',
                    validation,
                    legacySafety,
                    monthlyArchive,
                    blockerReasons: [reason],
                    warnings: [...warnings, reason],
                };
            }
            verifiedArchiveEntry = {
                ...monthlyArchive,
                byteSize: file.size,
                verifiedAt: new Date().toISOString(),
            };
        }

        const safeMerge = selectSafeBackupImports(validation.validRecords, existingRecords);
        const existingIdSet = new Set(existingRecords.map((record) => record.id));
        const newCount = safeMerge.records.filter((record) => !existingIdSet.has(record.id)).length;
        const updateCount = safeMerge.records.length - newCount;

        options.onProgress?.({
            phase: 'complete',
            current: validation.validRecords.length,
            total: validation.validRecords.length,
            percent: 100,
            message: '사전검증 완료 · 복원 내용을 확인해 주세요.',
        });

        return {
            ...baseResult,
            schemaVersion,
            streamingUsed,
            status: 'ready',
            validation,
            safeMergePreview: {
                safeImportRecords: safeMerge.records,
                newCount,
                updateCount,
                protectedLocalCount: safeMerge.protectedLocalCount,
            },
            legacySafety,
            legacyRecoveryNote,
            largeRecoveryNote,
            monthlyArchive,
            verifiedArchiveEntry,
            workspaceSnapshot,
            workspaceSummary: summarizeWorkspaceSnapshot(workspaceSnapshot),
            blockerReasons: [],
            warnings,
        };
    } catch (error) {
        const message = error instanceof Error ? error.message : String(error || '백업 파일 검사 중 오류가 발생했습니다.');
        return {
            ...baseResult,
            schemaVersion,
            streamingUsed,
            status: 'error',
            errorMessage: message,
            blockerReasons: [message],
        };
    }
};
