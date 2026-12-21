import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SafetyCheckRecord, WorkerRecord } from '../types';
import {
    BACKUP_HARD_FILE_LIMIT_BYTES,
    BACKUP_LARGE_FILE_WARNING_BYTES,
    BACKUP_STREAMING_RECOVERY_THRESHOLD_BYTES,
    createBackupEnvelope,
    resolveBackupPayload,
} from '../utils/backupDataQuality';
import { inspectBackupFileForRestore } from '../utils/backupTransferEngine';
import { buildMonthlyArchiveManifest, verifyMonthlyArchiveRecords } from '../utils/monthlyArchive';
import {
    collectWorkspaceSnapshot,
    isWorkspaceSnapshot,
    PSI_WORKSPACE_SNAPSHOT_VERSION,
    restoreWorkspaceSnapshot,
    summarizeWorkspaceSnapshot,
} from '../utils/workspaceBackupSnapshot';

const makeRecord = (id: string, patch: Partial<WorkerRecord> = {}): WorkerRecord => ({
    id,
    name: `근로자-${id}`,
    jobField: '형틀',
    date: '2026-05-15',
    nationality: '대한민국',
    language: 'ko',
    safetyScore: 76,
    safetyLevel: '중급',
    strengths: ['보호구 착용'],
    strengths_native: [],
    weakAreas: ['단부 주의'],
    weakAreas_native: [],
    suggestions: ['안전고리 확인'],
    suggestions_native: [],
    handwrittenAnswers: [{ questionNumber: '1', answerText: '단부 추락 주의', koreanTranslation: '단부 추락 주의' }],
    aiInsights: '점검 완료',
    aiInsights_native: '',
    improvement: '',
    improvement_native: '',
    fullText: '수기 원문 테스트',
    koreanTranslation: '',
    selfAssessedRiskLevel: '중',
    ...patch,
});

const makeSafetyCheck = (id: string): SafetyCheckRecord => ({
    id,
    workerId: 'w-1',
    workerName: '홍길동',
    date: '2026-05-15',
    type: '점검',
    reason: '안전고리 확인',
    inspector: '박성훈',
} as unknown as SafetyCheckRecord);

function createMemoryStorage(): Storage {
    const store = new Map<string, string>();
    return {
        get length() {
            return store.size;
        },
        clear() {
            store.clear();
        },
        getItem(key: string) {
            return store.has(key) ? store.get(key)! : null;
        },
        key(index: number) {
            return Array.from(store.keys())[index] ?? null;
        },
        removeItem(key: string) {
            store.delete(key);
        },
        setItem(key: string, value: string) {
            store.set(key, String(value));
        },
    };
}

describe('workspaceBackupSnapshot', () => {
    beforeEach(() => {
        const storage = createMemoryStorage();
        vi.stubGlobal('window', {
            localStorage: storage,
            dispatchEvent: vi.fn(),
        });
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('strips API keys on collect and preserves existing local API key on restore', () => {
        window.localStorage.setItem('psi_app_settings', JSON.stringify({
            siteName: '용인 테스트 현장',
            siteManager: '김소장',
            safetyManager: '박안전',
            jobFields: ['형틀', '철근'],
            apiKey: 'SECRET-EXPORT-KEY',
        }));
        window.localStorage.setItem('freeApiKey', 'FREE-SECRET');
        window.localStorage.setItem('paidApiKey', 'PAID-SECRET');
        window.localStorage.setItem('psi_site_issues', JSON.stringify([{ id: 'iss-1', title: '난간 보완' }]));

        const snapshot = collectWorkspaceSnapshot([makeSafetyCheck('sc-1')], new Date('2026-06-01T00:00:00Z'));
        expect(isWorkspaceSnapshot(snapshot)).toBe(true);
        expect(snapshot.version).toBe(PSI_WORKSPACE_SNAPSHOT_VERSION);
        expect((snapshot.appSettings as Record<string, unknown>)?.apiKey).toBeUndefined();
        expect(snapshot.operationalStorage?.freeApiKey).toBeUndefined();
        expect(snapshot.operationalStorage?.paidApiKey).toBeUndefined();
        expect(snapshot.operationalStorage?.psi_site_issues).toContain('난간 보완');
        expect(summarizeWorkspaceSnapshot(snapshot)).toEqual({
            hasSettings: true,
            safetyCheckCount: 1,
            operationalKeyCount: 1,
            siteName: '용인 테스트 현장',
        });

        // Simulate clearing operational data while keeping a new local API key
        window.localStorage.clear();
        window.localStorage.setItem('psi_app_settings', JSON.stringify({
            siteName: '빈 현장',
            apiKey: 'LOCAL-KEEP-KEY',
        }));

        const restored = restoreWorkspaceSnapshot(snapshot, {
            restoreSettings: true,
            restoreOperationalData: true,
        });
        expect(restored.restoredSettings).toBe(true);
        expect(restored.restoredKeys).toEqual(['psi_site_issues']);
        const savedSettings = JSON.parse(window.localStorage.getItem('psi_app_settings') || '{}');
        expect(savedSettings.siteName).toBe('용인 테스트 현장');
        expect(savedSettings.apiKey).toBe('LOCAL-KEEP-KEY');
    });

    it('includes workspaceSnapshot only in full backup envelopes, never in monthly archives', async () => {
        const records = [makeRecord('r-1')];
        const snapshot = collectWorkspaceSnapshot([makeSafetyCheck('sc-1')], new Date('2026-06-01T00:00:00Z'));

        const fullEnvelope = createBackupEnvelope(records, new Date('2026-06-01T00:00:00Z'), {
            workspaceSnapshot: snapshot,
        });
        const resolvedFull = resolveBackupPayload(JSON.parse(JSON.stringify(fullEnvelope)));
        expect(resolvedFull.workspaceSnapshot?.version).toBe(PSI_WORKSPACE_SNAPSHOT_VERSION);

        const builtMonthly = await buildMonthlyArchiveManifest({
            records,
            periodMonth: '2026-05',
            generation: 1,
            fileName: 'monthly.json',
            now: new Date('2026-06-01T00:00:00Z'),
        });
        const monthlyEnvelope = createBackupEnvelope(records, new Date('2026-06-01T00:00:00Z'), {
            monthlyArchive: builtMonthly.manifest,
            workspaceSnapshot: snapshot,
        });
        expect(monthlyEnvelope.workspaceSnapshot).toBeUndefined();
        const verified = await verifyMonthlyArchiveRecords(monthlyEnvelope.records, builtMonthly.manifest);
        expect(verified.valid).toBe(true);
    });
});

describe('inspectBackupFileForRestore tiered policy', () => {
    it('supports standard restore and detects protected local records on repeat import', async () => {
        const existing = [makeRecord('dup-1', {
            auditTrail: [{ stage: 'correction', timestamp: '2026-06-02T00:00:00Z', actor: 'manager', note: '최신 수정' }],
        })];
        const incomingEnvelope = createBackupEnvelope([
            makeRecord('dup-1', {
                auditTrail: [{ stage: 'ocr', timestamp: '2026-05-15T00:00:00Z', actor: 'ai', note: '이전 원본' }],
            }),
            makeRecord('new-1'),
        ], new Date('2026-06-01T00:00:00Z'));
        const file = new File([JSON.stringify(incomingEnvelope)], 'PSI_Backup.json', { type: 'application/json' });

        const result = await inspectBackupFileForRestore(file, existing, {
            today: new Date('2026-12-21T00:00:00Z'),
        });
        expect(result.status).toBe('ready');
        expect(result.safeMergePreview?.newCount).toBe(1);
        expect(result.safeMergePreview?.updateCount).toBe(0);
        expect(result.safeMergePreview?.protectedLocalCount).toBe(1);
    });

    it('allows 50~300 MiB large files (e.g. 52 MiB) instead of hard-blocking them', async () => {
        const jsonBody = JSON.stringify(createBackupEnvelope([makeRecord('large-52m')], new Date('2026-06-01T00:00:00Z')));
        const fakeLargeFile = {
            name: 'may_2026_52mb.json',
            size: BACKUP_LARGE_FILE_WARNING_BYTES + 2 * 1024 * 1024,
            text: async () => jsonBody,
        } as unknown as File;

        const result = await inspectBackupFileForRestore(fakeLargeFile, [], {
            today: new Date('2026-12-21T00:00:00Z'),
        });
        expect(result.status).toBe('ready');
        expect(result.largeFileWarning).toBe(true);
        expect(result.safeMergePreview?.newCount).toBe(1);
        expect(result.largeRecoveryNote).toContain('대용량 백업');
    });

    it('requests streaming confirmation at >= 300 MiB and blocks at >= 1536 MiB', async () => {
        const streamingFile = {
            name: 'huge_310mb.json',
            size: BACKUP_STREAMING_RECOVERY_THRESHOLD_BYTES + 10 * 1024 * 1024,
            text: async () => '',
        } as unknown as File;
        const streamingCheck = await inspectBackupFileForRestore(streamingFile, []);
        expect(streamingCheck.status).toBe('needs-streaming-confirmation');

        const overLimitFile = {
            name: 'too_big.json',
            size: BACKUP_HARD_FILE_LIMIT_BYTES + 1,
            text: async () => '',
        } as unknown as File;
        const overLimitCheck = await inspectBackupFileForRestore(overLimitFile, []);
        expect(overLimitCheck.status).toBe('blocked');
        expect(overLimitCheck.hardLimitExceeded).toBe(true);
    });

    it('returns a clear Korean error for corrupted or non-JSON files', async () => {
        const badFile = new File(['{ broken json'], 'corrupt.json', { type: 'application/json' });
        const result = await inspectBackupFileForRestore(badFile, []);
        expect(result.status).toBe('error');
        expect(result.errorMessage).toContain('올바른 백업 JSON');
    });
});
