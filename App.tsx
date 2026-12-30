import './components/shell/FieldFocus.css';
import { StatisticsAccess } from './components/analytics/StatisticsAccess';
import { paperTask, getOcrReviewEntry, getWorkerListEntry, resolveFieldFlowEntry, type FieldFlowEntry } from './config/psiFieldFlow';
import { nextNexusEntryView } from './utils/nexusEntryView';
import React, { useState, useEffect, useRef, useCallback, useMemo, Component, Suspense, lazy, type ReactNode, type ErrorInfo } from 'react';
import { preserveEvidenceText } from './utils/evidenceText';
import type { NexusViewState } from './pages/SafetyNexus';
import type { OperationsViewState } from './components/dashboard/PrecisionOperationsBoard';
import { Layout } from './components/Layout';
import { AdminLockScreen } from './components/AdminLockScreen';
import { Spinner } from './components/Spinner';
import type { WorkerRecord, SafetyCheckRecord, Page, ModalState, BriefingData, RiskForecastData, HarnessApprovalState, HarnessRiskDecision, HarnessWorkflowState } from './types';
import { isWorkerVoiceHistoryPreserved } from './utils/workerVoiceFollowup';
import { restoreRecordFromUrl } from './utils/qrUtils';
import { extractMessage } from './utils/errorUtils';
import { appendAuditTrail, appendCorrectionHistory, attachEvidenceHash, deriveCompetencyProfile, deriveIntegrityScore, deriveImportedRecordMetrics, enforceSafetyLevel } from './utils/evidenceUtils';
import { applyIdentityPolicy } from './utils/identityUtils';
import {
    isAdminAuthenticated,
    loginAdmin,
    logoutAdmin,
    refreshAdminAuthentication,
    shouldBypassAdminGuardForSafetyNotice,
    shouldBypassAdminGuardForWorkerTraining,
} from './utils/adminGuard';
import { getSafetyLevelThresholds } from './utils/safetyLevelUtils';
import { useOperationalMode } from './contexts/OperationalModeContext';
import { isPageVisibleByOperationalMode } from './utils/operationalModeUtils';
import { getRouteLabel, isRouteAccessibleInMode } from './config/routeMeta';
import { findTrailBack, positionBelongsToPage, pushTrail, type DashboardPosition, type WorkspacePosition } from './config/psiNavigationTrail';
import { nexusFeatureFlags } from './config/nexusFeatureFlags';
import { useUiAudienceMode } from './hooks/useUiAudienceMode';
import { requestServerOcrAnalysis } from './services/ocrGatewayService';
import { getAiEngineSettings } from './utils/aiEngineSettings';
import { prepareOcrSourceForGateway } from './utils/ocrGatewayPayload';
import { buildReanalysisErrorMessage, isTransientReanalysisError, mergeReanalyzedWorkerRecord } from './utils/ocrReanalysisHelper';
import { selectSafeBackupImports } from './utils/backupMerge';
import {
    applyWorkerUuidPolicy,
    getWorkerMatchScore as getSharedWorkerMatchScore,
    getWorkerUuidValue as getSharedWorkerUuidValue,
    hasAmbiguousStableWorkerMatches,
    isSameWorkerTimeline as isSharedSameWorkerTimeline,
    normalizeWorkerIdentityText,
    normalizeNationality,
} from './utils/workerIdentity';
import { purgeAllRegisteredAppStorage } from './utils/storageRegistry';
import { emitPsiToast } from './utils/psiToast';
import { requestPsiConfirm } from './utils/psiConfirm';
import { mergeAnalyticsWorkerRecords } from './utils/analyticsVerificationScope';
import type { PaperWorkspaceSyncPayload } from './components/ocr/PsiEvidencePanel';
import type { Verdict } from './utils/psiPaperReview';
// Removed checklist imports

const DYNAMIC_IMPORT_RELOAD_KEY = 'psi_dynamic_import_reload_once';
const APP_RUNTIME_RECOVERY_RELOAD_KEY = 'psi_app_runtime_recovery_reload_once';

const isDynamicImportFetchError = (message: string): boolean => {
    const normalized = message.toLowerCase();
    return normalized.includes('failed to fetch dynamically imported module')
        || normalized.includes('importing a module script failed')
        || normalized.includes('dynamically imported module')
        || normalized.includes('chunkloaderror')
        || normalized.includes('loading chunk')
        || normalized.includes('fetch dynamically imported');
};

const isRuntimeInitializationError = (message: string): boolean => {
    const normalized = String(message || '').toLowerCase();
    return normalized.includes('cannot access')
        && normalized.includes('before initialization');
};

const triggerAppRuntimeRecoveryReload = (): boolean => {
    if (typeof window === 'undefined') return false;
    try {
        const hasRetried = sessionStorage.getItem(APP_RUNTIME_RECOVERY_RELOAD_KEY) === '1';
        if (hasRetried) return false;
        sessionStorage.setItem(APP_RUNTIME_RECOVERY_RELOAD_KEY, '1');
        const url = new URL(window.location.href);
        url.searchParams.set('__recover', String(Date.now()));
        window.location.replace(url.toString());
        return true;
    } catch {
        return false;
    }
};

const lazyWithRecovery = <T extends { default: React.ComponentType<any> }>(
    moduleId: string,
    importer: () => Promise<T>,
) => lazy(async () => {
    try {
        const loaded = await importer();
        if (typeof window !== 'undefined') {
            sessionStorage.removeItem(`${DYNAMIC_IMPORT_RELOAD_KEY}:${moduleId}`);
        }
        return loaded;
    } catch (error: unknown) {
        const message = extractMessage(error);
        if (typeof window !== 'undefined' && isDynamicImportFetchError(message)) {
            const retryKey = `${DYNAMIC_IMPORT_RELOAD_KEY}:${moduleId}`;
            const hasRetried = sessionStorage.getItem(retryKey) === '1';
            if (!hasRetried) {
                sessionStorage.setItem(retryKey, '1');
                window.location.reload();
            }
            throw new Error(`동적 모듈 로딩 실패(자동 복구 시도됨): ${message}`);
        }
        throw error instanceof Error ? error : new Error(message);
    }
});

const Dashboard = lazyWithRecovery('Dashboard', () => import('./pages/Dashboard'));
const SafetyNexus = lazyWithRecovery('SafetyNexus', () => import('./pages/SafetyNexus'));
const UnifiedHomeHub = lazyWithRecovery('UnifiedHomeHub', () => import('./components/workspaces/UnifiedHomeHub'));
const UnifiedEducationHub = lazyWithRecovery('UnifiedEducationHub', () => import('./components/workspaces/UnifiedEducationHub'));
const UnifiedInspectionHub = lazyWithRecovery('UnifiedInspectionHub', () => import('./components/workspaces/UnifiedInspectionHub'));
const UnifiedEvidenceReportHub = lazyWithRecovery('UnifiedEvidenceReportHub', () => import('./components/workspaces/UnifiedEvidenceReportHub'));
const SapaDefenseCenter = lazyWithRecovery('SapaDefenseCenter', () => import('./pages/SapaDefenseCenter'));
const OcrAnalysis = lazyWithRecovery('OcrAnalysis', () => import('./pages/OcrAnalysis'));
const AccidentBigDataHub = lazyWithRecovery('AccidentBigDataHub', () => import('./pages/AccidentBigDataHub'));
const EducationReturn = lazyWithRecovery('EducationReturn', () => import('./pages/EducationReturn'));
const MonthlyGuidanceReport = lazyWithRecovery('MonthlyGuidanceReport', () => import('./pages/MonthlyGuidanceReport'));
const A4EducationMaterial = lazyWithRecovery('A4EducationMaterial', () => import('./pages/A4EducationMaterial'));
const WorkerManagement = lazyWithRecovery('WorkerManagement', () => import('./pages/WorkerManagement'));
const PredictiveAnalysis = lazyWithRecovery('PredictiveAnalysis', () => import('./pages/PredictiveAnalysis'));
const SafetyChecks = lazyWithRecovery('SafetyChecks', () => import('./pages/SafetyChecks'));
const PerformanceAnalysis = lazyWithRecovery('PerformanceAnalysis', () => import('./pages/PerformanceAnalysis'));
const SiteIssueManagement = lazyWithRecovery('SiteIssueManagement', () => import('./pages/SiteIssueManagement'));
const Reports = lazyWithRecovery('Reports', () => import('./pages/Reports'));
const Feedback = lazyWithRecovery('Feedback', () => import('./pages/Feedback'));
const Introduction = lazyWithRecovery('Introduction', () => import('./pages/Introduction'));
const IndividualReport = lazyWithRecovery('IndividualReport', () => import('./pages/IndividualReport'));
const Settings = lazyWithRecovery('Settings', () => import('./pages/Settings'));
const AdminTraining = lazyWithRecovery('AdminTraining', () => import('./pages/AdminTraining'));
const WorkerTraining = lazyWithRecovery('WorkerTraining', () => import('./pages/WorkerTraining'));
const WorkerNoticeConfirm = lazyWithRecovery('WorkerNoticeConfirm', () => import('./pages/WorkerNoticeConfirm'));
const SafetyBehaviorManagement = lazyWithRecovery('SafetyBehaviorManagement', () => import('./pages/SafetyBehaviorManagement'));
const SafetyInspector = lazyWithRecovery('SafetyInspector', () => import('./pages/SafetyInspector'));
const FieldSafetyComplianceHub = lazyWithRecovery('FieldSafetyComplianceHub', () => import('./pages/FieldSafetyComplianceHub'));
const SurveyIntelligence = lazyWithRecovery('SurveyIntelligence', () => import('./pages/SurveyIntelligence'));
// Mobile 12-screen components (Phase B-2)
const FieldContextInput = lazyWithRecovery('FieldContextInput', () => import('./pages/FieldContextInput'));
const InterventionCoaching = lazyWithRecovery('InterventionCoaching', () => import('./pages/InterventionCoaching'));
const JudgmentTaggingInput = lazyWithRecovery('JudgmentTaggingInput', () => import('./pages/JudgmentTaggingInput'));
const WorkerHistoryModal = lazyWithRecovery('WorkerHistoryModal', () => import('./components/modals/WorkerHistoryModal').then((m) => ({ default: m.WorkerHistoryModal })));
const RecordDetailModal = lazyWithRecovery('RecordDetailModal', () => import('./components/modals/RecordDetailModal').then((m) => ({ default: m.RecordDetailModal })));

const IDB_NAME = 'PSI_Enterprise_V4';
const IDB_VERSION = 2;
const WORKER_STORE = 'worker_records';
const SAFETY_CHECK_STORE = 'safety_checks';
const SAFETY_LEVEL_MIGRATION_KEY = 'psi_migrated_safety_level_v20260325';
const SAFETY_LEVEL_MIGRATION_REPORT_KEY = 'psi_migrated_safety_level_report_v20260325';

interface ErrorBoundaryProps {
    children?: ReactNode;
}

interface ErrorBoundaryState {
    hasError: boolean;
    error: Error | null;
    errorInfo: ErrorInfo | null;
}

class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
    declare props: ErrorBoundaryProps;
    declare setState: Component<ErrorBoundaryProps, ErrorBoundaryState>['setState'];

    state: ErrorBoundaryState = { hasError: false, error: null, errorInfo: null };

    static getDerivedStateFromError(error: Error): ErrorBoundaryState {
        return { hasError: true, error, errorInfo: null };
    }

    componentDidCatch(error: Error, errorInfo: ErrorInfo) {
        console.error("Uncaught error:", error, errorInfo);
        const message = String(error?.message || error || '');
        if ((isDynamicImportFetchError(message) || isRuntimeInitializationError(message)) && triggerAppRuntimeRecoveryReload()) {
            return;
        }
        this.setState({ errorInfo });
    }

    handleReset = () => {
        this.setState({ hasError: false, error: null, errorInfo: null });
        window.location.reload();
    };

    render() {
        if (this.state.hasError) {
            return (
                <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-4 sm:p-6 text-center animate-fade-in">
                    <div className="bg-white p-6 sm:p-8 rounded-2xl sm:rounded-3xl shadow-2xl max-w-lg w-full border border-slate-200">
                        <div className="w-16 h-16 sm:w-20 sm:h-20 bg-rose-100 text-rose-600 rounded-full flex items-center justify-center mx-auto mb-4 sm:mb-6">
                            <svg className="w-8 h-8 sm:w-10 sm:h-10" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" /></svg>
                        </div>
                        <h2 className="text-xl sm:text-2xl font-black text-slate-900 mb-2">안전 운영 화면을 다시 불러와야 합니다</h2>
                        <p className="text-sm sm:text-base text-slate-500 mb-4 sm:mb-6 font-medium">
                            처리 중 문제가 발생했습니다.<br/>
                            저장 완료 전 입력은 반영되지 않았을 수 있으니, 다시 연 뒤 기록 목록을 확인해 주세요.
                        </p>
                        {isDynamicImportFetchError(String(this.state.error?.message || '')) ? (
                            <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-left text-xs font-semibold text-amber-800">
                                새 버전이 반영되는 동안 연결이 갱신되었습니다. 화면을 다시 불러오면 정상적으로 이어집니다.
                            </div>
                        ) : null}

                        <button
                            type="button"
                            onClick={this.handleReset}
                            className="w-full py-3 sm:py-4 bg-indigo-600 text-white rounded-lg sm:rounded-xl text-sm sm:text-base font-bold shadow-lg hover:bg-indigo-700 transition-all hover:-translate-y-1 flex items-center justify-center gap-2"
                        >
                            <svg className="w-4 h-4 sm:w-5 sm:h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" /></svg>
                            화면 다시 불러오기
                        </button>
                    </div>
                </div>
            );
        }
        return this.props.children;
    }
}

const initDB = () => new Promise<IDBDatabase>((resolve, reject) => {
    if (!window.indexedDB) {
        console.warn("IndexedDB not supported in this environment");
        reject(new Error("IndexedDB not supported"));
        return;
    }
    const r = indexedDB.open(IDB_NAME, IDB_VERSION);
    r.onerror = () => reject(r.error);
    r.onsuccess = () => {
        const db = r.result;
        db.onversionchange = () => db.close();
        resolve(db);
    };
    r.onupgradeneeded = (e: Event) => {
        const req = e.target as IDBOpenDBRequest;
        const db = req.result as IDBDatabase;
        if (!db.objectStoreNames.contains(WORKER_STORE)) {
            db.createObjectStore(WORKER_STORE, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(SAFETY_CHECK_STORE)) {
            db.createObjectStore(SAFETY_CHECK_STORE, { keyPath: 'id' });
        }
    };
});

const loadWorkerRecordsFromDB = async (): Promise<WorkerRecord[]> => {
    const db = await initDB();
    return new Promise<WorkerRecord[]>((resolve, reject) => {
        const tx = db.transaction([WORKER_STORE], 'readonly');
        const store = tx.objectStore(WORKER_STORE);
        const request = store.getAll();
        let records: WorkerRecord[] = [];
        request.onsuccess = (e: Event) => {
            records = (((e.target as IDBRequest).result as WorkerRecord[]) || []);
        };
        request.onerror = () => {
            db.close();
            reject(request.error || new Error('저장된 위험성평가 기록을 읽지 못했습니다.'));
        };
        tx.oncomplete = () => {
            db.close();
            resolve(records);
        };
        tx.onerror = () => {
            db.close();
            reject(tx.error || new Error('위험성평가 기록 불러오기에 실패했습니다.'));
        };
        tx.onabort = () => {
            db.close();
            reject(tx.error || new Error('위험성평가 기록 불러오기가 중단되었습니다.'));
        };
    });
};

const saveRecordToDB = async (record: WorkerRecord): Promise<void> => {
    const db = await initDB();
    await new Promise<void>((resolve, reject) => {
        const tx = db.transaction([WORKER_STORE], 'readwrite');
        const store = tx.objectStore(WORKER_STORE);
        store.put(record);
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onerror = () => { db.close(); reject(tx.error || new Error('위험성평가 기록 저장에 실패했습니다.')); };
        tx.onabort = () => { db.close(); reject(tx.error || new Error('위험성평가 기록 저장이 중단되었습니다.')); };
    });
};

const SAVE_RECORDS_CHUNK_SIZE = 50;

const isQuotaExceededDbError = (error: unknown): boolean => {
    if (!error) return false;
    const name = error instanceof DOMException
        ? error.name
        : String((error as { name?: unknown })?.name || '');
    const message = error instanceof Error
        ? error.message
        : String((error as { message?: unknown })?.message || '');
    return name === 'QuotaExceededError' || /quota|storage.*full/i.test(message);
};

const formatDbWriteError = (error: unknown, fallback: string): Error => {
    if (isQuotaExceededDbError(error)) {
        return new Error('브라우저 저장 공간이 부족해 백업을 모두 저장하지 못했습니다. 기존 데이터는 삭제하지 말고 PC 암호화 보관함을 이용해 주세요.');
    }
    return error instanceof Error ? error : new Error(fallback);
};

const saveRecordsToDB = async (records: WorkerRecord[], expected?: readonly WorkerRecord[]): Promise<void> => {
    if (records.length === 0) return;
    if (!expected && records.length > SAVE_RECORDS_CHUNK_SIZE) {
        for (let offset = 0; offset < records.length; offset += SAVE_RECORDS_CHUNK_SIZE) {
            const chunk = records.slice(offset, offset + SAVE_RECORDS_CHUNK_SIZE);
            await saveRecordsToDB(chunk);
            if (offset + SAVE_RECORDS_CHUNK_SIZE < records.length) {
                await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
            }
        }
        return;
    }
    const db = await initDB();
    await new Promise<void>((resolve, reject) => {
        const tx = db.transaction([WORKER_STORE], 'readwrite');
        const store = tx.objectStore(WORKER_STORE);
        let conflict: Error | undefined;
        for (const record of records) {
            if (!expected) {
                store.put(record);
                continue;
            }
            const read = store.get(record.id);
            read.onsuccess = () => {
                if (conflict) return;
                const stored = read.result as WorkerRecord | undefined;
                const prior = expected.find(item => item.id === record.id);
                // Check and write in one transaction so another tab cannot silently undo a review or reply.
                const previousAnswers = JSON.stringify(prior?.handwrittenAnswers);
                const storedAnswers = JSON.stringify(stored?.handwrittenAnswers);
                if (!stored || !isWorkerVoiceHistoryPreserved(stored, record) ||
                    (previousAnswers !== storedAnswers && JSON.stringify(record.handwrittenAnswers) !== storedAnswers)) {
                    conflict = new Error('다른 화면에서 기록이 변경되었습니다. 화면을 새로 열고 최신 이력에서 다시 저장해 주세요.');
                    tx.abort();
                    return;
                }
                store.put(record);
            };
        }
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onerror = () => { db.close(); reject(formatDbWriteError(tx.error, '백업 일괄 저장 실패')); };
        tx.onabort = () => { db.close(); reject(conflict || formatDbWriteError(tx.error, '백업 일괄 저장이 중단되었습니다.')); };
    });
};

const loadSafetyChecksFromDB = async (): Promise<SafetyCheckRecord[]> => {
    const db = await initDB();
    if (!db.objectStoreNames.contains(SAFETY_CHECK_STORE)) {
        db.close();
        return [];
    }
    return new Promise<SafetyCheckRecord[]>((resolve, reject) => {
        const tx = db.transaction([SAFETY_CHECK_STORE], 'readonly');
        const store = tx.objectStore(SAFETY_CHECK_STORE);
        const request = store.getAll();
        let records: SafetyCheckRecord[] = [];
        request.onsuccess = (e: Event) => {
            records = (((e.target as IDBRequest).result as SafetyCheckRecord[]) || []);
        };
        request.onerror = () => {
            db.close();
            reject(request.error || new Error('안전점검 기록을 읽지 못했습니다.'));
        };
        tx.oncomplete = () => {
            db.close();
            resolve(
                records.sort((a, b) => Number(b.id || 0) - Number(a.id || 0)),
            );
        };
        tx.onerror = () => {
            db.close();
            reject(tx.error || new Error('안전점검 기록 불러오기에 실패했습니다.'));
        };
        tx.onabort = () => {
            db.close();
            reject(tx.error || new Error('안전점검 기록 불러오기가 중단되었습니다.'));
        };
    });
};

const saveSafetyChecksToDB = async (records: SafetyCheckRecord[]): Promise<void> => {
    if (records.length === 0) return;
    const db = await initDB();
    await new Promise<void>((resolve, reject) => {
        const tx = db.transaction([SAFETY_CHECK_STORE], 'readwrite');
        const store = tx.objectStore(SAFETY_CHECK_STORE);
        records.forEach((record) => store.put(record));
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onerror = () => { db.close(); reject(tx.error || new Error('안전점검 기록 저장에 실패했습니다.')); };
        tx.onabort = () => { db.close(); reject(tx.error || new Error('안전점검 기록 저장이 중단되었습니다.')); };
    });
};

const deleteRecordFromDB = async (id: string): Promise<void> => {
    const db = await initDB();
    await new Promise<void>((resolve, reject) => {
        const tx = db.transaction([WORKER_STORE], 'readwrite');
        const store = tx.objectStore(WORKER_STORE);
        store.delete(id);
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onerror = () => { db.close(); reject(tx.error || new Error('위험성평가 기록 삭제에 실패했습니다.')); };
        tx.onabort = () => { db.close(); reject(tx.error || new Error('위험성평가 기록 삭제가 중단되었습니다.')); };
    });
};

const clearDB = async () => {
    try {
        const db = await initDB();
        const storeNames = [WORKER_STORE, SAFETY_CHECK_STORE].filter((name) =>
            db.objectStoreNames.contains(name),
        );
        if (storeNames.length === 0) {
            db.close();
            return true;
        }
        return new Promise((resolve, reject) => {
            const tx = db.transaction(storeNames, 'readwrite');
            for (const name of storeNames) {
                tx.objectStore(name).clear();
            }
            
            tx.oncomplete = () => { db.close(); resolve(true); };
            tx.onerror = (e) => { db.close(); reject(e); };
            tx.onabort = (e) => { db.close(); reject(e); };
        });
    } catch (e) { 
        console.error("Clear DB Error:", e);
        throw e;
    }
};

const normalizeImage = (imgData: unknown): string | undefined => {
    if (!imgData) return undefined;

    let raw = "";
    if (typeof imgData === 'object' && imgData !== null) {
        const obj = imgData as Record<string, unknown>;
        // inlineData 또는 data 필드 추출 (우선순위 유지)
        if (typeof obj.inlineData === 'object' && obj.inlineData !== null) {
            const inlineObj = obj.inlineData as Record<string, unknown>;
            if ('data' in inlineObj && typeof inlineObj.data === 'string') {
                raw = inlineObj.data;
            }
        } else if ('data' in obj && typeof obj.data === 'string') {
            raw = obj.data;
        }
    } else if (typeof imgData === 'string') {
        raw = imgData;
    }

    if (!raw || raw.length < 50) return undefined;

    // 이미 data: URI 형식이면 그대로 반환
    const trimmed = raw.trim();
    if (trimmed.startsWith('data:image')) {
        return trimmed;
    }

    // Base64 헤더 제거 (대소문자 구분 없음)
    const cleanBase64 = raw.replace(/^data:image\/[a-z0-9]+;base64,/i, '').replace(/\s/g, '');
    
    // 최종 검증 (너무 짧은 데이터 제거)
    if (cleanBase64.length < 50) return undefined;
    
    return `data:image/jpeg;base64,${cleanBase64}`;
};

const normalizeIdentityText = (value: unknown): string => {
    return normalizeWorkerIdentityText(value);
};

const getWorkerUuidValue = (record: Partial<WorkerRecord>): string => {
    return getSharedWorkerUuidValue(record);
};

const hasUsableProfileImage = (record: Partial<WorkerRecord>): boolean => {
    return typeof record.profileImage === 'string' && record.profileImage.length > 50;
};

const getComparableDateValue = (date?: string): number => {
    const time = new Date(date || '').getTime();
    return Number.isFinite(time) ? time : 0;
};

const getWorkerMatchScore = (target: Partial<WorkerRecord>, candidate: Partial<WorkerRecord>): number => {
    return getSharedWorkerMatchScore(target, candidate);
};

const findBestWorkerSource = (record: WorkerRecord, existingRecords: WorkerRecord[]): WorkerRecord | null => {
    const candidates = existingRecords.filter((candidate) => candidate.id !== record.id);
    if (hasAmbiguousStableWorkerMatches(record, candidates)) return null;

    return candidates
        .map((candidate) => ({
            candidate,
            score: getWorkerMatchScore(record, candidate),
        }))
        .filter((item) => item.score >= 55)
        .sort((a, b) => {
            if (b.score !== a.score) return b.score - a.score;
            if (Number(hasUsableProfileImage(b.candidate)) !== Number(hasUsableProfileImage(a.candidate))) {
                return Number(hasUsableProfileImage(b.candidate)) - Number(hasUsableProfileImage(a.candidate));
            }
            return getComparableDateValue(b.candidate.date) - getComparableDateValue(a.candidate.date);
        })[0]?.candidate || null;
};

const isSameWorkerTimeline = (base: Partial<WorkerRecord>, candidate: Partial<WorkerRecord>): boolean => {
    return isSharedSameWorkerTimeline(base, candidate);
};

const ensureWorkerUuid = (record: WorkerRecord, existingRecords: WorkerRecord[] = []): WorkerRecord => {
    const existingUuid = getWorkerUuidValue(record);

    if (existingUuid) {
        return applyWorkerUuidPolicy(record);
    }

    const source = findBestWorkerSource(record, existingRecords);
    const sourceUuid = source ? getWorkerUuidValue(source) : '';
    return applyWorkerUuidPolicy(record, sourceUuid);
};

const applyWorkerProfilePolicy = (record: WorkerRecord, existingRecords: WorkerRecord[]): WorkerRecord => {
    const source = findBestWorkerSource(record, existingRecords);
    if (!source) return ensureWorkerUuid(record, existingRecords);

    return ensureWorkerUuid({
        ...record,
        portableWorkerId: record.portableWorkerId || source.portableWorkerId,
        employeeId: record.employeeId || source.employeeId,
        employeeIdGenerated: record.employeeId ? record.employeeIdGenerated : source.employeeIdGenerated,
        employeeIdScope: record.employeeId ? record.employeeIdScope : source.employeeIdScope,
        qrId: record.qrId || source.qrId,
        qrIdGenerated: record.qrId ? record.qrIdGenerated : source.qrIdGenerated,
        profileImage: record.profileImage || source.profileImage,
    }, existingRecords);
};

const reconcileWorkerProfiles = (records: WorkerRecord[]): { records: WorkerRecord[]; changedIds: string[] } => {
    const sorted = [...records].sort((a, b) => {
        const stableIdentityDelta = Number(Boolean(getWorkerUuidValue(b))) - Number(Boolean(getWorkerUuidValue(a)));
        return stableIdentityDelta || getComparableDateValue(b.date) - getComparableDateValue(a.date);
    });
    const resolved: WorkerRecord[] = [];
    const changedIds: string[] = [];

    for (const record of sorted) {
        const profileAware = applyWorkerProfilePolicy(record, resolved);
        const normalizedIdentity = applyIdentityPolicy(profileAware, resolved);
        const unified = ensureWorkerUuid(normalizedIdentity, resolved);
        const changed =
            unified.worker_uuid !== record.worker_uuid ||
            unified.workerUuid !== record.workerUuid ||
            unified.employeeId !== record.employeeId ||
            unified.qrId !== record.qrId ||
            unified.profileImage !== record.profileImage;

        resolved.push(changed
            ? {
                ...unified,
                auditTrail: [
                    ...(unified.auditTrail || []),
                    {
                        stage: 'validation' as const,
                        timestamp: new Date().toISOString(),
                        actor: 'system',
                        note: '동일 근로자 식별자/프로필 자동 정렬',
                    },
                ],
            }
            : unified);

        if (changed) {
            changedIds.push(record.id);
        }
    }

    return {
        records: resolved.sort((a, b) => getComparableDateValue(b.date) - getComparableDateValue(a.date)),
        changedIds,
    };
};

const toStringSafe = (value: unknown, fallback = ''): string => {
    if (typeof value === 'string') {
        const trimmed = value.trim();
        return trimmed.length > 0 ? trimmed : fallback;
    }
    if (typeof value === 'number' || typeof value === 'boolean') {
        return String(value);
    }
    return fallback;
};

const toOptionalStringSafe = (value: unknown): string | undefined => {
    const normalized = toStringSafe(value, '');
    return normalized.length > 0 ? normalized : undefined;
};

const toNumberSafe = (value: unknown, fallback = 0): number => {
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value === 'string') {
        const parsed = Number(value.trim());
        return Number.isFinite(parsed) ? parsed : fallback;
    }
    return fallback;
};

const toSafetyLevelSafe = (value: unknown): WorkerRecord['safetyLevel'] => {
    if (value === '고급' || value === '중급' || value === '초급') return value;
    return '초급';
};

const toOcrStatusSafe = (value: unknown): WorkerRecord['ocrStatus'] | undefined => {
    switch (value) {
        case 'TEXT_READY':
        case 'OCR_REQUIRED':
        case 'TEXT_ONLY_REVIEW':
            return value;
        default:
            return undefined;
    }
};

const toWorkflowStateSafe = (value: unknown): HarnessWorkflowState | undefined => {
    switch (value) {
        case 'uploaded':
        case 'ocr_validating':
        case 'manual_review_required':
        case 'context_ready':
        case 'first_pass_analyzing':
        case 'evaluator_review':
        case 'awaiting_manager_approval':
        case 'manager_revised':
        case 'second_pass_analyzing':
        case 'completed':
            return value;
        default:
            return undefined;
    }
};

const toRiskDecisionSafe = (value: unknown): HarnessRiskDecision | undefined => {
    switch (value) {
        case 'SAFE_TO_PROCEED':
        case 'SUPPLEMENTARY_REVIEW':
        case 'IMMEDIATE_ATTENTION':
        case 'CRITICAL_STOP':
            return value;
        default:
            return undefined;
    }
};

const toApprovalStateSafe = (value: unknown): HarnessApprovalState | undefined => {
    switch (value) {
        case 'NOT_REQUIRED':
        case 'REQUIRED':
        case 'PENDING':
        case 'APPROVED':
        case 'REJECTED':
            return value;
        default:
            return undefined;
    }
};

const sanitizeRecords = (records: unknown[]): WorkerRecord[] => {
    return records
    .filter((rec): rec is Record<string, unknown> => typeof rec === 'object' && rec !== null)
    .map((r, index) => {
        const rawSource = r.originalImage || r.image || r.photo || r.base64 || r.documentImage || r.file;
        const profileSource = r.profileImage;
        const normalizedOriginalImage = normalizeImage(rawSource);
        const normalizedProfileImage = normalizeImage(profileSource);
        const hasOcrFailureSignal =
            String((r as { ocrErrorType?: unknown }).ocrErrorType || '').trim().length > 0 ||
            String((r as { ocrFailureCode?: unknown }).ocrFailureCode || '').trim().length > 0;
        const resolvedOcrStatus = toOcrStatusSafe(r.ocrStatus)
            || (hasOcrFailureSignal
                ? (normalizedOriginalImage ? 'OCR_REQUIRED' : 'TEXT_ONLY_REVIEW')
                : 'TEXT_READY');

        // Ensure unique ID if missing
        const generatedId = `psi-${Date.now()}-${index}-${Math.random().toString(36).substr(2, 6)}`;
        const uniqueId = toStringSafe(r.id, generatedId);

        const baseRecord: WorkerRecord = {
            ...r,
            id: uniqueId,
            worker_uuid: toOptionalStringSafe(r.worker_uuid),
            workerUuid: toOptionalStringSafe(r.workerUuid),
            portableWorkerId: toOptionalStringSafe(r.portableWorkerId),
            name: toStringSafe(r.name, "식별 대기"),
            employeeId: toOptionalStringSafe(r.employeeId),
            employeeIdGenerated: typeof r.employeeIdGenerated === 'boolean' ? r.employeeIdGenerated : undefined,
            employeeIdScope: toOptionalStringSafe(r.employeeIdScope),
            qrId: toOptionalStringSafe(r.qrId),
            qrIdGenerated: typeof r.qrIdGenerated === 'boolean' ? r.qrIdGenerated : undefined,
            safetyScore: toNumberSafe(r.safetyScore, 0),
            safetyLevel: toSafetyLevelSafe(r.safetyLevel),
            ocrConfidence: typeof r.ocrConfidence === 'number' ? r.ocrConfidence : (hasOcrFailureSignal ? 0 : 1),
            ocrStatus: resolvedOcrStatus,
            signatureMatchScore: typeof r.signatureMatchScore === 'number' ? r.signatureMatchScore : undefined,
            matchMethod: (r.matchMethod as WorkerRecord['matchMethod']) || 'unmatched',
            integrityScore: typeof r.integrityScore === 'number' ? r.integrityScore : 100,
            originalImage: normalizedOriginalImage,
            profileImage: normalizedProfileImage,
            date: toStringSafe(r.date, new Date().toISOString().split('T')[0]),
            nationality: normalizeNationality(toStringSafe(r.nationality, "미상")),
            jobField: toStringSafe(r.jobField, "미분류"),
            teamLeader: toStringSafe(r.teamLeader, "미지정"),
            role: (r.role === 'worker' || r.role === 'leader' || r.role === 'sub_leader') ? r.role : 'worker', 
            filename: toOptionalStringSafe(r.filename),
            strengths: Array.isArray(r.strengths) ? r.strengths.map(item => toStringSafe(item)).filter(Boolean) : [],
            weakAreas: Array.isArray(r.weakAreas) ? r.weakAreas.map(item => toStringSafe(item)).filter(Boolean) : [],
            suggestions: Array.isArray(r.suggestions) ? r.suggestions.map(item => toStringSafe(item)).filter(Boolean) : [],
            strengths_native: Array.isArray(r.strengths_native) ? r.strengths_native.map(item => toStringSafe(item)).filter(Boolean) : [],
            weakAreas_native: Array.isArray(r.weakAreas_native) ? r.weakAreas_native.map(item => toStringSafe(item)).filter(Boolean) : [],
            suggestions_native: Array.isArray(r.suggestions_native) ? r.suggestions_native.map(item => toStringSafe(item)).filter(Boolean) : [],
            handwrittenAnswers: Array.isArray(r.handwrittenAnswers) ? r.handwrittenAnswers : [],
            aiInsights: toStringSafe(r.aiInsights, ""),
            aiInsights_native: toStringSafe(r.aiInsights_native, ""),
            improvement: toStringSafe(r.improvement, ""),
            improvement_native: toStringSafe(r.improvement_native, ""),
            scoreReasoning: Array.isArray(r.scoreReasoning) ? r.scoreReasoning.map(item => toStringSafe(item)).filter(Boolean) : [],
            score_reason: toStringSafe(r.score_reason, ""),
            score_reason_native: toStringSafe(r.score_reason_native, ""),
            actionable_coaching: toStringSafe(r.actionable_coaching, ""),
            actionable_coaching_native: toStringSafe(r.actionable_coaching_native, ""),
            scoreBreakdown: r.scoreBreakdown && typeof r.scoreBreakdown === 'object' ? {
                psychological: toNumberSafe((r.scoreBreakdown as Record<string, unknown>).psychological, 0),
                jobUnderstanding: toNumberSafe((r.scoreBreakdown as Record<string, unknown>).jobUnderstanding, 0),
                riskAssessmentUnderstanding: toNumberSafe((r.scoreBreakdown as Record<string, unknown>).riskAssessmentUnderstanding, 0),
                proficiency: toNumberSafe((r.scoreBreakdown as Record<string, unknown>).proficiency, 0),
                improvementExecution: toNumberSafe((r.scoreBreakdown as Record<string, unknown>).improvementExecution, 0),
                repeatViolationPenalty: toNumberSafe((r.scoreBreakdown as Record<string, unknown>).repeatViolationPenalty, 0),
            } : undefined,
            fullText: preserveEvidenceText(r.fullText),
            koreanTranslation: toStringSafe(r.koreanTranslation, ""),
            language: toStringSafe(r.language, "unknown"),
            selfAssessedRiskLevel:
                r.selfAssessedRiskLevel === '상' || r.selfAssessedRiskLevel === '중' || r.selfAssessedRiskLevel === '하'
                    ? r.selfAssessedRiskLevel
                    : '중',
            correctionHistory: Array.isArray(r.correctionHistory) ? r.correctionHistory : [],
            actionHistory: Array.isArray(r.actionHistory) ? r.actionHistory : [],
            approvalHistory: Array.isArray(r.approvalHistory) ? r.approvalHistory : [],
            auditTrail: Array.isArray(r.auditTrail) ? r.auditTrail : [],
            evidenceHash: toOptionalStringSafe(r.evidenceHash),
            approvalStatus: r.approvalStatus === 'APPROVED' || r.approvalStatus === 'PENDING' || r.approvalStatus === 'OVERRIDDEN' ? r.approvalStatus : undefined,
            approvedBy: toOptionalStringSafe(r.approvedBy),
            approvedAt: toOptionalStringSafe(r.approvedAt),
            approvalReason: toOptionalStringSafe(r.approvalReason),
            reviewStatus: r.reviewStatus === 'APPROVED' || r.reviewStatus === 'REJECTED' || r.reviewStatus === 'PENDING' ? r.reviewStatus : undefined,
            adminComment: toOptionalStringSafe(r.adminComment),
            reviewReason: toOptionalStringSafe(r.reviewReason),
            secondPassStatus: r.secondPassStatus === 'NEEDED' || r.secondPassStatus === 'IN_PROGRESS' || r.secondPassStatus === 'DONE' ? r.secondPassStatus : undefined,
            workflowRunId: toOptionalStringSafe(r.workflowRunId),
            workflowState: toWorkflowStateSafe(r.workflowState),
            riskDecision: toRiskDecisionSafe(r.riskDecision),
            approvalState: toApprovalStateSafe(r.approvalState),
            harnessPersistenceWarning: toOptionalStringSafe(r.harnessPersistenceWarning),
        };

        const withIdentity = applyIdentityPolicy(baseRecord);
        return withIdentity;
    }).map((record) => {
        const withIntegrity = {
            ...record,
            integrityScore: typeof record.integrityScore === 'number' ? record.integrityScore : deriveIntegrityScore(record),
        };
        return enforceSafetyLevel(withIntegrity);
    });
};

const defaultOperationsPage: Page = nexusFeatureFlags.uiEnabled ? 'safety-nexus' : 'dashboard';

type FeatureFrame = {
    page: Page;
    entry?: FieldFlowEntry;
    position?: WorkspacePosition;
    scroll: number;
    allowedTraining: boolean;
    report?: { id: string; from: Page; qr: boolean };
    nexusView?: NexusViewState | null;
    nexusTrade: string;
    dashboardPosition?: DashboardPosition;
    board?: { trade: string; view: OperationsViewState | null };
};

const App: React.FC = () => {
    const { mode: operationalMode } = useOperationalMode();
    const uiAudienceMode = useUiAudienceMode();
    const [currentPage, setCurrentPage] = useState<Page>(defaultOperationsPage);
    const inspectorDirtyRef = useRef(false);
    const ocrWorkRef = useRef({ running: false, files: 0 });
    const reportOcrWork = useCallback((running: boolean, files: number) => {
        ocrWorkRef.current = { running, files };
    }, []);
    const [educationQuestion,setEducationQuestion]=useState('');
    const [fieldFlowEntry, setFieldFlowEntry] = useState<FieldFlowEntry>();
    const [freshEntryRevision, setFreshEntryRevision] = useState(0);
    const [featureTrail, setFeatureTrail] = useState<FeatureFrame[]>([]);
    const [returnedFrame, setReturnedFrame] = useState<{ frame: FeatureFrame; revision: number } | null>(null);
    const [navigationNotice, setNavigationNotice] = useState('');
    const workspacePositionRef = useRef<WorkspacePosition>();
    const dashboardPositionRef = useRef<DashboardPosition>();
    const boardPositionRef = useRef<{ trade: string; view: OperationsViewState }>();
    const returnRevision = useRef(0);
    const [reportReturnPage, setReportReturnPage] = useState<Page>('ocr-analysis');
    // Contextual education handoff may open an admin-only tool even when its sidebar entry is hidden.
    const [safetyTrainingHandoffOpen, setSafetyTrainingHandoffOpen] = useState(false);
    // Checklist gate is deactivated by default
    const [isWorkerKioskMode, setIsWorkerKioskMode] = useState(false);
    const [isAdminUnlocked, setIsAdminUnlocked] = useState(false);
    const [isAdminAuthChecking, setIsAdminAuthChecking] = useState(true);
    const [adminUnlockError, setAdminUnlockError] = useState('');
    const [isUnlockSubmitting, setIsUnlockSubmitting] = useState(false);
    const [workerRecords, setWorkerRecords] = useState<WorkerRecord[]>([]);
    const [paperWorkspaceRecords, setPaperWorkspaceRecords] = useState<WorkerRecord[]>([]);
    const [paperReviewDecisions, setPaperReviewDecisions] = useState<Record<string, Verdict>>({});
    const [paperKeyByRecordId, setPaperKeyByRecordId] = useState<Record<string, string>>({});
    const [paperWorkspaceSourceLabel, setPaperWorkspaceSourceLabel] = useState('');
    const handlePaperWorkspaceSync = useCallback((payload: PaperWorkspaceSyncPayload) => {
        setPaperWorkspaceRecords(payload.records);
        setPaperReviewDecisions(payload.decisions);
        setPaperKeyByRecordId(payload.paperKeyByRecordId);
        setPaperWorkspaceSourceLabel(payload.sourceLabel);
    }, []);
    const analyticsWorkerRecords = useMemo(
        () => mergeAnalyticsWorkerRecords(workerRecords, paperWorkspaceRecords),
        [workerRecords, paperWorkspaceRecords],
    );
    const [nexusInitialTrade, setNexusInitialTrade] = useState('');
    const [nexusView, setNexusView] = useState<NexusViewState|null>(null);
    const nexusViewRef = useRef<NexusViewState | null>(null);
    nexusViewRef.current = nexusView;
    const reportNexusView = useCallback((view: NexusViewState) => {
        nexusViewRef.current = view;
        setNexusView(view);
    }, []);
    const [dashboardReturnTrade, setDashboardReturnTrade] = useState('');
    const [dashboardView, setDashboardView] = useState<OperationsViewState|null>(null);
    const [workerRecordsLoadState, setWorkerRecordsLoadState] = useState<'loading' | 'ready' | 'error'>('loading');
    const [safetyCheckRecords, setSafetyCheckRecords] = useState<SafetyCheckRecord[]>([]);
    const [storageNotice, setStorageNotice] = useState('');
    const [briefingData, setBriefingData] = useState<BriefingData | null>(null);
    const [forecastData, setForecastData] = useState<RiskForecastData | null>(null);
    const [modalState, setModalState] = useState<ModalState>({ type: null });
    const [recordForReport, setRecordForReport] = useState<WorkerRecord | null>(null);
    const [isQrScanMode, setIsQrScanMode] = useState(false);
    const [isReanalyzing, setIsReanalyzing] = useState(false);
    const [trainingSessionId, setTrainingSessionId] = useState('');

    // [Ref] Maintain a ref to workerRecords for stable callbacks (prevent stale closures in async handlers)
    const workerRecordsRef = useRef<WorkerRecord[]>([]);
    const safetyCheckRecordsRef = useRef<SafetyCheckRecord[]>([]);
    useEffect(() => {
        workerRecordsRef.current = workerRecords;
    }, [workerRecords]);
    useEffect(() => {
        safetyCheckRecordsRef.current = safetyCheckRecords;
    }, [safetyCheckRecords]);

    // [NEW] Undo Delete State
    const [deletedRecord, setDeletedRecord] = useState<WorkerRecord | null>(null);
    const [showUndoToast, setShowUndoToast] = useState(false);
    const undoTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const undoOperationVersionRef = useRef(0);
    const recordUpdateQueuesRef = useRef<Map<string, Promise<boolean>>>(new Map());

    const sessionIdFromUrl = new URLSearchParams(window.location.search).get('sessionId') || '';
    const modeFromUrl = new URLSearchParams(window.location.search).get('mode') || '';
    const safetyNoticeFromUrl = new URLSearchParams(window.location.search).get('safetyNotice') || '';
    const isWorkerKioskRequest = modeFromUrl === 'worker-kiosk' && Boolean(sessionIdFromUrl);

    useEffect(() => {
        let active = true;
        void refreshAdminAuthentication().then((authenticated) => {
            if (!active) return;
            setIsAdminUnlocked(authenticated);
            setIsAdminAuthChecking(false);
        });
        return () => {
            active = false;
            if (undoTimeoutRef.current) {
                clearTimeout(undoTimeoutRef.current);
                undoTimeoutRef.current = null;
            }
        };
    }, []);

    useEffect(() => {
        const params = new URLSearchParams(window.location.search);
        const qrData = params.get('d');
        const mode = params.get('mode');
        const sessionId = params.get('sessionId');
        const guidancePeriod = params.get('guidancePeriod');

        if (mode === 'photo-inspector') {
            setCurrentPage('safety-inspector');
            return;
        }

        if ((mode === 'worker-training' || mode === 'worker-kiosk') && sessionId) {
            setTrainingSessionId(sessionId);
            setIsWorkerKioskMode(mode === 'worker-kiosk');
            setCurrentPage('worker-training');
            return;
        }

        if (qrData) {
            const restored = restoreRecordFromUrl(qrData);
            if (restored) {
                setRecordForReport(applyIdentityPolicy(restored));
                setIsQrScanMode(true);
                setCurrentPage('individual-report');
            }
            return;
        }

        if (guidancePeriod) {
            setCurrentPage('monthly-guidance-report');
        }
    }, []);

    useEffect(() => {
        if (!import.meta.env.DEV || typeof window === 'undefined') return;
        (window as any).__setCurrentPage = (page: Page) => {
            setCurrentPage(page);
        };
        return () => {
            delete (window as any).__setCurrentPage;
        };
    }, []);

    useEffect(() => {
        if (currentPage === 'ppt-pdf-one-page-summary') {
            setCurrentPage('a4-education-material');
            return;
        }
        const isKioskTrainingFlow = currentPage === 'worker-training' && isWorkerKioskMode;
        if (isKioskTrainingFlow) return;
        // This is not an authentication bypass: App already requires verified admin login.
        if (currentPage === 'admin-training' && safetyTrainingHandoffOpen) return;
        // 운영 모드 기반 가드
        if (!isPageVisibleByOperationalMode(currentPage, operationalMode)) {
            setCurrentPage(defaultOperationsPage);
            return;
        }
        // 역할(UiAudienceMode) 기반 가드 — 사이드바 표시 조건과 동일하게 맞춤
        if (!isRouteAccessibleInMode(currentPage, uiAudienceMode)) {
            setCurrentPage(defaultOperationsPage);
            return;
        }
    }, [currentPage, operationalMode, uiAudienceMode, isWorkerKioskMode, safetyTrainingHandoffOpen]);

    const captureFeatureFrame = (source = workspacePositionRef.current): FeatureFrame => ({
        page: currentPage, entry: fieldFlowEntry,
        position: positionBelongsToPage(currentPage, source) ? source : undefined,
        scroll: document.getElementById('psi-main-content')?.scrollTop ?? 0,
        allowedTraining: currentPage === 'admin-training' && safetyTrainingHandoffOpen,
        report: currentPage === 'individual-report' && recordForReport
            ? { id: recordForReport.id, from: reportReturnPage, qr: isQrScanMode } : undefined,
        nexusView: currentPage === 'safety-nexus' ? nexusViewRef.current : undefined,
        nexusTrade: nexusInitialTrade,
        dashboardPosition: currentPage === 'dashboard' || currentPage === 'safety-nexus' ? dashboardPositionRef.current : undefined,
        board: currentPage === 'dashboard' || currentPage === 'safety-nexus'
            ? boardPositionRef.current ?? { trade: dashboardReturnTrade, view: dashboardView } : undefined,
    });

    const reportWorkspacePosition = (position: WorkspacePosition, remember = false, source = workspacePositionRef.current) => {
        if (!positionBelongsToPage(currentPage, position)) return;
        if (remember && positionBelongsToPage(currentPage, source)) {
            const frame = captureFeatureFrame(source);
            setFeatureTrail(previous => pushTrail(previous, frame));
        }
        workspacePositionRef.current = position;
    };

    const reportBoardPosition = useCallback((trade: string, view: OperationsViewState) => {
        boardPositionRef.current = { trade, view };
    }, []);

    const reportDashboardPosition = useCallback((position: DashboardPosition) => {
        dashboardPositionRef.current = position;
    }, []);

    const canLeaveFeature = () => {
        if (currentPage === 'ocr-analysis') {
            if (ocrWorkRef.current.running) {
                setNavigationNotice('판독이 진행 중입니다. 완료하거나 중지한 뒤 이동해 주세요.');
                return false;
            }
            return !ocrWorkRef.current.files || confirm('아직 분석하지 않은 기록 파일이 있습니다. 파일 선택을 취소하고 이동할까요?');
        }
        if ((currentPage !== 'safety-inspector' && currentPage !== 'safety-compliance-hub') || !inspectorDirtyRef.current) return true;
        if (!confirm('저장하지 않은 사진점검 또는 조치 초안이 있습니다. 저장하지 않고 다른 화면으로 이동할까요?')) return false;
        inspectorDirtyRef.current = false;
        return true;
    };

    const isFeatureAllowed = (page: Page, trainingHandoff = false) =>
        isPageVisibleByOperationalMode(page, operationalMode) &&
        ((page === 'admin-training' && trainingHandoff) || isRouteAccessibleInMode(page, uiAudienceMode));

    const clearLegacyWorkerFilter = () => {
        if (currentPage === 'worker-management') {
            const url = new URL(window.location.href);
            if (['filter', 'harnessFilter', 'harnessTrade'].some(key => url.searchParams.has(key))) {
                for (const key of ['filter', 'harnessFilter', 'harnessTrade']) url.searchParams.delete(key);
                window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
            }
        }
    };

    const navigateToPage = (page: Page, entry?: FieldFlowEntry) => {
        const resolvedPage: Page = page === 'ppt-pdf-one-page-summary' ? 'a4-education-material' : page;
        const trainingHandoff = resolvedPage === 'admin-training';
        if (!isFeatureAllowed(resolvedPage, trainingHandoff)) {
            setNavigationNotice('현재 보기에서는 이 화면을 열 수 없어요. 보던 화면은 그대로 두었습니다.');
            return false;
        }
        const targetEntry = resolveFieldFlowEntry(resolvedPage, entry);
        const position = workspacePositionRef.current;
        const targetTab = targetEntry === 'inspection-ledger' ? 'issues' : targetEntry === 'inspection-photo' ? 'inspector'
            : targetEntry === 'education-feedback' ? 'return' : targetEntry === 'education-qr' ? 'qr' : targetEntry === 'evidence-reports' ? 'reports' : undefined;
        const samePage = resolvedPage === currentPage;
        const sameOcrCapture = targetEntry === 'ocr-capture' && position?.hub === 'ocr' && position.intent === 'new';
        const ocrTask = paperTask(targetEntry) || targetEntry === 'ocr-capture' || getOcrReviewEntry(targetEntry);
        const homeTask = targetEntry === 'home-today' || targetEntry === 'home-work' || targetEntry === 'home-review' || targetEntry === 'home-quick';
        if (samePage && !homeTask && (sameOcrCapture || (!ocrTask && (!targetTab || (position && 'tab' in position && position.tab === targetTab))))) return true;
        if (!canLeaveFeature()) return false;
        const frame = captureFeatureFrame();
        setFeatureTrail(previous => pushTrail(previous, frame));
        workspacePositionRef.current = undefined;
        boardPositionRef.current = undefined;
        dashboardPositionRef.current = undefined;
        setNavigationNotice('');
        setReturnedFrame(null);
        clearLegacyWorkerFilter();
        setNexusInitialTrade('');
        setDashboardReturnTrade('');
        setSafetyTrainingHandoffOpen(trainingHandoff);
        setEducationQuestion('');
        setFieldFlowEntry(targetEntry);
        if (samePage) setFreshEntryRevision(++returnRevision.current);
        setCurrentPage(resolvedPage);
        return true;
    };

    const getPreviousFeature = () => findTrailBack<FeatureFrame>(featureTrail, frame => isFeatureAllowed(frame.page, frame.allowedTraining) &&
        (!frame.report || workerRecordsRef.current.some(row => row.id === frame.report?.id)));

    const returnToFeature = () => {
        const { target, remaining } = getPreviousFeature();
        if (!target || !canLeaveFeature()) return false;
        if (target.page !== 'worker-management') clearLegacyWorkerFilter();
        setNavigationNotice('');
        setFeatureTrail(remaining);
        workspacePositionRef.current = target.position;
        boardPositionRef.current = undefined;
        dashboardPositionRef.current = target.dashboardPosition;
        setReturnedFrame({ frame: target, revision: ++returnRevision.current });
        setFieldFlowEntry(target.entry);
        setSafetyTrainingHandoffOpen(target.allowedTraining);
        setNexusInitialTrade(target.nexusTrade);
        if (target.page === 'safety-nexus') setNexusView(target.nexusView ?? null);
        if (target.board) {
            setDashboardReturnTrade(target.board.trade);
            setDashboardView(target.board.view);
        }
        if (target.report) {
            const latest = workerRecordsRef.current.find(row => row.id === target.report?.id);
            setRecordForReport(latest ? applyIdentityPolicy(latest) : null);
            setReportReturnPage(target.report.from);
            setIsQrScanMode(target.report.qr);
        }
        setCurrentPage(target.page);
        return true;
    };

    const openAdminTrainingHandoff = () => navigateToPage('admin-training');

    const handleAdminUnlock = useCallback(async (password: string, bypass = false) => {
        setIsUnlockSubmitting(true);
        setAdminUnlockError('');
        try {
            await loginAdmin(password, bypass);
            setIsAdminUnlocked(true);
        } catch (error) {
            setAdminUnlockError(error instanceof Error ? error.message : '관리자 로그인에 실패했습니다.');
        } finally {
            setIsUnlockSubmitting(false);
        }
    }, []);

    const handleAdminLogout = useCallback(async () => {
        try { await logoutAdmin(); }
        catch { setAdminUnlockError('서버 로그아웃을 확인하지 못했습니다. 공유 기기에서는 브라우저를 닫아 주세요.'); }
        setPaperWorkspaceRecords([]);
        setPaperReviewDecisions({});
        setPaperKeyByRecordId({});
        setPaperWorkspaceSourceLabel('');
        setNexusView(null);
        setDashboardView(null);
        setFieldFlowEntry(undefined);
        setFeatureTrail([]);
        setReturnedFrame(null);
        setNavigationNotice('');
        workspacePositionRef.current = undefined;
        boardPositionRef.current = undefined;
        dashboardPositionRef.current = undefined;
        setRecordForReport(null);
        setIsAdminUnlocked(false);
        setCurrentPage(defaultOperationsPage);
    }, []);

    useEffect(() => {
        loadWorkerRecordsFromDB().then(async (data) => {
            const qaSeedMode = typeof window !== 'undefined'
                ? new URL(window.location.href).searchParams.get('qaSeed')
                : null;
            const isQaSeedAllowed = import.meta.env.DEV || import.meta.env.VITE_ENABLE_QA_SEED === 'true';
            const useQaSeed = isQaSeedAllowed && (qaSeedMode === 'multilang' || qaSeedMode === 'multilang-force');
            const forceQaSeed = qaSeedMode === 'multilang-force';
            let sourceData: unknown[] = data;

            if (useQaSeed && (forceQaSeed || data.length === 0)) {
                const mockDataModule = await import('./mockData');
                sourceData = mockDataModule.qaBilingualWorkerSeedRecords as unknown[];
            }

            const sanitizedData = sanitizeRecords(sourceData).sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
            const reconciled = reconcileWorkerProfiles(sanitizedData);
            setWorkerRecords(reconciled.records);
            setWorkerRecordsLoadState('ready');

            const thresholds = getSafetyLevelThresholds();
            const expectedMigrationSignature = `criteria-${thresholds.advancedMin}-${thresholds.intermediateMin}`;
            const migrated = localStorage.getItem(SAFETY_LEVEL_MIGRATION_KEY) === expectedMigrationSignature;
            const shouldSeedQa = useQaSeed && (forceQaSeed || data.length === 0) && reconciled.records.length > 0;
            const reconcileTargets = reconciled.changedIds.length > 0
                ? reconciled.records.filter((item) => reconciled.changedIds.includes(item.id))
                : [];
            const shouldMigrateSafetyLevel = !migrated && reconciled.records.length > 0;

            if (shouldSeedQa || reconcileTargets.length > 0 || shouldMigrateSafetyLevel) {
                void (async () => {
                    try {
                        if (shouldSeedQa) {
                            await saveRecordsToDB(reconciled.records);
                            console.info('[PSI][QASeed] 다국어 QA 검증용 데이터가 DB에 주입되었습니다.', {
                                count: reconciled.records.length,
                                mode: qaSeedMode,
                            });
                        } else if (reconcileTargets.length > 0 && !shouldMigrateSafetyLevel) {
                            await saveRecordsToDB(reconcileTargets);
                            console.info('[PSI][WorkerProfileReconcile]', {
                                changedCount: reconciled.changedIds.length,
                            });
                        }

                        if (shouldMigrateSafetyLevel) {
                            let changedCount = 0;
                            for (const record of reconciled.records) {
                                const original = data.find((item) => item?.id === record.id) as WorkerRecord | undefined;
                                if (original?.safetyLevel !== record.safetyLevel) changedCount += 1;
                            }
                            await saveRecordsToDB(reconciled.records);
                            localStorage.setItem(SAFETY_LEVEL_MIGRATION_KEY, expectedMigrationSignature);

                            const report = {
                                runAt: new Date().toISOString(),
                                totalRecords: reconciled.records.length,
                                changedCount,
                                criteria: `${thresholds.advancedMin}/${thresholds.intermediateMin}`,
                                signature: expectedMigrationSignature,
                            };
                            localStorage.setItem(SAFETY_LEVEL_MIGRATION_REPORT_KEY, JSON.stringify(report));
                            console.info('[PSI][SafetyLevelMigration]', report);
                        }
                    } catch (error) {
                        console.warn('Startup record persistence/migration skipped:', error);
                    }
                })();
            }
        }).catch((error) => {
            setWorkerRecordsLoadState('error');
            console.error('[PSI][Storage] 위험성평가 기록 불러오기 실패:', error);
            setStorageNotice('이 기기에 저장된 위험성평가 기록을 불러오지 못했습니다. 새 기록을 입력하기 전에 화면을 다시 불러와 주세요.');
        });
        void (async () => {
            const legacyRaw = localStorage.getItem('psi_safety_checks');
            let legacyRecords: SafetyCheckRecord[] = [];
            if (legacyRaw) {
                try {
                    const parsed = JSON.parse(legacyRaw);
                    if (Array.isArray(parsed)) {
                        legacyRecords = parsed as SafetyCheckRecord[];
                    } else {
                        console.warn('psi_safety_checks 형식이 배열이 아니어서 무시됩니다.');
                    }
                } catch (e) {
                    console.warn('psi_safety_checks 파싱 실패로 초기값으로 대체합니다.', e);
                }
            }

            try {
                const dbRecords = await loadSafetyChecksFromDB();
                if (legacyRecords.length > 0) {
                    const mergedMap = new Map<string, SafetyCheckRecord>();
                    for (const rec of legacyRecords) {
                        if (rec && rec.id) mergedMap.set(rec.id, rec);
                    }
                    for (const rec of dbRecords) {
                        if (rec && rec.id) mergedMap.set(rec.id, rec);
                    }
                    const merged = Array.from(mergedMap.values()).sort(
                        (a, b) => Number(b.id || 0) - Number(a.id || 0),
                    );
                    await saveSafetyChecksToDB(merged);
                    localStorage.removeItem('psi_safety_checks');
                    setSafetyCheckRecords(merged);
                } else {
                    setSafetyCheckRecords(dbRecords);
                }
            } catch (error) {
                console.warn('[PSI][Storage] 안전점검 IndexedDB 불러오기 실패, legacy fallback 사용:', error);
                if (legacyRecords.length > 0) {
                    setSafetyCheckRecords(legacyRecords);
                }
            }
        })();
    }, []);

    // [Updated] Stable Handler using useCallback
    const performRecordUpdate = useCallback(async (updatedRecord: WorkerRecord): Promise<boolean> => {
        if (workerRecordsRef.current.filter(record => record.id === updatedRecord.id).length > 1) {
            setStorageNotice('동일 식별자의 기록이 여러 개여서 수정을 저장하지 않았습니다. 원본을 대조해 중복 기록을 정리한 후 다시 시도해 주세요.');
            return false;
        }
        const profileAwareRecord = applyWorkerProfilePolicy(updatedRecord, workerRecordsRef.current);
        const normalizedIdentityRecord = applyIdentityPolicy(profileAwareRecord, workerRecordsRef.current);
        const unifiedWorkerRecord = ensureWorkerUuid(normalizedIdentityRecord, workerRecordsRef.current);
        const previous = workerRecordsRef.current.find(r => r.id === unifiedWorkerRecord.id);
        const withCorrection = appendCorrectionHistory(unifiedWorkerRecord, previous, 'manager');
        const baseWithAudit = appendAuditTrail(withCorrection, {
            stage: 'correction',
            timestamp: new Date().toISOString(),
            actor: 'manager',
            note: '기록 수정/검토 반영',
        });
        const identityChanged =
            (updatedRecord.employeeId || '') !== (unifiedWorkerRecord.employeeId || '') ||
            (updatedRecord.qrId || '') !== (unifiedWorkerRecord.qrId || '');

        const withAudit = identityChanged
            ? appendAuditTrail(baseWithAudit, {
                stage: 'validation',
                timestamp: new Date().toISOString(),
                actor: 'system',
                note: `관리 식별/QR 표준화 반영 (${normalizedIdentityRecord.employeeId || '-'} / ${normalizedIdentityRecord.qrId || '-'})`,
            })
            : baseWithAudit;
        const nextCompetencyProfile = deriveCompetencyProfile(withAudit);
        const previousWeightVersion = previous?.competencyProfile?.weightVersion;
        const nextWeightVersion = nextCompetencyProfile.weightVersion;

        const withVersionAudit = previousWeightVersion && previousWeightVersion !== nextWeightVersion
            ? appendAuditTrail(withAudit, {
                stage: 'validation',
                timestamp: new Date().toISOString(),
                actor: 'system',
                note: `역량 가중치 버전 변경 반영 (${previousWeightVersion} -> ${nextWeightVersion})`,
            })
            : withAudit;

        const withIntegrity = {
            ...withVersionAudit,
            integrityScore: deriveIntegrityScore(withVersionAudit),
            competencyProfile: nextCompetencyProfile,
        };
        const enforced = enforceSafetyLevel(withIntegrity);
        const hashed = await attachEvidenceHash(enforced);

        const relatedPhotoUpdates = hasUsableProfileImage(hashed)
            ? workerRecordsRef.current
                .filter((record) => record.id !== hashed.id)
                .filter((record) => getWorkerMatchScore(hashed, record) >= 55)
                .filter((record) => record.profileImage !== hashed.profileImage)
                .map((record) => ({
                    ...record,
                    worker_uuid: hashed.worker_uuid || record.worker_uuid,
                    workerUuid: hashed.workerUuid || record.workerUuid,
                    portableWorkerId: hashed.portableWorkerId || record.portableWorkerId,
                    employeeId: record.employeeId || hashed.employeeId,
                    employeeIdGenerated: record.employeeId ? record.employeeIdGenerated : hashed.employeeIdGenerated,
                    employeeIdScope: record.employeeId ? record.employeeIdScope : hashed.employeeIdScope,
                    qrId: record.qrId || hashed.qrId,
                    qrIdGenerated: record.qrId ? record.qrIdGenerated : hashed.qrIdGenerated,
                    profileImage: hashed.profileImage,
                    auditTrail: [
                        ...(record.auditTrail || []),
                        {
                            stage: 'correction' as const,
                            timestamp: new Date().toISOString(),
                            actor: 'system',
                            note: '동일 근로자 프로필 사진 자동 동기화',
                        },
                    ],
                }))
            : [];

        try {
            await saveRecordsToDB([hashed, ...relatedPhotoUpdates], workerRecordsRef.current);
        } catch (error) {
            console.error('[PSI][Storage] 기록 수정 저장 실패:', error);
            setStorageNotice(error instanceof Error ? error.message : '수정 내용을 이 기기에 저장하지 못했습니다. 저장 공간을 확인해 주세요.');
            return false;
        }

        setStorageNotice('');
        const nextRecords = workerRecordsRef.current.map(r => {
            if (r.id === hashed.id) return hashed;
            const synced = relatedPhotoUpdates.find(item => item.id === r.id);
            return synced || r;
        });
        workerRecordsRef.current = nextRecords;
        setWorkerRecords(nextRecords);
        return true;
    }, []);

    const handleUpdateRecord = useCallback((updatedRecord: WorkerRecord, expected?: WorkerRecord): Promise<boolean> => {
        const previousTask = recordUpdateQueuesRef.current.get(updatedRecord.id) || Promise.resolve(true);
        const queuedTask = previousTask
            .catch(() => false)
            .then(() => {
                if (expected && (updatedRecord.id !== expected.id || workerRecordsRef.current.find(r=>r.id===expected.id) !== expected)) return false;
                return performRecordUpdate(updatedRecord);
            })
            .catch((error) => {
                console.error('[PSI][Storage] 기록 수정 처리 실패:', error);
                setStorageNotice('수정 내용을 준비하거나 저장하지 못했습니다. 기존 기록은 유지되며, 화면을 다시 확인한 뒤 재시도해 주세요.');
                return false;
            });

        recordUpdateQueuesRef.current.set(updatedRecord.id, queuedTask);
        void queuedTask.finally(() => {
            if (recordUpdateQueuesRef.current.get(updatedRecord.id) === queuedTask) {
                recordUpdateQueuesRef.current.delete(updatedRecord.id);
            }
        });
        return queuedTask;
    }, [performRecordUpdate]);

    // [Updated] Stable Handler with functional updates and Ref access
    const handleDeleteRecord = useCallback(async (id: string, options?: { confirmed?: boolean }): Promise<boolean> => {
        if (!options?.confirmed && !confirm("정말 이 기록을 삭제하시겠습니까?")) return false;
        
        // Use ref to find record without adding dependency
        const targetRecord = workerRecordsRef.current.find(r => r.id === id);
        if (!targetRecord) return false;

        try {
            await deleteRecordFromDB(id);
        } catch (error) {
            console.error('[PSI][Storage] 기록 삭제 실패:', error);
            setStorageNotice('기록을 삭제하지 못했습니다. 기존 기록은 그대로 유지됩니다. 잠시 후 다시 시도해 주세요.');
            return false;
        }

        setStorageNotice('');
        undoOperationVersionRef.current += 1;
        // 2. Set for potential undo
        setDeletedRecord(targetRecord);
        setShowUndoToast(true);

        // 3. Clear previous timeout if any
        if (undoTimeoutRef.current) clearTimeout(undoTimeoutRef.current);

        // 4. Set auto-dismiss
        undoTimeoutRef.current = setTimeout(() => {
            setShowUndoToast(false);
            setDeletedRecord(null);
        }, 5000); // 5 seconds to undo

        // 5. Reflect the persisted deletion in memory.
        const nextRecords = workerRecordsRef.current.filter(r => r.id !== id);
        workerRecordsRef.current = nextRecords;
        setWorkerRecords(nextRecords);
        return true;
    }, []);

    // [Updated] Undo Handler
    const handleUndoDelete = useCallback(async () => {
        if (!deletedRecord) return;
        const recordToRestore = deletedRecord;
        const operationVersion = undoOperationVersionRef.current;
        if (undoTimeoutRef.current) {
            clearTimeout(undoTimeoutRef.current);
            undoTimeoutRef.current = null;
        }

        try {
            await saveRecordToDB(recordToRestore);
        } catch (error) {
            console.error('[PSI][Storage] 삭제 실행 취소 저장 실패:', error);
            setStorageNotice('삭제 실행 취소를 저장하지 못했습니다. 기록 목록은 변경하지 않았습니다.');
            return;
        }

        setStorageNotice('');
        // Restore to state
        const restored = [...workerRecordsRef.current.filter((record) => record.id !== recordToRestore.id), recordToRestore]
            .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
        workerRecordsRef.current = restored;
        setWorkerRecords(restored);

        // Do not clear a newer deletion's undo state if it started while this write was pending.
        if (undoOperationVersionRef.current === operationVersion) {
            setShowUndoToast(false);
            setDeletedRecord(null);
        }
    }, [deletedRecord]);

    const handleAddSafetyCheck = useCallback(async (input: unknown): Promise<boolean> => {
        const nextRecord: SafetyCheckRecord = {
            ...(input as SafetyCheckRecord),
            id: Date.now().toString(),
        };

        try {
            if (typeof window !== 'undefined' && window.indexedDB) {
                await saveSafetyChecksToDB([nextRecord]);
                // Legacy key cleanup once IDB persistence is active so base64 photos do not bloat localStorage.
                try {
                    localStorage.removeItem('psi_safety_checks');
                } catch {
                    // ignore cleanup failure
                }
            } else {
                const fallbackRecords = [nextRecord, ...safetyCheckRecordsRef.current];
                localStorage.setItem('psi_safety_checks', JSON.stringify(fallbackRecords));
            }
        } catch (error) {
            console.error('[PSI][Storage] 안전점검 기록 저장 실패:', error);
            setStorageNotice('안전점검 기록을 이 기기에 저장하지 못했습니다. 저장 공간을 확인한 뒤 다시 시도해 주세요.');
            return false;
        }

        setStorageNotice('');
        setSafetyCheckRecords((prev) => {
            const next = [nextRecord, ...prev];
            safetyCheckRecordsRef.current = next;
            return next;
        });
        return true;
    }, []);

    // [Updated] Delete All Handler
    const handleDeleteAll = useCallback(async () => {
        const confirmed = await requestPsiConfirm({
            title: '전체 데이터 영구 초기화',
            message: "⚠️ 경고: 모든 데이터가 삭제됩니다.\n\n근로자 기록, 안전 점검 일지, 지적 사항, 사고 빅데이터, 교육자료 초안 등 모든 데이터가 영구적으로 삭제되며 복구할 수 없습니다.\n정말 진행하시겠습니까?",
            confirmLabel: '영구 삭제 실행',
            tone: 'danger',
        });
        if (!confirmed) return;
        
        try {
            await clearDB();
            await purgeAllRegisteredAppStorage({ skipPrimaryDb: true });

            workerRecordsRef.current = [];
            safetyCheckRecordsRef.current = [];
            setWorkerRecords([]);
            setSafetyCheckRecords([]);
            setBriefingData(null);
            setForecastData(null);
            
            emitPsiToast({
                title: '전체 데이터 초기화 완료',
                detail: '시스템의 모든 데이터가 성공적으로 초기화되었습니다.',
                tone: 'success',
                durationMs: 4500,
            });
        } catch (e) {
            console.error("Reset Failed:", e);
            emitPsiToast({
                title: '데이터 초기화 중 오류 발생',
                detail: '일부 오류가 발생했습니다. 페이지를 새로고침 해주세요.',
                tone: 'danger',
                durationMs: 6000,
            });
        }
    }, []);

    const handleCommitWorkerUuidLinks = useCallback(async (updatedRecords: WorkerRecord[]): Promise<number> => {
        if (updatedRecords.length === 0) return 0;
        await saveRecordsToDB(updatedRecords);
        const byId = new Map(updatedRecords.map((record) => [record.id, record]));
        const nextRecords = workerRecordsRef.current.map((record) => byId.get(record.id) || record);
        workerRecordsRef.current = nextRecords;
        setWorkerRecords(nextRecords);
        return updatedRecords.length;
    }, []);

    const handleRollbackImportedRecords = useCallback(async (removeIds: string[], restorePrevious: WorkerRecord[]): Promise<void> => {
        for (const id of removeIds) {
            await deleteRecordFromDB(id);
        }
        if (restorePrevious.length > 0) {
            await saveRecordsToDB(restorePrevious);
        }
        const allData = await loadWorkerRecordsFromDB();
        workerRecordsRef.current = allData;
        setWorkerRecords(allData);
    }, []);

    const handleImport = useCallback(async (records: WorkerRecord[]): Promise<WorkerRecord[]> => {
        const sanitized = selectSafeBackupImports(sanitizeRecords(records), workerRecordsRef.current).records;
        const identityContext = [
            ...workerRecordsRef.current,
            ...sanitized.filter((record) => getWorkerUuidValue(record)),
        ];
        const importedIds = new Set<string>();
        const importedRecords: WorkerRecord[] = [];
        for (const record of sanitized) {
            const profileAwareRecord = applyWorkerProfilePolicy(record, identityContext);
            const normalizedIdentityRecord = applyIdentityPolicy(profileAwareRecord, identityContext);
            const unifiedWorkerRecord = ensureWorkerUuid(normalizedIdentityRecord, identityContext);
            identityContext.push(unifiedWorkerRecord);
            const withMetrics = deriveImportedRecordMetrics(unifiedWorkerRecord);
            const enforced = enforceSafetyLevel(withMetrics);
            const hashed = await attachEvidenceHash(enforced);
            importedIds.add(hashed.id);
            importedRecords.push(hashed);
        }
        await saveRecordsToDB(importedRecords);
        const allData = await loadWorkerRecordsFromDB();
        const mergedById = new Map<string, WorkerRecord>();
        for (const record of importedRecords) {
            mergedById.set(record.id, record);
        }
        for (const record of allData) {
            if (!mergedById.has(record.id)) {
                mergedById.set(record.id, record);
            }
        }
        const mergedImportedData = Array.from(mergedById.values());
        const reconciled = reconcileWorkerProfiles(sanitizeRecords(mergedImportedData));
        workerRecordsRef.current = reconciled.records;
        setWorkerRecords(reconciled.records);
        await saveRecordsToDB(reconciled.records.filter((item) => reconciled.changedIds.includes(item.id)));
        const reviewRecords = reconciled.records.filter((item) => importedIds.has(item.id));
        return reviewRecords.length > 0 ? reviewRecords : importedRecords;
    }, []);

    const handleRestoreSafetyChecks = useCallback(async (incomingChecks: SafetyCheckRecord[]): Promise<number> => {
        if (!Array.isArray(incomingChecks) || incomingChecks.length === 0) return 0;
        const validIncoming = incomingChecks.filter((item): item is SafetyCheckRecord => Boolean(item && typeof item === 'object' && item.id));
        if (validIncoming.length === 0) return 0;

        const mergedById = new Map<string, SafetyCheckRecord>();
        for (const existing of safetyCheckRecordsRef.current) {
            mergedById.set(existing.id, existing);
        }
        const toSave: SafetyCheckRecord[] = [];
        for (const incoming of validIncoming) {
            const current = mergedById.get(incoming.id);
            if (!current) {
                mergedById.set(incoming.id, incoming);
                toSave.push(incoming);
                continue;
            }
            const currentTime = Date.parse(String(current.date || '')) || 0;
            const incomingTime = Date.parse(String(incoming.date || '')) || 0;
            if (incomingTime > currentTime) {
                mergedById.set(incoming.id, incoming);
                toSave.push(incoming);
            }
        }
        if (toSave.length === 0) return 0;

        await saveSafetyChecksToDB(toSave);
        const nextChecks = Array.from(mergedById.values()).sort(
            (a, b) => (Date.parse(String(b.date || '')) || 0) - (Date.parse(String(a.date || '')) || 0),
        );
        safetyCheckRecordsRef.current = nextChecks;
        setSafetyCheckRecords(nextChecks);
        return toSave.length;
    }, []);

    const addWorkerRecords = useCallback(async (newRecords: WorkerRecord[]) => {
        const sanitized = sanitizeRecords(newRecords).map((record) => appendAuditTrail(record, {
            stage: 'ocr',
            timestamp: new Date().toISOString(),
            actor: 'ai-engine',
            note: '신규 OCR 분석 결과 저장',
        }));
        const finalRecords: WorkerRecord[] = [];
        const identityContext = [
            ...workerRecordsRef.current,
            ...sanitized.filter((record) => getWorkerUuidValue(record)),
        ];
        for (const record of sanitized) {
            const profileAwareRecord = applyWorkerProfilePolicy(record, identityContext);
            const normalizedIdentityRecord = applyIdentityPolicy(profileAwareRecord, identityContext);
            const unifiedWorkerRecord = ensureWorkerUuid(normalizedIdentityRecord, identityContext);
            identityContext.push(unifiedWorkerRecord);
            const withIntegrity = {
                ...unifiedWorkerRecord,
                integrityScore: deriveIntegrityScore(unifiedWorkerRecord),
                competencyProfile: deriveCompetencyProfile(unifiedWorkerRecord),
            };
            const enforced = enforceSafetyLevel(withIntegrity);
            const hashed = await attachEvidenceHash(enforced);
            finalRecords.push(hashed);
        }
        await saveRecordsToDB(finalRecords);
        const combined = [...finalRecords, ...workerRecordsRef.current];
        const uniqueSorted = combined
            .filter((v, i, a) => a.findIndex(t => t.id === v.id) === i)
            .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
        workerRecordsRef.current = uniqueSorted;
        setWorkerRecords(uniqueSorted);
    }, []);

    const handleReanalyzeRecord = useCallback(async (record: WorkerRecord): Promise<WorkerRecord | null> => {
        if (!record.originalImage) {
            alert('원본 이미지가 없어 재분석할 수 없습니다. 이미지를 먼저 등록해주세요.');
            return null;
        }
        
        setIsReanalyzing(true);
        try {
            const preparedImageSource = await prepareOcrSourceForGateway(
                record.originalImage,
                record.filename || record.name || 'psi-document',
            );

            const executeRequest = () => requestServerOcrAnalysis({
                recordId: record.id,
                imageSource: preparedImageSource,
                filenameHint: record.filename || record.name,
                ocrEngine: getAiEngineSettings().ocrEngine,
            });

            let serverResult;
            try {
                serverResult = await executeRequest();
            } catch (firstError) {
                if (!isTransientReanalysisError(firstError)) {
                    throw firstError;
                }
                await new Promise((resolve) => setTimeout(resolve, 2000));
                serverResult = await executeRequest();
            }
            
            if (serverResult?.record) {
                const updatedRecord = mergeReanalyzedWorkerRecord(
                    record,
                    serverResult.record,
                    serverResult.trace,
                );
                const saved = await handleUpdateRecord(updatedRecord);
                if (!saved) {
                    alert('재분석 결과를 기기에 저장하지 못했습니다. 저장 공간을 확인한 뒤 다시 시도해 주세요.');
                    return null;
                }
                return workerRecordsRef.current.find((item) => item.id === updatedRecord.id) || updatedRecord;
            }
            alert('재분석 응답에 분석 결과가 포함되지 않았습니다. 잠시 후 다시 시도해 주세요.');
        } catch (e) {
            console.error("Reanalyze failed", e);
            alert(buildReanalysisErrorMessage(e).fullMessage);
        } finally {
            setIsReanalyzing(false);
        }
        return null;
    }, [handleUpdateRecord]);
    
    const shouldBypassAdminGuard =
        shouldBypassAdminGuardForSafetyNotice(window.location.search) ||
        shouldBypassAdminGuardForWorkerTraining({
            currentPage,
            isWorkerKioskMode,
            requestedMode: modeFromUrl,
            sessionId: sessionIdFromUrl,
        });

    if (safetyNoticeFromUrl) {
        return (
            <ErrorBoundary>
                <Suspense fallback={<div className="min-h-screen flex items-center justify-center"><Spinner /></div>}>
                    <WorkerNoticeConfirm rawNoticeParam={safetyNoticeFromUrl} />
                </Suspense>
            </ErrorBoundary>
        );
    }

    if (!shouldBypassAdminGuard && isAdminAuthChecking) {
        return (
            <div className="flex min-h-screen items-center justify-center bg-slate-100 px-4">
                <div className="rounded-2xl border border-slate-200 bg-white px-6 py-5 text-sm font-bold text-slate-600 shadow-lg">
                    관리자 로그인 상태를 확인하고 있습니다.
                </div>
            </div>
        );
    }

    if (!shouldBypassAdminGuard && !isAdminUnlocked) {
        return (
            <ErrorBoundary>
                <AdminLockScreen
                    onUnlock={handleAdminUnlock}
                    errorMessage={adminUnlockError}
                    isSubmitting={isUnlockSubmitting}
                />
            </ErrorBoundary>
        );
    }

    const previousFeature = getPreviousFeature().target;
    const restored = returnedFrame?.frame.page === currentPage ? returnedFrame.frame.position : undefined;
    const restoredDashboard = returnedFrame?.frame.page === currentPage ? returnedFrame.frame.dashboardPosition : undefined;
    const remountKey = returnedFrame?.revision ?? freshEntryRevision;
    const returnLabel = previousFeature?.page === 'safety-nexus' && previousFeature.position?.hub === 'home' && previousFeature.position.tab === 'nexus' &&
        (!previousFeature.nexusView?.workspaceView || ['hq_command', 'field_sphere'].includes(previousFeature.nexusView.workspaceView))
        ? '← 구체로 돌아가기'
        : previousFeature?.page === currentPage ? '← 이전 탭으로 돌아가기'
        : previousFeature ? `← 돌아가기 · ${getRouteLabel(previousFeature.page, uiAudienceMode)}` : '';

    return (
        <ErrorBoundary>
            {currentPage === 'worker-training' && isWorkerKioskMode ? (
                <div className="min-h-screen bg-slate-100 p-4 sm:p-6 lg:p-8">
                    <div className="mx-auto w-full max-w-5xl">
                        <Suspense fallback={<div className="min-h-[240px] flex items-center justify-center"><Spinner /></div>}>
                            <WorkerTraining sessionId={trainingSessionId || sessionIdFromUrl} isKioskMode />
                        </Suspense>
                    </div>
                </div>
            ) : (
                <Layout
                    currentPage={currentPage}
                    restoredScroll={returnedFrame?.frame.page === currentPage ? returnedFrame.frame.scroll : undefined}
                    restorationRevision={remountKey}
                    featureReturnLabel={previousFeature && !(currentPage === 'individual-report' && recordForReport) ? returnLabel : undefined}
                    onFeatureReturn={returnToFeature}
                    setCurrentPage={navigateToPage}
                    onAdminLogout={handleAdminLogout}
                    workerRecords={workerRecords}
                    safetyCheckRecords={safetyCheckRecords}
                    onOpenWorkerRecord={(record) => setModalState({ type: 'recordDetail', record, source: 'ocr-analysis' })}
                >
                    {navigationNotice && <p role="status" className="mb-3 rounded-lg bg-amber-50 p-2 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-100">{navigationNotice}</p>}
                    <Suspense fallback={<div className="min-h-[240px] flex items-center justify-center"><Spinner /></div>}>
                        <StatisticsAccess.Provider value={isAdminUnlocked && !shouldBypassAdminGuard ? {
                            saved: workerRecords,
                            site: nexusView?.workspaceRole === 'field' ? (nexusView.siteScope || '') : undefined,
                            detail: (record, scope, target, close) => (
                                <RecordDetailModal key={record.id} record={record} allRecords={scope} statisticsTarget={target}
                                    onClose={close} onBack={close}
                                    onUpdateRecord={next => handleUpdateRecord(next, record)}
                                    onOpenReport={r => { close(); setReportReturnPage(currentPage); setRecordForReport(applyIdentityPolicy(r)); setIsQrScanMode(false); navigateToPage('individual-report'); }}
                                    onReanalyze={handleReanalyzeRecord} isReanalyzing={isReanalyzing} />
                            ),
                        } : null}>
                        {currentPage === 'dashboard' && <Dashboard key={remountKey} initialDashboardPosition={restoredDashboard} onDashboardPositionChange={reportDashboardPosition} workerRecords={workerRecords} safetyCheckRecords={safetyCheckRecords} onOperationsViewChange={reportBoardPosition} setCurrentPage={(page, entry) => page === 'admin-training' ? openAdminTrainingHandoff() : navigateToPage(page, entry)} initialTrade={dashboardReturnTrade} initialView={dashboardView} onOpenRecord={(record) => setModalState({type:'recordDetail', record, source:'ocr-analysis'})} onOpenNexus={(trade,view,purpose) => { if (!navigateToPage('safety-nexus')) return; setDashboardView(view); setNexusInitialTrade(trade); reportNexusView(nextNexusEntryView(nexusViewRef.current, trade, purpose)); }} />}
                        {currentPage === 'safety-nexus' && (
                            <UnifiedHomeHub
                                entry={!restored && (fieldFlowEntry === 'home-today' || fieldFlowEntry === 'home-work' || fieldFlowEntry === 'home-review' || fieldFlowEntry === 'home-quick') ? fieldFlowEntry : undefined}
                                workerRecords={workerRecords}
                                safetyCheckRecords={safetyCheckRecords}
                                loadState={workerRecordsLoadState}
                                initialTrade={nexusInitialTrade}
                                initialView={nexusView}
                                key={remountKey}
                                restoreTab={restored?.hub === 'home' ? restored.tab : undefined}
                                onPositionChange={reportWorkspacePosition}
                                onBoardPositionChange={reportBoardPosition}
                                initialDashboardPosition={restoredDashboard}
                                onDashboardPositionChange={reportDashboardPosition}
                                onViewChange={reportNexusView}
                                dashboardReturnTrade={dashboardReturnTrade}
                                dashboardView={dashboardView}
                                onSetDashboardView={setDashboardView}
                                onSetDashboardReturnTrade={setDashboardReturnTrade}
                                onSetNexusInitialTrade={setNexusInitialTrade}
                                onNavigateToPage={(page, entry) => page === 'admin-training' ? openAdminTrainingHandoff() : navigateToPage(page, entry)}
                                onOpenRecord={(record, source) => setModalState({ type: 'recordDetail', record, source })}
                            />
                        )}
                        {currentPage === 'sapa-defense-center' && <SapaDefenseCenter workerRecords={workerRecords} onNavigateToPage={navigateToPage} />}
                        {currentPage === 'education-return' && (
                            <UnifiedEducationHub
                                key={remountKey}
                                onPositionChange={reportWorkspacePosition}
                                workerRecords={workerRecords}
                                initialTab={restored?.hub === 'education' ? restored.tab : fieldFlowEntry === 'education-feedback' ? 'return' : fieldFlowEntry === 'education-qr' ? 'qr' : 'a4'}
                                onNavigateToPage={(page) => page === 'admin-training' ? openAdminTrainingHandoff() : navigateToPage(page)}
                            />
                        )}
                        {currentPage === 'accident-bigdata' && (
                            <UnifiedEvidenceReportHub
                                analyticsRecords={analyticsWorkerRecords}
                                loadState={workerRecordsLoadState}
                                paperDecisions={paperReviewDecisions}
                                paperKeyByRecordId={paperKeyByRecordId}
                                workspaceLinkedCount={paperWorkspaceRecords.length}
                                key={remountKey}
                                onPositionChange={reportWorkspacePosition}
                                initialTab={restored?.hub === 'evidence' ? restored.tab : fieldFlowEntry === 'evidence-reports' ? 'reports' : undefined}
                                workerRecords={workerRecords}
                                briefingData={briefingData}
                                setBriefingData={setBriefingData}
                                forecastData={forecastData}
                                setForecastData={setForecastData}
                                onNavigateToPage={navigateToPage}
                                onOpenRecord={(record) => setModalState({ type: 'recordDetail', record, source: 'ocr-analysis' })}
                                onCommitWorkerUuidLinks={handleCommitWorkerUuidLinks}
                            />
                        )}
                        {currentPage === 'ocr-analysis' && (
                            <OcrAnalysis
                                key={remountKey}
                                initialPosition={restored?.hub === 'ocr' ? restored : undefined}
                                initialTask={!restored?paperTask(fieldFlowEntry):undefined}
                                onSuggestionLesson={question=>{if(navigateToPage('a4-education-material'))setEducationQuestion(question)}}
                                initialCapture={fieldFlowEntry === 'ocr-capture'}
                                reviewScope={getOcrReviewEntry(fieldFlowEntry)?.scope}
                                onWorkChange={reportOcrWork}
                                onPositionChange={reportWorkspacePosition}
                                onAnalysisComplete={addWorkerRecords} 
                                existingRecords={workerRecords} 
                                analyticsRecords={analyticsWorkerRecords}
                                onDeleteAll={handleDeleteAll} 
                                onImport={handleImport} 
                                onViewDetails={(r) => setModalState({type:'recordDetail', record:r, source:'ocr-analysis'})}
                                onOpenReport={(r) => { setReportReturnPage('ocr-analysis'); setRecordForReport(applyIdentityPolicy(r)); setIsQrScanMode(false); navigateToPage('individual-report'); }}
                                onDeleteRecord={handleDeleteRecord} 
                                onUpdateRecord={handleUpdateRecord}
                                onNavigateToPredictive={() => navigateToPage('predictive-analysis')}
                                onNavigateToEducation={() => navigateToPage('a4-education-material')}
                                onNavigateToSurvey={() => navigateToPage('survey-intelligence')}
                                onPaperWorkspaceSync={handlePaperWorkspaceSync}
                                paperWorkspaceCount={paperWorkspaceRecords.length}
                                isStartChecklistIncomplete={false}
                            />
                        )}
                        {currentPage === 'monthly-guidance-report' && <MonthlyGuidanceReport workerRecords={analyticsWorkerRecords} workspaceLinkedCount={paperWorkspaceRecords.length} onNavigateToPage={navigateToPage} />}
                        {currentPage === 'a4-education-material' && <A4EducationMaterial suggestionQuestion={educationQuestion} workerRecords={workerRecords} onOpenTraining={openAdminTrainingHandoff} />}
                        {currentPage === 'worker-management' && <WorkerManagement key={remountKey} initialEntry={getWorkerListEntry(fieldFlowEntry)} initialPosition={restored?.hub === 'workers' ? restored : undefined} onPositionChange={reportWorkspacePosition} workerRecords={workerRecords} onViewDetails={(r) => setModalState({type:'workerHistory', record:r, workerName:r.name})} onOpenPhotoRegistration={(r, queueRecordIds) => setModalState({type:'recordDetail', record:r, source:'worker-management-photo-queue', queueRecordIds})} onUpdateRecord={handleUpdateRecord} />}
                        {currentPage === 'individual-report' && (
                            recordForReport ? (
                                <IndividualReport 
                                    record={recordForReport} 
                                    isQrScanMode={isQrScanMode}
                                    history={analyticsWorkerRecords.filter(r => isSameWorkerTimeline(recordForReport, r))}
                                    backLabel={previousFeature ? returnLabel : undefined}
                                    onBack={() => { if (!returnToFeature() && !previousFeature) navigateToPage(reportReturnPage); }}
                                    onUpdateRecord={async (updated) => {
                                        const normalized = applyIdentityPolicy(updated, workerRecordsRef.current);
                                        const saved = await handleUpdateRecord(normalized);
                                        if (saved) {
                                            const persisted = workerRecordsRef.current.find((item) => item.id === normalized.id) || normalized;
                                            setRecordForReport(persisted);
                                        }
                                        return saved;
                                    }}
                                />
                            ) : (
                                <div className="mx-auto max-w-xl rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-sm dark:border-slate-700 dark:bg-slate-900">
                                    <h2 className="text-lg font-black text-slate-900 dark:text-white">선택된 근로자 리포트가 없습니다.</h2>
                                    <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">위험성평가 분석 목록에서 근로자를 선택해 리포트를 열어 주세요.</p>
                                    <button
                                        type="button"
                                        onClick={() => navigateToPage('ocr-analysis')}
                                        className="mt-5 min-h-11 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-black text-white hover:bg-indigo-500"
                                    >
                                        위험성평가 분석으로 이동
                                    </button>
                                </div>
                            )
                        )}
                        {currentPage === 'survey-intelligence' && (
                            <SurveyIntelligence
                                fieldSiteId={nexusView?.workspaceRole==='field'?nexusView.siteScope:undefined}
                                savedRecords={workerRecords}
                                onSaveLearning={handleUpdateRecord}
                                onOpenRecord={(record) => setModalState({ type: 'recordDetail', record, source: 'ocr-analysis' })}
                                workerRecords={analyticsWorkerRecords}
                                paperDecisions={paperReviewDecisions}
                                paperKeyByRecordId={paperKeyByRecordId}
                                workspaceLinkedCount={paperWorkspaceRecords.length}
                                workspaceSourceLabel={paperWorkspaceSourceLabel}
                            />
                        )}
                        {currentPage === 'predictive-analysis' && (
                            <PredictiveAnalysis
                                onOpenRecord={(record) => setModalState({ type: 'recordDetail', record, source: 'ocr-analysis' })}
                                workerRecords={analyticsWorkerRecords}
                                paperDecisions={paperReviewDecisions}
                                paperKeyByRecordId={paperKeyByRecordId}
                                workspaceLinkedCount={paperWorkspaceRecords.length}
                                workspaceSourceLabel={paperWorkspaceSourceLabel}
                                onNavigateToPage={navigateToPage}
                            />
                        )}
                        {currentPage === 'performance-analysis' && (
                            <PerformanceAnalysis
                                workerRecords={analyticsWorkerRecords}
                                paperDecisions={paperReviewDecisions}
                                paperKeyByRecordId={paperKeyByRecordId}
                                workspaceLinkedCount={paperWorkspaceRecords.length}
                                onOpenRecord={(record) => setModalState({ type: 'recordDetail', record, source: 'ocr-analysis' })}
                                onCommitWorkerUuidLinks={handleCommitWorkerUuidLinks}
                            />
                        )}
                        {currentPage === 'safety-checks' && <SafetyChecks workerRecords={workerRecords} checkRecords={safetyCheckRecords} onAddCheck={handleAddSafetyCheck} />}
                        {currentPage === 'site-issue-management' && <SiteIssueManagement workerRecords={workerRecords} onOpenInspector={() => navigateToPage('safety-inspector')} />}
                        {currentPage === 'reports' && <Reports workerRecords={analyticsWorkerRecords} workspaceLinkedCount={paperWorkspaceRecords.length} briefingData={briefingData} setBriefingData={setBriefingData} forecastData={forecastData} setForecastData={setForecastData} onNavigateToPage={navigateToPage} />}
                        {currentPage === 'admin-training' && <AdminTraining />}
                        {currentPage === 'worker-training' && <WorkerTraining sessionId={trainingSessionId} />}
                        {currentPage === 'safety-behavior-management' && <SafetyBehaviorManagement workerRecords={workerRecords} />}
                        {currentPage === 'safety-inspector' && <SafetyInspector onUnsavedChange={(dirty) => { inspectorDirtyRef.current = dirty; }} />}
                        {currentPage === 'safety-compliance-hub' && (
                            <UnifiedInspectionHub
                                key={remountKey}
                                onPositionChange={reportWorkspacePosition}
                                initialRegisterView={restored?.hub === 'inspection' ? restored.register : undefined}
                                initialActionTarget={restored?.hub === 'inspection' ? restored.target : undefined}
                                workerRecords={workerRecords}
                                initialTab={restored?.hub === 'inspection' ? restored.tab : fieldFlowEntry === 'inspection-ledger' ? 'issues' : 'inspector'}
                                onUnsavedChange={(dirty) => { inspectorDirtyRef.current = dirty; }}
                                onNavigateToPage={navigateToPage}
                            />
                        )}
                        {currentPage === 'feedback' && <Feedback />}
                        {currentPage === 'introduction' && <Introduction workerRecords={workerRecords} onNavigateToPage={navigateToPage} />}
                        {currentPage === 'settings' && (
                            <Settings
                                workerRecords={workerRecords}
                                safetyCheckRecords={safetyCheckRecords}
                                onResetAllData={handleDeleteAll}
                                onImport={handleImport}
                                onRollbackRecords={handleRollbackImportedRecords}
                                onRestoreSafetyChecks={handleRestoreSafetyChecks}
                                onNavigateToPage={navigateToPage}
                            />
                        )}
                        {currentPage === 'field-context-input' && <FieldContextInput />}
                        {currentPage === 'intervention-coaching' && <InterventionCoaching workerRecords={workerRecords} onNavigateToPage={navigateToPage} />}
                        {currentPage === 'judgment-tagging-input' && <JudgmentTaggingInput />}
                        </StatisticsAccess.Provider>
                    </Suspense>
                </Layout>
            )}
            {storageNotice && (
                <div className="fixed inset-x-3 top-3 z-[10000] mx-auto max-w-2xl sm:inset-x-6" role="alert" aria-live="assertive">
                    <div className="flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-amber-950 shadow-xl dark:border-amber-500/50 dark:bg-amber-950 dark:text-amber-100">
                        <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-amber-200 text-sm font-black dark:bg-amber-800" aria-hidden="true">!</span>
                        <p className="min-w-0 flex-1 text-sm font-semibold leading-6">{storageNotice}</p>
                        <button
                            type="button"
                            onClick={() => setStorageNotice('')}
                            className="min-h-10 min-w-10 rounded-xl px-2 text-sm font-black text-amber-900 hover:bg-amber-100 dark:text-amber-100 dark:hover:bg-amber-900"
                            aria-label="저장 안내 닫기"
                        >
                            닫기
                        </button>
                    </div>
                </div>
            )}
            <Suspense fallback={null}>
            {modalState.type === 'workerHistory' && modalState.record && <WorkerHistoryModal workerName={modalState.workerName!} allRecords={workerRecords} initialSelectedRecord={modalState.record} onClose={() => setModalState({type:null})} onViewDetails={(r) => setModalState({type:'recordDetail', record:r})} onUpdateRecord={handleUpdateRecord} onDeleteRecord={handleDeleteRecord} />}
            {modalState.type === 'recordDetail' && modalState.record && (() => {
                const latestRecord = workerRecords.find((item) => item.id === modalState.record!.id) || modalState.record!;
                const hasPhoto = (record: WorkerRecord) => Boolean(typeof record.profileImage === 'string' && record.profileImage.length > 50);
                const queueIds = Array.isArray(modalState.queueRecordIds) ? modalState.queueRecordIds : [];
                const currentQueueIndex = queueIds.findIndex((id) => id === latestRecord.id);
                const nextQueueRecord = currentQueueIndex >= 0
                    ? queueIds
                        .slice(currentQueueIndex + 1)
                        .map((id) => workerRecords.find((item) => item.id === id))
                        .find((item): item is WorkerRecord => Boolean(item) && !hasPhoto(item)) || null
                    : null;
                return (
                <RecordDetailModal 
                    record={latestRecord}
                    allRecords={workerRecords}
                    onClose={() => setModalState({type:null})} 
                    onBack={() => (modalState.source === 'worker-management-photo-queue' || modalState.source === 'ocr-analysis') ? setModalState({type:null}) : setModalState({type:'workerHistory', record:latestRecord, workerName:latestRecord.name})}
                    onUpdateRecord={handleUpdateRecord} 
                    onOpenReport={(r) => { setModalState({type:null}); setReportReturnPage(currentPage); setRecordForReport(applyIdentityPolicy(r)); setIsQrScanMode(false); navigateToPage('individual-report'); }} 
                    onReanalyze={handleReanalyzeRecord} 
                    isReanalyzing={isReanalyzing} 
                    queueContext={modalState.source === 'worker-management-photo-queue' ? {
                        currentIndex: currentQueueIndex >= 0 ? currentQueueIndex + 1 : 1,
                        total: queueIds.length,
                        nextRecordName: nextQueueRecord?.name || null,
                    } : undefined}
                    onOpenNextRecord={nextQueueRecord ? (() => setModalState({
                        type:'recordDetail',
                        record: nextQueueRecord,
                        source:'worker-management-photo-queue',
                        queueRecordIds: queueIds,
                    })) : undefined}
                />
                );
            })()}
            </Suspense>

            {/* Undo Delete Toast */}
            {showUndoToast && (
                <div className="fixed bottom-[calc(env(safe-area-inset-bottom)+5.25rem)] sm:bottom-6 right-4 sm:right-6 left-4 sm:left-auto z-[9999] animate-fade-in-up">
                    <div className="bg-slate-900 text-white px-4 sm:px-6 py-3 sm:py-4 rounded-xl sm:rounded-2xl shadow-2xl flex flex-col sm:flex-row items-stretch sm:items-center gap-3 sm:gap-4 border border-slate-700">
                        <div className="flex items-center gap-2">
                            <div className="bg-slate-700 p-1.5 rounded-full shrink-0">
                                <svg className="w-4 h-4 text-slate-300" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" /></svg>
                            </div>
                            <span className="text-xs sm:text-sm font-bold">기록이 삭제되었습니다.</span>
                        </div>
                        <button 
                            onClick={handleUndoDelete}
                            className="bg-indigo-600 hover:bg-indigo-500 text-white px-4 py-2 rounded-lg sm:rounded-xl text-xs font-black transition-colors flex items-center justify-center gap-1.5 w-full sm:w-auto"
                        >
                            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M3 10h10a8 8 0 018 8v2M3 10l6 6m-6-6l6-6" /></svg>
                            실행 취소 (Undo)
                        </button>
                    </div>
                </div>
            )}
        </ErrorBoundary>
    );
};
export default App;
