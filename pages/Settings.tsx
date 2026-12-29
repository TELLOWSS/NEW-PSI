import { escapeSpreadsheetCsvCell } from '../utils/spreadsheetCsv';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import type { AppSettings, Page, SafetyCheckRecord, WorkerRecord } from '../types';
import { API_MODE_WARNING_MESSAGE, getIsPaidApiMode, setIsPaidApiMode } from '../utils/apiModeUtils';
import { PSI_APP_VERSION, PSI_SYSTEM_NAME } from '../lib/appInfo';
import { InterpretationCardGrid, type InterpretationCardItem } from '../components/shared/InterpretationCardGrid';
import { NoticeCallout } from '../components/shared/NoticeCallout';
import { SummaryMetricGrid } from '../components/shared/SummaryMetricGrid';
import { ActionButton } from '../components/shared/ActionButton';
import { extractMessage } from '../utils/errorUtils';
import { BRAND_TONE } from '../utils/brandToneTokens';
import {
    fetchHarnessPersistenceHealth,
    fetchHarnessWorkflowStatus,
    type HarnessPersistenceHealth,
    type HarnessWorkflowDiagnostics,
} from '../services/harnessService';
import { getStoredTheme, getResolvedTheme, setTheme, watchSystemThemeChange, THEME_CHANGED_EVENT, type ThemeMode } from '../utils/themeUtils';
import type { UIViewMetricRecord } from '../utils/uiViewModeMetrics';
import { createMetricSessionId, trackUIViewMetric } from '../utils/uiViewModeMetrics';
import { resolveOcrExecutionKeyStatus } from '../utils/ocrExecutionKeyStatus';
import { resetUiCompositionConfig } from '../utils/uiCompositionConfig';
import {
    AI_ENGINE_SETTINGS_CHANGED_EVENT,
    getAiEngineSettings,
    getOcrEngineLabel,
    setAiEngineSettings,
    type AiEngineSettings,
    type OcrEngineMode,
} from '../utils/aiEngineSettings';
import {
    COMPETENCY_WEIGHT_FIELDS,
    COMPETENCY_WEIGHT_PRESETS,
    DEFAULT_COMPETENCY_WEIGHTS,
    getScoreWeightSum,
    sanitizeCompetencyWeights,
} from '../utils/competencyWeights';
import { getSafetyLevelDisplayLabel } from '../utils/safetyLevelUtils';
import {
    CURRENT_SITE_TRAINING_LANGUAGE_CODES as CURRENT_SITE_LANGUAGE_SET,
    TRAINING_LANGUAGE_OPTIONS as SHARED_TRAINING_LANGUAGE_OPTIONS,
} from '../utils/constructionTrainingTranslation';
import { useDevMode } from '../contexts/DevModeContext';
import { useOperationalMode } from '../contexts/OperationalModeContext';
import { emitPsiToast } from '../utils/psiToast';
import { requestPsiConfirm } from '../utils/psiConfirm';
import {
    clearAllStoredBrowserApiKeys,
    getApiKeyStorageMode,
    getStoredBrowserApiKey,
    setApiKeyStorageMode,
    setStoredBrowserApiKey,
    type ApiKeyStorageMode,
} from '../utils/apiKeyStorage';
import { SiteWeatherBadge } from '../components/shared/SiteWeatherBadge';
import { KOREA_SITE_WEATHER_REGIONS, inferSiteWeatherRegion } from '../utils/siteWeatherService';
import {
    ASSESSMENT_CADENCE_OPTIONS,
    activateAssessmentCyclePolicy,
    DEFAULT_ASSESSMENT_CYCLE,
    getAssessmentCycleCopy,
    hasAssessmentCyclePolicyChanged,
    normalizeAssessmentCycle,
    notifyAssessmentCycleChanged,
    PSI_APP_SETTINGS_STORAGE_KEY,
} from '../utils/assessmentCycle';
import styles from './Settings.module.css';
import { PsiCompanyAuditPanel } from '../components/management/PsiCompanyAuditPanel';
import { FreeTierCapacityPlanner } from '../components/management/FreeTierCapacityPlanner';
import {OperatorReleaseProof} from '../components/management/OperatorReleaseProof';
import { BackdropSkinStudio } from '../components/settings/BackdropSkinStudio';
import { BackupRestoreCenter } from '../components/backup/BackupRestoreCenter';

const TRAINING_LANGUAGE_OPTIONS = SHARED_TRAINING_LANGUAGE_OPTIONS.map(({ code, label }) => ({
    code,
    label: `${label.ko} (${code})`,
}));

const VALID_TRAINING_LANGUAGE_CODES = new Set(TRAINING_LANGUAGE_OPTIONS.map((item) => item.code));
const isValidTrainingLanguageCode = (code: string): code is (typeof TRAINING_LANGUAGE_OPTIONS)[number]['code'] => VALID_TRAINING_LANGUAGE_CODES.has(code as (typeof TRAINING_LANGUAGE_OPTIONS)[number]['code']);

const normalizeTrainingLanguagePreset = (input?: string[]): string[] => {
    if (!Array.isArray(input)) return [...CURRENT_SITE_LANGUAGE_SET];

    const normalized = Array.from(new Set(input.filter((code): code is (typeof TRAINING_LANGUAGE_OPTIONS)[number]['code'] => isValidTrainingLanguageCode(code))));
    if (normalized.length === 0) return [...CURRENT_SITE_LANGUAGE_SET];
    return normalized;
};

const toFiniteOr = (value: unknown, fallback: number): number => {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
};

const isManagementRole = (field: string) => /관리|팀장|부장|과장|기사|공무|소장/.test(field);
const UI_VIEW_MODE_METRICS_KEY = 'psi_view_mode_metrics';
const PRESET_PINNED_SOURCE_TARGET_RATE = 60;
const GUIDE_COPY_WINNER_LOCK_KEY = 'psi_settings_guide_copy_winner_v1';
const GUIDE_COPY_OBSERVE_MS = 24 * 60 * 60 * 1000;
const GUIDE_COPY_MIN_EVENTS = 8;
const GUIDE_COPY_MIN_GAP = 2;
const SETTINGS_SECTION_LINKS = [
    { id: 'settings-display', label: '화면' },
    { id: 'settings-core', label: '분석·현장' },
    { id: 'settings-backup', label: '백업·복구' },
    { id: 'settings-policy', label: '승인·점수' },
    { id: 'settings-operations', label: '배치·연동' },
    { id: 'settings-languages', label: '교육 언어' },
] as const;
const SETTINGS_NAV_SCROLL_OFFSET_PX = 148;

type SettingsSectionId = (typeof SETTINGS_SECTION_LINKS)[number]['id'];
type SettingsTabId = 'site' | 'backup' | 'display' | 'policy' | 'ops' | 'all';

const SETTINGS_TABS: ReadonlyArray<{ id: SettingsTabId; label: string }> = [
    { id: 'site', label: '현장 · 주기 · 언어' },
    { id: 'backup', label: '백업 · 복구' },
    { id: 'display', label: '화면 · 테마 · 스킨' },
    { id: 'policy', label: '승인 · 점수 기준' },
    { id: 'ops', label: 'AI · ERP · 운영' },
    { id: 'all', label: '전체 보기' },
];

const SETTINGS_SECTION_TAB_MAP: Record<SettingsSectionId, SettingsTabId> = {
    'settings-display': 'display',
    'settings-core': 'site',
    'settings-backup': 'backup',
    'settings-policy': 'policy',
    'settings-operations': 'ops',
    'settings-languages': 'site',
};

type GuideCopyVariant = 'A' | 'B';
type GuideCopyWinnerLock = {
    winner: GuideCopyVariant;
    lockedAt: string;
    sampleA: number;
    sampleB: number;
    windowHours: number;
};

const readGuideCopyWinnerLock = (): GuideCopyWinnerLock | null => {
    try {
        if (typeof window === 'undefined') return null;
        const raw = window.localStorage.getItem(GUIDE_COPY_WINNER_LOCK_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw) as Partial<GuideCopyWinnerLock>;
        if (parsed?.winner !== 'A' && parsed?.winner !== 'B') return null;
        return {
            winner: parsed.winner,
            lockedAt: typeof parsed.lockedAt === 'string' ? parsed.lockedAt : new Date().toISOString(),
            sampleA: Number(parsed.sampleA || 0),
            sampleB: Number(parsed.sampleB || 0),
            windowHours: Number(parsed.windowHours || 24),
        };
    } catch {
        return null;
    }
};

const getWorkerIdentityKey = (record: WorkerRecord): string => {
    return String(
        record.worker_uuid
        || record.workerUuid
        || record.employeeId
        || record.qrId
        || `${record.name || 'unknown'}::${record.teamLeader || '미지정'}::${record.jobField || '미분류'}`,
    ).trim();
};

const inferHarnessWorkflowState = (record: Partial<WorkerRecord>): string => {
    if (record.workflowState) return record.workflowState;
    if (record.secondPassStatus === 'IN_PROGRESS') return 'second_pass_analyzing';
    if (record.reviewStatus === 'PENDING' || record.approvalStatus === 'PENDING') return 'awaiting_manager_approval';
    if (record.ocrErrorType || record.secondPassStatus === 'NEEDED') return 'manual_review_required';
    if (record.secondPassStatus === 'DONE' || record.reviewStatus === 'APPROVED' || record.approvalStatus === 'APPROVED') return 'completed';
    return 'uploaded';
};

const inferHarnessRiskDecision = (record: Partial<WorkerRecord>): string => {
    if (record.riskDecision) return record.riskDecision;
    if (record.ocrErrorType) return 'IMMEDIATE_ATTENTION';
    if (record.secondPassStatus === 'NEEDED') return 'SUPPLEMENTARY_REVIEW';
    return 'SAFE_TO_PROCEED';
};

const inferHarnessApprovalState = (record: Partial<WorkerRecord>, workflowState: string): string => {
    if (record.approvalState) return record.approvalState;
    if (record.reviewStatus === 'REJECTED') return 'REJECTED';
    if (record.reviewStatus === 'APPROVED' || record.approvalStatus === 'APPROVED') return 'APPROVED';
    if (workflowState === 'manual_review_required' || workflowState === 'awaiting_manager_approval' || workflowState === 'second_pass_analyzing') return 'PENDING';
    return 'NOT_REQUIRED';
};

const getHarnessPersistenceState = (record: Partial<WorkerRecord>): 'connected' | 'fallback' | 'pending' => {
    if (String(record.harnessPersistenceWarning || '').trim()) return 'fallback';
    if (String(record.workflowRunId || '').trim()) return 'connected';
    return 'pending';
};

const summarizeHarnessRecords = (records: WorkerRecord[]) => {
    const latestRecords = Array.from(
        records.reduce((map, record) => {
            const key = getWorkerIdentityKey(record);
            const current = map.get(key);
            if (!current || new Date(record.date).getTime() >= new Date(current.date).getTime()) {
                map.set(key, record);
            }
            return map;
        }, new Map<string, WorkerRecord>()).values(),
    );

    return latestRecords.reduce((summary, record) => {
        const workflowState = inferHarnessWorkflowState(record);
        const riskDecision = inferHarnessRiskDecision(record);
        const approvalState = inferHarnessApprovalState(record, workflowState);
        const persistenceState = getHarnessPersistenceState(record);

        summary.total += 1;
        if (String(record.workflowRunId || '').trim()) summary.runLinked += 1;
        if (persistenceState === 'connected') summary.connected += 1;
        if (persistenceState === 'fallback') summary.fallback += 1;
        if (persistenceState === 'pending') summary.pending += 1;
        if (approvalState === 'PENDING' || approvalState === 'REQUIRED') summary.approvalBacklog += 1;
        if (workflowState === 'manual_review_required' || workflowState === 'awaiting_manager_approval' || workflowState === 'second_pass_analyzing') summary.reviewNeeded += 1;
        if (riskDecision === 'IMMEDIATE_ATTENTION' || riskDecision === 'CRITICAL_STOP') summary.immediateAttention += 1;
        return summary;
    }, {
        total: 0,
        runLinked: 0,
        connected: 0,
        fallback: 0,
        pending: 0,
        approvalBacklog: 0,
        reviewNeeded: 0,
        immediateAttention: 0,
    });
};

type HarnessProbeResult = {
    status: 'idle' | 'loading' | 'success' | 'error';
    diagnostics?: HarnessWorkflowDiagnostics;
    message?: string;
    warning?: string | null;
    workflowState?: string;
    riskDecision?: string;
    approvalState?: string;
    overrideCount?: number;
    criticalRuleCount?: number;
    ruleImpactNarrative?: string;
    ruleImpactRuleCodes?: string[];
    checkedAt?: string;
};

type HarnessHealthState = {
    status: 'idle' | 'loading' | 'success' | 'error';
    data?: HarnessPersistenceHealth;
    message?: string;
};

type DirectControlState = {
    status: 'idle' | 'loading' | 'success' | 'warning' | 'error';
    title: string;
    detail: string;
    checkedAt?: string;
};

const formatCentralStorageMessage = (message?: string | null): string => {
    const raw = String(message || '').trim();
    if (!raw) return '';
    if (/Supabase.*환경변수|환경변수.*Supabase|SUPABASE/i.test(raw)) {
        return '공동 저장소 연결 정보가 아직 준비되지 않았습니다. 서비스 운영 설정을 확인해 주세요.';
    }
    return raw
        .replace(/Supabase/g, '중앙 저장소')
        .replace(/환경변수/g, '연결값')
        .replace(/service_role/g, '서버 운영키')
        .replace(/\banon\b/g, '제한 운영키')
        .replace(/workflow run/gi, '처리 기록');
};

const downloadTextFile = (fileName: string, content: string, mimeType: string) => {
    const blob = new Blob([content], { type: mimeType });
    const objectUrl = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = objectUrl;
    anchor.download = fileName;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    URL.revokeObjectURL(objectUrl);
};

interface SettingsProps {
    workerRecords?: WorkerRecord[];
    safetyCheckRecords?: SafetyCheckRecord[];
    onResetAllData?: () => Promise<void> | void;
    onImport?: (records: WorkerRecord[]) => Promise<WorkerRecord[]>;
    onRollbackRecords?: (removeIds: string[], restorePrevious: WorkerRecord[]) => Promise<void>;
    onRestoreSafetyChecks?: (records: SafetyCheckRecord[]) => Promise<number>;
    onNavigateToPage?: (page: Page) => void;
}

const SettingsGuide: React.FC<{ onClose: () => void; isDeveloperExperience: boolean }> = ({ onClose, isDeveloperExperience }) => {
    return (
        <section className={`${styles.guide} animate-fade-in-up`} aria-labelledby="settings-guide-title">
            <button type="button" onClick={onClose} className={styles.guideClose} aria-label="설정 가이드 닫기">
                <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
            </button>

            <div className={styles.guideHeader}>
                <p className={styles.sectionEyebrow}>처음 설정하는 분을 위한 안내</p>
                <h3 id="settings-guide-title" className="mt-1 text-xl font-black text-slate-900 dark:text-slate-100">3단계로 끝내는 시스템 설정</h3>
                <p className="mt-2 text-sm font-semibold leading-6 text-slate-600 dark:text-slate-400">
                    {isDeveloperExperience
                        ? '연결 정보, 현장 정보, 공종 순서로 입력한 뒤 마지막에 저장·적용하면 됩니다.'
                        : '현장 정보, 위험성평가 운영 주기, 공종 순서로 입력한 뒤 마지막에 저장·적용하면 됩니다.'}
                </p>
            </div>

            <div className={styles.guideSteps}>
                <article className={styles.guideStep}>
                    <span className={styles.guideStepNumber}>1</span>
                    <h4 className="mt-4 text-base font-black text-slate-900 dark:text-slate-100">
                        {isDeveloperExperience ? '분석 서비스 연결' : '현장 정보 입력'}
                    </h4>
                    <p className="mt-2 text-xs font-semibold leading-5 text-slate-600 dark:text-slate-400">
                        {isDeveloperExperience
                            ? <>Google Gemini를 사용하려면 <strong className="text-slate-900 dark:text-slate-100">분석 서비스 연결키(API 키)</strong>가 필요합니다.</>
                            : '현장명과 관리자 이름은 모든 리포트의 헤더와 인증서에 반영됩니다. 실제 표기와 같은지 확인하세요.'}
                    </p>
                    {isDeveloperExperience && (
                    <a href="https://aistudio.google.com/app/apikey" target="_blank" rel="noreferrer" className="mt-4 inline-flex min-h-[40px] items-center rounded-lg border border-sky-200 bg-white px-3 text-xs font-black text-sky-700 hover:bg-sky-50">
                        Google에서 키 발급받기
                    </a>
                    )}
                </article>

                <article className={styles.guideStep}>
                    <span className={styles.guideStepNumber}>2</span>
                    <h4 className="mt-4 text-base font-black text-slate-900 dark:text-slate-100">
                        {isDeveloperExperience ? '현장 정보 입력' : '운영 주기 선택'}
                    </h4>
                    <p className="mt-2 text-xs font-semibold leading-5 text-slate-600 dark:text-slate-400">
                        {isDeveloperExperience
                            ? '현장명과 관리자 이름은 모든 리포트의 헤더와 인증서에 반영됩니다. 실제 표기와 같은지 확인하세요.'
                            : '일일·주간·격주·월간·맞춤 중 현장의 실제 기록지 작성 방식과 같은 주기를 선택하세요.'}
                    </p>
                </article>

                <article className={styles.guideStep}>
                    <span className={styles.guideStepNumber}>3</span>
                    <h4 className="mt-4 text-base font-black text-slate-900 dark:text-slate-100">공종 및 팀 등록</h4>
                    <p className="mt-2 text-xs font-semibold leading-5 text-slate-600 dark:text-slate-400">
                        현장의 공종을 쉼표로 구분해 입력하면 작업 화면의 선택 목록으로 자동 반영됩니다.
                    </p>
                </article>
            </div>
        </section>
    );
};

const Settings: React.FC<SettingsProps> = ({
    workerRecords = [],
    safetyCheckRecords = [],
    onResetAllData,
    onImport,
    onRollbackRecords,
    onRestoreSafetyChecks,
    onNavigateToPage,
}) => {
    const { isDevMode } = useDevMode();
    const { mode: operationalMode } = useOperationalMode();
    const isDeveloperExperience = isDevMode && operationalMode === 'developer';
    const [settings, setSettings] = useState<AppSettings>({
        siteName: '용인 푸르지오 원클러스터 2,3단지',
        siteRegionCode: 'yongin-cheoin',
        siteManager: '정 용 현',
        safetyManager: '박 성 훈',
        jobFields: ['시스템', '용역', '철근', '분석', '배체정리', '형틀', '타설', '미장', '견출', '설비', '전기'],
        apiKey: '',
        assessmentCycle: DEFAULT_ASSESSMENT_CYCLE,
        trainingLanguagePreset: [...CURRENT_SITE_LANGUAGE_SET],
        competencyWeights: DEFAULT_COMPETENCY_WEIGHTS,
        safetyLevelThresholds: {
            advancedMin: 80,
            intermediateMin: 60,
        },
        approvalPolicy: {
            strictRoleGate: false,
        },
        feedbackChannel: {
            webhookUrl: '',
            timeoutMs: 8000,
            includeMetadata: true,
        },
    });
    const [savedSettingsSnapshot, setSavedSettingsSnapshot] = useState<AppSettings>(() => settings);

    const [jobFieldInput, setJobFieldInput] = useState('');
    const [showKey, setShowKey] = useState(false);
    const [showGuide, setShowGuide] = useState(false);
    const [isPaidApiMode, setIsPaidApiModeState] = useState(false);
    const [freeApiKey, setFreeApiKey] = useState('');
    const [paidApiKey, setPaidApiKey] = useState('');
    const [apiKeyStorageMode, setApiKeyStorageModeState] = useState<ApiKeyStorageMode>(() => getApiKeyStorageMode());
    const [weightHistory, setWeightHistory] = useState<Array<{
        timestamp: string;
        previousVersion: string | null;
        nextVersion: string;
        weights: AppSettings['competencyWeights'];
    }>>([]);
    const [harnessProbeResults, setHarnessProbeResults] = useState<Record<string, HarnessProbeResult>>({});
    const [isHarnessProbeLoading, setIsHarnessProbeLoading] = useState(false);
    const [harnessHealthState, setHarnessHealthState] = useState<HarnessHealthState>({ status: 'idle' });
    const [aiEngineSettings, setAiEngineSettingsState] = useState<AiEngineSettings>(() => getAiEngineSettings());
    const [directControlState, setDirectControlState] = useState<DirectControlState>({
        status: 'idle',
        title: '직접 제어 대기',
        detail: '상단 버튼으로 현재 상태 확인, 기준 체크, 운영 모드 변경을 바로 실행할 수 있습니다.',
    });
    const [themeMode, setThemeMode] = useState<ThemeMode>(() => getStoredTheme());
    const [resolvedTheme, setResolvedTheme] = useState<'light' | 'dark'>(() => getResolvedTheme(getStoredTheme()));
    const [activeSettingsSection, setActiveSettingsSection] = useState<SettingsSectionId>('settings-display');
    const [activeSettingsTab, setActiveSettingsTab] = useState<SettingsTabId>('site');
    const isSettingsPanelHidden = (tab: Exclude<SettingsTabId, 'all'>) =>
        activeSettingsTab !== 'all' && activeSettingsTab !== tab;
    const [viewportWidth, setViewportWidth] = useState<number>(() => (typeof window !== 'undefined' ? window.innerWidth : 1280));
    const [isTouchPointer, setIsTouchPointer] = useState<boolean>(() => (typeof window !== 'undefined' ? window.matchMedia?.('(hover: none) and (pointer: coarse)').matches ?? false : false));
    const [prefersReducedMotion, setPrefersReducedMotion] = useState<boolean>(() => (typeof window !== 'undefined' ? window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false : false));
    const [uiViewMetrics, setUIViewMetrics] = useState<UIViewMetricRecord[]>([]);
    const quickActionMetricSessionRef = useRef<string>(createMetricSessionId('settings'));
    const [guideCopyWinnerLock, setGuideCopyWinnerLock] = useState<GuideCopyWinnerLock | null>(() => readGuideCopyWinnerLock());
    const guideCopyVariantBySession = useMemo<GuideCopyVariant>(() => {
        const seed = quickActionMetricSessionRef.current;
        let hash = 0;
        for (let i = 0; i < seed.length; i += 1) {
            hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
        }
        return hash % 2 === 0 ? 'A' : 'B';
    }, []);
    const guideCopyVariant: GuideCopyVariant = guideCopyWinnerLock?.winner ?? guideCopyVariantBySession;
    const guideCopyLabel = guideCopyVariant === 'A' ? '빠른 시작 가이드' : '처음 사용 안내';

    const trackQuickAction = (actionKey: string, payload?: Record<string, unknown>) => {
        trackUIViewMetric('cta_click', 'settings', quickActionMetricSessionRef.current, {
            actionKey,
            panel: 'pc_quick_actions',
            ...payload,
        });
    };

    const activeApiKeyStatus = useMemo(() => resolveOcrExecutionKeyStatus({
        isPaidApiMode,
        freeLocalKey: freeApiKey,
        paidLocalKey: paidApiKey,
    }), [freeApiKey, isPaidApiMode, paidApiKey]);

    const harnessSourceRecords = useMemo<WorkerRecord[]>(() => workerRecords.filter((record) => !isManagementRole(record.jobField)), [workerRecords]);
    const harnessSummary = useMemo(() => summarizeHarnessRecords(harnessSourceRecords), [harnessSourceRecords]);
    const harnessCandidates = useMemo(() => {
        const latestRecords: WorkerRecord[] = Array.from(
            harnessSourceRecords.reduce((map, record) => {
                const key = getWorkerIdentityKey(record);
                const current = map.get(key);
                if (!current || new Date(record.date).getTime() >= new Date(current.date).getTime()) {
                    map.set(key, record);
                }
                return map;
            }, new Map<string, WorkerRecord>()).values(),
        );

        return latestRecords
            .filter((record) => String(record.workflowRunId || '').trim())
            .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
            .slice(0, 5);
    }, [harnessSourceRecords]);

    const normalizedAdvancedThreshold = Math.min(100, Math.max(0, Math.round(settings.safetyLevelThresholds?.advancedMin ?? 80)));
    const normalizedIntermediateThreshold = Math.min(
        normalizedAdvancedThreshold,
        Math.min(100, Math.max(0, Math.round(settings.safetyLevelThresholds?.intermediateMin ?? 60)))
    );

    const getPreviewSafetyLevel = (score: number): '초급' | '중급' | '고급' => {
        if (score >= normalizedAdvancedThreshold) return '고급';
        if (score >= normalizedIntermediateThreshold) return '중급';
        return '초급';
    };

    const resolvedCompetencyWeights = sanitizeCompetencyWeights(settings.competencyWeights);
    const weightSum = getScoreWeightSum(resolvedCompetencyWeights);
    const repeatViolationMultiplier = resolvedCompetencyWeights.repeatViolationPenalty;
    const assessmentCycle = normalizeAssessmentCycle(settings.assessmentCycle);
    const assessmentCycleCopy = getAssessmentCycleCopy(assessmentCycle);

    const updateWeights = (patch: Partial<NonNullable<AppSettings['competencyWeights']>>) => {
        setSettings((prev) => ({
            ...prev,
            competencyWeights: sanitizeCompetencyWeights({
                ...prev.competencyWeights,
                ...patch,
            }),
        }));
    };

    const applyWeightPreset = (presetId: string) => {
        const preset = COMPETENCY_WEIGHT_PRESETS.find((item) => item.id === presetId);
        if (!preset) return;
        updateWeights({
            ...preset.weights,
            version: `preset-${preset.id}-${new Date().toISOString().slice(0, 10)}`,
        });
        trackQuickAction('apply_competency_weight_preset', { presetId });
    };

    const normalizeSettingsForStorage = (source: AppSettings): AppSettings => {
        const fields = jobFieldInput.split(',').map((s) => s.trim()).filter((s) => s.length > 0);

        return {
            ...source,
            jobFields: fields,
            assessmentCycle: normalizeAssessmentCycle(source.assessmentCycle),
            trainingLanguagePreset: normalizeTrainingLanguagePreset(source.trainingLanguagePreset),
            competencyWeights: sanitizeCompetencyWeights(source.competencyWeights),
            safetyLevelThresholds: {
                advancedMin: Math.min(100, Math.max(0, Math.round(source.safetyLevelThresholds?.advancedMin ?? 80))),
                intermediateMin: Math.min(
                    Math.min(100, Math.max(0, Math.round(source.safetyLevelThresholds?.advancedMin ?? 80))),
                    Math.min(100, Math.max(0, Math.round(source.safetyLevelThresholds?.intermediateMin ?? 60)))
                ),
            },
            batchSplitSize: Math.min(500, Math.max(10, Math.round(source.batchSplitSize ?? 50))),
        };
    };

    const allowReloadLeaveRef = useRef(false);

    const persistSettingsImmediately = (nextSettings: AppSettings): AppSettings => {
        const normalized = normalizeSettingsForStorage(nextSettings);
        localStorage.setItem(PSI_APP_SETTINGS_STORAGE_KEY, JSON.stringify(normalized));
        setSettings(normalized);
        setSavedSettingsSnapshot(normalized);
        notifyAssessmentCycleChanged();
        return normalized;
    };

    const normalizedJobFieldsInput = jobFieldInput
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .join(',');
    const normalizedSavedJobFields = (savedSettingsSnapshot.jobFields || [])
        .map((s) => s.trim())
        .filter(Boolean)
        .join(',');

    const hasUnsavedChanges = useMemo(
        () =>
            JSON.stringify(settings) !== JSON.stringify(savedSettingsSnapshot) ||
            normalizedJobFieldsInput !== normalizedSavedJobFields,
        [settings, savedSettingsSnapshot, normalizedJobFieldsInput, normalizedSavedJobFields],
    );

    useEffect(() => {
        if (!hasUnsavedChanges) return;
        const onBeforeUnload = (event: BeforeUnloadEvent) => {
            if (allowReloadLeaveRef.current) return;
            event.preventDefault();
            event.returnValue = '';
        };
        window.addEventListener('beforeunload', onBeforeUnload);
        return () => window.removeEventListener('beforeunload', onBeforeUnload);
    }, [hasUnsavedChanges]);

    const handleDiscardUnsavedChanges = () => {
        setSettings(savedSettingsSnapshot);
        setJobFieldInput((savedSettingsSnapshot.jobFields || []).join(', '));
        emitPsiToast({ title: '변경 전 설정으로 되돌렸습니다', tone: 'info' });
    };

    useEffect(() => {
        const savedSettings = localStorage.getItem(PSI_APP_SETTINGS_STORAGE_KEY);
        setIsPaidApiModeState(getIsPaidApiMode());

        const savedFreeKey = getStoredBrowserApiKey('free');
        const savedPaidKey = getStoredBrowserApiKey('paid');
        setFreeApiKey(savedFreeKey);
        setPaidApiKey(savedPaidKey);
        if (savedSettings) {
            try {
                const parsed = JSON.parse(savedSettings) as AppSettings;
                setSettings((prev) => {
                    const hydrated: AppSettings = {
                        ...prev,
                        ...parsed,
                        assessmentCycle: normalizeAssessmentCycle(parsed.assessmentCycle),
                        trainingLanguagePreset: normalizeTrainingLanguagePreset(parsed.trainingLanguagePreset),
                        competencyWeights: sanitizeCompetencyWeights({
                            ...prev.competencyWeights,
                            ...(parsed.competencyWeights || {}),
                        }),
                        approvalPolicy: {
                            ...prev.approvalPolicy,
                            ...(parsed.approvalPolicy || {}),
                        },
                        safetyLevelThresholds: {
                            advancedMin: toFiniteOr(parsed.safetyLevelThresholds?.advancedMin, prev.safetyLevelThresholds?.advancedMin ?? 80),
                            intermediateMin: toFiniteOr(parsed.safetyLevelThresholds?.intermediateMin, prev.safetyLevelThresholds?.intermediateMin ?? 60),
                        },
                        batchSplitSize: toFiniteOr(parsed.batchSplitSize, prev.batchSplitSize ?? 50),
                        feedbackChannel: {
                            ...prev.feedbackChannel,
                            ...(parsed.feedbackChannel || {}),
                        },
                    };
                    setSavedSettingsSnapshot(hydrated);
                    return hydrated;
                });
                setJobFieldInput((parsed.jobFields || []).join(', '));
            } catch (e) {
                console.error('Failed to load settings', e);
            }
        } else {
            setJobFieldInput(settings.jobFields.join(', '));
        }
    }, []);

    const handlePaidApiModeToggle = async (checked: boolean) => {
        if (checked) {
            const confirmed = await requestPsiConfirm({
                title: '유료 API 모드 전환 확인',
                message: `${API_MODE_WARNING_MESSAGE}\n\n운영자 책임 하에 전환 기록과 사용량을 확인해 주세요.`,
                confirmLabel: '유료 전환 적용',
                tone: 'warning',
            });
            if (!confirmed) {
                setIsPaidApiModeState(false);
                setIsPaidApiMode(false);
                return;
            }
        }

        setIsPaidApiModeState(checked);
        setIsPaidApiMode(checked);
    };

    const handleFreeApiKeyChange = (value: string) => {
        setFreeApiKey(value);
        setStoredBrowserApiKey('free', value, apiKeyStorageMode);
    };

    const handlePaidApiKeyChange = (value: string) => {
        setPaidApiKey(value);
        setStoredBrowserApiKey('paid', value, apiKeyStorageMode);
    };

    const handleApiKeyStorageModeChange = (useSessionOnly: boolean) => {
        const nextMode: ApiKeyStorageMode = useSessionOnly ? 'session' : 'local';
        setApiKeyStorageMode(nextMode);
        setApiKeyStorageModeState(nextMode);
        emitPsiToast({
            title: nextMode === 'session' ? '세션 전용 보관으로 전환했습니다' : '기기 보관 모드로 전환했습니다',
            detail: nextMode === 'session' ? '브라우저 탭을 닫으면 보조키가 자동 삭제됩니다.' : '이 브라우저에 보조키를 유지합니다.',
            tone: 'info',
        });
    };

    const handleClearBrowserApiKeys = async () => {
        const confirmed = await requestPsiConfirm({
            title: '브라우저 보조키 즉시 삭제',
            message: '이 브라우저(로컬·세션 저장소)에 저장된 무료·유료 보조키를 모두 삭제합니다.\n서버 관리형 OCR 키는 영향을 받지 않습니다.',
            confirmLabel: '보조키 삭제',
            tone: 'warning',
        });
        if (!confirmed) return;
        clearAllStoredBrowserApiKeys();
        setFreeApiKey('');
        setPaidApiKey('');
        emitPsiToast({
            title: '브라우저 보조키를 모두 삭제했습니다',
            tone: 'success',
        });
    };

    useEffect(() => {
        const historyRaw = localStorage.getItem('psi_competency_weight_history');
        if (!historyRaw) return;
        try {
            const parsed = JSON.parse(historyRaw);
            if (Array.isArray(parsed)) {
                setWeightHistory(parsed as Array<{
                    timestamp: string;
                    previousVersion: string | null;
                    nextVersion: string;
                    weights: AppSettings['competencyWeights'];
                }>);
            }
        } catch (e) {
            console.error('Failed to load weight history', e);
        }
    }, []);

    useEffect(() => {
        const syncAiEngineSettings = () => setAiEngineSettingsState(getAiEngineSettings());
        window.addEventListener(AI_ENGINE_SETTINGS_CHANGED_EVENT, syncAiEngineSettings);
        return () => window.removeEventListener(AI_ENGINE_SETTINGS_CHANGED_EVENT, syncAiEngineSettings);
    }, []);

    useEffect(() => {
        const syncTheme = () => {
            const mode = getStoredTheme();
            setThemeMode(mode);
            setResolvedTheme(getResolvedTheme(mode));
        };

        syncTheme();
        window.addEventListener(THEME_CHANGED_EVENT, syncTheme);
        const unwatch = watchSystemThemeChange(syncTheme);

        return () => {
            window.removeEventListener(THEME_CHANGED_EVENT, syncTheme);
            unwatch();
        };
    }, []);

    useEffect(() => {
        if (typeof window === 'undefined' || !window.matchMedia) return;

        const pointerMedia = window.matchMedia('(hover: none) and (pointer: coarse)');
        const motionMedia = window.matchMedia('(prefers-reduced-motion: reduce)');

        const syncDisplayContext = () => {
            setViewportWidth(window.innerWidth);
            setIsTouchPointer(pointerMedia.matches);
            setPrefersReducedMotion(motionMedia.matches);
        };

        syncDisplayContext();
        window.addEventListener('resize', syncDisplayContext);

        const pointerHandler = () => syncDisplayContext();
        const motionHandler = () => syncDisplayContext();

        if (typeof pointerMedia.addEventListener === 'function') {
            pointerMedia.addEventListener('change', pointerHandler);
            motionMedia.addEventListener('change', motionHandler);
        } else {
            pointerMedia.addListener(pointerHandler);
            motionMedia.addListener(motionHandler);
        }

        return () => {
            window.removeEventListener('resize', syncDisplayContext);
            if (typeof pointerMedia.removeEventListener === 'function') {
                pointerMedia.removeEventListener('change', pointerHandler);
                motionMedia.removeEventListener('change', motionHandler);
            } else {
                pointerMedia.removeListener(pointerHandler);
                motionMedia.removeListener(motionHandler);
            }
        };
    }, []);

    useEffect(() => {
        if (typeof window === 'undefined') return;

        const sectionIds = SETTINGS_SECTION_LINKS.map((item) => item.id);
        const mainContent = document.getElementById('psi-main-content');
        let animationFrameId: number | null = null;

        const updateActiveSectionFromScroll = () => {
            animationFrameId = null;
            let nextSection: SettingsSectionId = sectionIds[0];
            const mainContentTop = mainContent?.getBoundingClientRect().top ?? 0;
            const activationLine = mainContentTop + SETTINGS_NAV_SCROLL_OFFSET_PX + 1;

            sectionIds.forEach((sectionId) => {
                const section = document.getElementById(sectionId);
                if (section && section.getBoundingClientRect().top <= activationLine) {
                    nextSection = sectionId;
                }
            });

            setActiveSettingsSection((current) => current === nextSection ? current : nextSection);
        };

        const scheduleScrollSync = () => {
            if (animationFrameId !== null) return;
            animationFrameId = window.requestAnimationFrame(updateActiveSectionFromScroll);
        };

        const syncFromHash = () => {
            const hashSection = window.location.hash.slice(1);
            if (!sectionIds.includes(hashSection as SettingsSectionId)) {
                scheduleScrollSync();
                return;
            }

            setActiveSettingsSection(hashSection as SettingsSectionId);
            setActiveSettingsTab(SETTINGS_SECTION_TAB_MAP[hashSection as SettingsSectionId] || 'site');
            window.requestAnimationFrame(() => {
                document.getElementById(hashSection)?.scrollIntoView({ block: 'start' });
            });
        };

        window.addEventListener('scroll', scheduleScrollSync, { passive: true });
        window.addEventListener('resize', scheduleScrollSync);
        window.addEventListener('hashchange', syncFromHash);
        mainContent?.addEventListener('scroll', scheduleScrollSync, { passive: true });

        if (window.location.hash) {
            syncFromHash();
        } else {
            scheduleScrollSync();
        }

        return () => {
            window.removeEventListener('scroll', scheduleScrollSync);
            window.removeEventListener('resize', scheduleScrollSync);
            window.removeEventListener('hashchange', syncFromHash);
            mainContent?.removeEventListener('scroll', scheduleScrollSync);
            if (animationFrameId !== null) {
                window.cancelAnimationFrame(animationFrameId);
            }
        };
    }, []);

    const loadUIViewMetrics = () => {
        try {
            const raw = localStorage.getItem(UI_VIEW_MODE_METRICS_KEY);
            const parsed = raw ? JSON.parse(raw) : [];
            setUIViewMetrics(Array.isArray(parsed) ? parsed : []);
        } catch {
            setUIViewMetrics([]);
        }
    };

    useEffect(() => {
        loadUIViewMetrics();

        const handleStorage = (event: StorageEvent) => {
            if (event.key === UI_VIEW_MODE_METRICS_KEY) {
                loadUIViewMetrics();
            }
        };

        window.addEventListener('storage', handleStorage);
        return () => window.removeEventListener('storage', handleStorage);
    }, []);

    const handleSave = async () => {
        const prevRaw = localStorage.getItem(PSI_APP_SETTINGS_STORAGE_KEY);
        const prevSettings = prevRaw ? (JSON.parse(prevRaw) as AppSettings) : null;
        const previousVersion = prevSettings?.competencyWeights?.version || '';
        const nextVersion = settings.competencyWeights?.version || 'v1.0.0';

        if (weightSum < 0.95 || weightSum > 1.05) {
            const proceed = await requestPsiConfirm({
                title: '가중치 합계 권장 범위 확인',
                message: `가중치 합계(W1~W5)가 ${weightSum.toFixed(2)} 입니다.\n권장 범위는 1.00±0.05 입니다.\nW6은 반복지적 감점 배율이라 합계에 포함하지 않습니다.\n\n이 상태로 저장하시겠습니까?`,
                confirmLabel: '현재 합계로 저장',
                tone: 'warning',
            });
            if (!proceed) return;
        }

        const nextAssessmentCycle = hasAssessmentCyclePolicyChanged(
            prevSettings?.assessmentCycle,
            settings.assessmentCycle,
        )
            ? activateAssessmentCyclePolicy(
                settings.assessmentCycle,
                prevSettings?.assessmentCycle,
            )
            : normalizeAssessmentCycle(settings.assessmentCycle);
        const newSettings = normalizeSettingsForStorage({
            ...settings,
            assessmentCycle: nextAssessmentCycle,
        });

        if (previousVersion !== nextVersion) {
            const historyRaw = localStorage.getItem('psi_competency_weight_history');
            const history = historyRaw ? (JSON.parse(historyRaw) as Array<Record<string, unknown>>) : [];
            history.unshift({
                timestamp: new Date().toISOString(),
                previousVersion: previousVersion || null,
                nextVersion,
                weights: newSettings.competencyWeights,
            });
            const nextHistory = history.slice(0, 50);
            localStorage.setItem('psi_competency_weight_history', JSON.stringify(nextHistory));
            setWeightHistory(nextHistory as Array<{
                timestamp: string;
                previousVersion: string | null;
                nextVersion: string;
                weights: AppSettings['competencyWeights'];
            }>);
        }

        persistSettingsImmediately(newSettings);

        emitPsiToast({
            title: '설정이 저장되었습니다',
            detail: '변경된 현장·평가 기준을 시스템에 즉시 반영합니다.',
            tone: 'success',
        });
        allowReloadLeaveRef.current = true;
        window.setTimeout(() => window.location.reload(), 650);
    };

    const handleResetData = async () => {
        if (onResetAllData) {
            void onResetAllData();
            return;
        }
        const confirmed = await requestPsiConfirm({
            title: '저장 데이터 전체 초기화',
            message: "⚠️ 경고: 모든 데이터가 삭제됩니다 (근로자 기록, 점검 일지 등).\n분석 서비스 연결 정보는 유지됩니다.\n\n정말 초기화 하시겠습니까?",
            confirmLabel: '전체 초기화',
            tone: 'danger',
        });
        if (confirmed) {
            void import('../utils/storageRegistry')
                .then(({ purgeAllRegisteredAppStorage }) => purgeAllRegisteredAppStorage())
                .finally(() => {
                    emitPsiToast({
                        title: '저장 데이터를 초기화했습니다',
                        detail: '잠시 후 페이지를 새로고침합니다.',
                        tone: 'warning',
                    });
                    allowReloadLeaveRef.current = true;
                    window.setTimeout(() => window.location.reload(), 650);
                });
        }
    };

    const handleClearWeightHistory = async () => {
        const confirmed = await requestPsiConfirm({
            title: '가중치 변경 이력 삭제',
            message: '가중치 버전 변경 이력을 모두 삭제하시겠습니까?',
            confirmLabel: '이력 삭제',
            tone: 'danger',
        });
        if (!confirmed) return;
        localStorage.removeItem('psi_competency_weight_history');
        setWeightHistory([]);
        emitPsiToast({
            title: '가중치 이력이 초기화되었습니다',
            tone: 'success',
        });
    };

    const handleResetMenuComposition = async () => {
        const confirmed = await requestPsiConfirm({
            title: '메뉴 구성 기본값 복원',
            message: '메뉴 구성을 기본값으로 복원하시겠습니까?\n(노출/정렬 사용자 설정이 초기화됩니다)',
            confirmLabel: '기본값 복원',
            tone: 'warning',
        });
        if (!confirmed) return;
        resetUiCompositionConfig();
        emitPsiToast({
            title: '메뉴 구성을 기본값으로 복원했습니다',
            tone: 'success',
        });
    };

    const handleApplyWeightHistory = async (entry: {
        timestamp: string;
        previousVersion: string | null;
        nextVersion: string;
        weights: AppSettings['competencyWeights'];
    }) => {
        if (!entry.weights) return;
        const proceed = await requestPsiConfirm({
            title: `${entry.nextVersion} 버전 가중치 복원`,
            message: `${entry.nextVersion} 버전 가중치를 현재 설정에 복원하시겠습니까?\n(복원 후 반드시 '설정 저장 및 적용'을 눌러야 반영됩니다)`,
            confirmLabel: '버전 복원',
            tone: 'default',
        });
        if (!proceed) return;

        setSettings((prev) => ({
            ...prev,
            competencyWeights: sanitizeCompetencyWeights({
                ...entry.weights,
                version: entry.weights?.version || entry.nextVersion || DEFAULT_COMPETENCY_WEIGHTS.version,
            }),
        }));
        emitPsiToast({
            title: `${entry.nextVersion} 버전 가중치를 불러왔습니다`,
            detail: "'설정 저장 및 적용'을 눌러 최종 반영해 주세요.",
            tone: 'info',
        });
    };

    const toggleTrainingLanguagePreset = (code: string) => {
        setSettings((prev) => {
            const current = normalizeTrainingLanguagePreset(prev.trainingLanguagePreset);
            if (current.includes(code)) {
                const next = current.filter((item) => item !== code);
                if (next.length === 0) return prev;
                return { ...prev, trainingLanguagePreset: next };
            }
            return { ...prev, trainingLanguagePreset: [...current, code] };
        });
    };

    const settingsSummaryCards: InterpretationCardItem[] = useMemo(() => [
        {
            key: 'settings-status',
            eyebrow: '지금 상태',
            title: `${settings.siteName || '현장명 미입력'} 기준 시스템 구성을 조정 중입니다.`,
            description: isDeveloperExperience
                ? `현재 ${isPaidApiMode ? '대량 처리 모드' : '비용절약 보호 모드'}이며 공종 ${jobFieldInput.split(',').filter((s) => s.trim()).length}개, 기본 교육 언어 ${normalizeTrainingLanguagePreset(settings.trainingLanguagePreset).length}개가 설정되어 있습니다.`
                : `${assessmentCycleCopy.cadenceLabel} · ${assessmentCycleCopy.frequencyLabel} 기준이며 공종 ${jobFieldInput.split(',').filter((s) => s.trim()).length}개, 기본 교육 언어 ${normalizeTrainingLanguagePreset(settings.trainingLanguagePreset).length}개가 설정되어 있습니다.`,
            tone: BRAND_TONE.indigoSoft70,
        },
        {
            key: 'settings-evidence',
            eyebrow: '판단 근거',
            title: isDeveloperExperience
                ? '분석 연결, 현장 정보, 평가 비중, 지원단계 기준, 한 번에 처리할 건수, 교육 언어가 운영 기준입니다.'
                : `${assessmentCycleCopy.recordLabel} 작성 주기와 6대 지표 해석, 승인 기준, 교육 언어가 현장 운영 기준입니다.`,
            description: `${assessmentCycleCopy.scheduleDescription} 저장 전 이 기준이 실제 현장 운영 방식과 맞는지 확인해 주세요.`,
            tone: BRAND_TONE.whiteSoft,
        },
        {
            key: 'settings-action',
            eyebrow: '다음 행동',
            title: weightSum >= 0.95 && weightSum <= 1.05 ? '기준 확인 후 저장 및 적용으로 마감하세요.' : '가중치 합계와 핵심 기준을 먼저 다시 확인하세요.',
            description: '설정 저장 시 즉시 시스템 전반에 반영되므로, 현장 정보와 평가 기준이 실제 운영 언어와 맞는지 마지막으로 점검하는 것이 중요합니다.',
            tone: weightSum >= 0.95 && weightSum <= 1.05 ? 'border-emerald-200 bg-emerald-50/80' : 'border-amber-200 bg-amber-50/80',
        },
    ], [
        assessmentCycleCopy.cadenceLabel,
        assessmentCycleCopy.frequencyLabel,
        assessmentCycleCopy.recordLabel,
        assessmentCycleCopy.scheduleDescription,
        isDeveloperExperience,
        isPaidApiMode,
        jobFieldInput,
        settings.siteName,
        settings.trainingLanguagePreset,
        weightSum,
    ]);

    const apiInterpretationCards: InterpretationCardItem[] = useMemo(() => [
        {
            key: 'api-status',
            eyebrow: '지금 상태',
            title: activeApiKeyStatus.hasKey
                ? `브라우저 보조기능용 ${activeApiKeyStatus.modeLabel} 연결키가 준비되어 있습니다.`
                : `브라우저 보조기능용 ${activeApiKeyStatus.modeLabel} 연결키가 비어 있습니다.`,
            description: `${freeApiKey ? '보조 무료키 입력됨' : '보조 무료키 미입력'} · ${paidApiKey ? '보조 유료키 입력됨' : '보조 유료키 미입력'} · 서버 OCR은 이 키가 아니라 서버 관리형 키와 건당 비용가드를 사용합니다.`,
            tone: isPaidApiMode ? 'border-rose-200 bg-rose-50/80' : 'border-slate-200 bg-slate-50',
        },
        {
            key: 'api-evidence',
            eyebrow: '판단 근거',
            title: 'OCR은 서버 관리형 키, 기타 브라우저 보조기능은 로컬 연결키를 사용합니다.',
            description: '서버 OCR은 항상 유료 API에서 실행되며, 호출 전 토큰 계산과 문서당 USD 0.05 비용 상한을 적용합니다.',
            tone: BRAND_TONE.whiteSoft,
        },
        {
            key: 'api-action',
            eyebrow: '다음 행동',
            title: 'OCR 비용 프로필은 OCR 엔진 선택과 서버 비용가드로 제어하세요.',
            description: activeApiKeyStatus.hasKey
                ? '브라우저 보조기능 키도 준비되어 있습니다. OCR 원본은 브라우저 키로 직접 전송하지 않습니다.'
                : '브라우저 보조기능 키가 없어도 서버 OCR은 별도 서버 키가 준비된 배포 환경에서 실행됩니다.',
            tone: activeApiKeyStatus.hasKey ? 'border-emerald-200 bg-emerald-50/80' : 'border-amber-200 bg-amber-50/80',
        },
    ], [activeApiKeyStatus, freeApiKey, isPaidApiMode, paidApiKey]);

    const policyInterpretationCards: InterpretationCardItem[] = useMemo(() => [
        {
            key: 'policy-status',
            eyebrow: '지금 상태',
            title: `현재 승인 정책은 ${settings.approvalPolicy?.strictRoleGate ? '엄격 기준' : '유연 기준'}입니다.`,
            description: `지원단계 기준은 안정 ${normalizedAdvancedThreshold} 이상, 확인 ${normalizedIntermediateThreshold} 이상으로 설정되어 있습니다.`,
            tone: settings.approvalPolicy?.strictRoleGate ? 'border-amber-200 bg-amber-50/80' : 'border-slate-200 bg-slate-50',
        },
        {
            key: 'policy-evidence',
            eyebrow: '판단 근거',
            title: '평가항목 비중과 지원단계 기준이 해석 기준을 만듭니다.',
            description: `현재 평가항목 비중 합계는 ${weightSum.toFixed(2)}이며, 한 번에 처리할 건수는 ${settings.batchSplitSize ?? 50}건입니다. 이 값들이 신호 해석과 대량 처리 속도에 직접 영향을 줍니다.`,
            tone: BRAND_TONE.whiteSoft,
        },
        {
            key: 'policy-action',
            eyebrow: '다음 행동',
            title: '현장 운영 언어와 평가 기준이 맞는지 마지막으로 확인하세요.',
            description: '엄격 차단, 지원단계 기준, 문서 분석 처리 건수는 실제 현장 보호 흐름을 바꾸므로 저장 전 관리자와 현장 상황에 맞는지 확인하세요.',
            tone: BRAND_TONE.indigoSoft70,
        },
    ], [normalizedAdvancedThreshold, normalizedIntermediateThreshold, settings.approvalPolicy?.strictRoleGate, settings.batchSplitSize, weightSum]);

    const themeInterpretationCards: InterpretationCardItem[] = useMemo(() => [
        {
            key: 'theme-status',
            eyebrow: '지금 상태',
            title: `화면 색상은 ${themeMode === 'system' ? '기기 설정 자동' : themeMode === 'dark' ? '어두운 화면' : '밝은 화면'}이며 현재 ${resolvedTheme === 'dark' ? '어두운 화면' : '밝은 화면'}으로 표시 중입니다.`,
            description: '평가 시점과 실사용 시점이 다를 수 있어 모드(선택값)와 실제 적용값을 분리해 보여줍니다.',
            tone: resolvedTheme === 'dark' ? BRAND_TONE.darkIndigoText : BRAND_TONE.indigoSoft70,
        },
        {
            key: 'theme-evidence',
            eyebrow: '판단 근거',
            title: '가독성·작업성 기준은 배경 대비, 입력 필드 식별성, 모바일 터치 타겟 안정성입니다.',
            description: '다크모드에서도 카드 경계, 본문 텍스트, 입력 placeholder가 분리되어야 현장 입력 실수가 줄어듭니다.',
            tone: BRAND_TONE.whiteSoft,
        },
        {
            key: 'theme-action',
            eyebrow: '다음 행동',
            title: resolvedTheme === 'dark'
                ? '야간/실내 작업 시 다크를 유지하고 보고서 검토 전에는 라이트 대비를 한 번 교차 확인하세요.'
                : '주간/문서 공유 중심이면 라이트를 유지하고 야간 현장 점검 시 다크로 즉시 전환하세요.',
            description: '테마는 미관보다 오입력 방지와 피로 저감이 목적이므로, 운영 시간대 기준으로 선택하는 것이 안전합니다.',
            tone: resolvedTheme === 'dark' ? BRAND_TONE.darkEmeraldText : BRAND_TONE.emeraldSoft80,
        },
    ], [resolvedTheme, themeMode]);

    const displayAuditMetrics = useMemo(() => {
        const viewportLabel = viewportWidth < 640 ? '모바일' : viewportWidth < 1024 ? '태블릿' : '데스크톱';

        return [
            {
                key: 'display-viewport',
                label: '화면 크기',
                value: viewportLabel,
                helper: `${viewportWidth}px`,
                tone: viewportWidth < 640 ? BRAND_TONE.indigoSoft70 : BRAND_TONE.whiteSoft,
            },
            {
                key: 'display-touch',
                label: '조작 방식',
                value: isTouchPointer ? '터치 중심' : '마우스 중심',
                helper: isTouchPointer ? '버튼 44px 이상 권장' : '밀집 정보 보기 최적',
                tone: isTouchPointer ? BRAND_TONE.emeraldSoft80 : BRAND_TONE.whiteSoft,
            },
            {
                key: 'display-motion',
                label: '화면 움직임',
                value: prefersReducedMotion ? '감소 모드' : '기본 모드',
                helper: prefersReducedMotion ? '과한 애니메이션 억제 권장' : '시각 피드백 활성',
                tone: prefersReducedMotion ? 'border-amber-200 bg-amber-50/80' : BRAND_TONE.whiteSoft,
            },
            {
                key: 'display-theme-live',
                label: '현재 화면 색상',
                value: resolvedTheme === 'dark' ? '다크' : '라이트',
                helper: themeMode === 'system' ? '시스템 정책 연동' : '사용자 고정',
                tone: resolvedTheme === 'dark' ? BRAND_TONE.darkIndigoText : BRAND_TONE.indigoSoft70,
            },
        ];
    }, [isTouchPointer, prefersReducedMotion, resolvedTheme, themeMode, viewportWidth]);

    const uiViewMetricSummary = useMemo(() => {
        const modeChanges = uiViewMetrics.filter((item) => item.event === 'view_mode_change').length;
        const ctaClicks = uiViewMetrics.filter((item) => item.event === 'cta_click').length;
        const controlChanges = uiViewMetrics.filter((item) => item.event === 'control_change').length;
        const presetSaves = uiViewMetrics.filter((item) => (
            item.event === 'cta_click'
            && String(item.payload?.actionKey || '') === 'comparison_preset_save'
        )).length;
        const presetExports = uiViewMetrics.filter((item) => (
            item.event === 'cta_click'
            && String(item.payload?.actionKey || '') === 'comparison_preset_export_csv'
        )).length;
        const presetApplies = uiViewMetrics.filter((item) => (
            item.event === 'control_change'
            && String(item.payload?.control || '') === 'comparison_preset_apply'
        )).length;
        const presetRenames = uiViewMetrics.filter((item) => (
            item.event === 'control_change'
            && String(item.payload?.control || '') === 'comparison_preset_rename'
        )).length;
        const presetScopeChanges = uiViewMetrics.filter((item) => (
            item.event === 'control_change'
            && String(item.payload?.control || '') === 'comparison_preset_scope'
        )).length;
        const presetPinToggles = uiViewMetrics.filter((item) => (
            item.event === 'control_change'
            && String(item.payload?.control || '') === 'comparison_preset_pin'
            && !Boolean(item.payload?.blockedByLimit)
        )).length;
        const presetPinLimitBlocked = uiViewMetrics.filter((item) => (
            item.event === 'control_change'
            && String(item.payload?.control || '') === 'comparison_preset_pin'
            && Boolean(item.payload?.blockedByLimit)
        )).length;
        const presetApplySessions = new Set(uiViewMetrics.filter((item) => (
            item.page === 'dashboard'
            && item.event === 'control_change'
            && String(item.payload?.control || '') === 'comparison_preset_apply'
        )).map((item) => item.sessionId)).size;
        const dwellEvents = uiViewMetrics.filter((item) => item.event === 'view_exit');
        const dwellValues = dwellEvents
            .map((item) => Number(item.payload?.dwellMs || 0))
            .filter((value) => Number.isFinite(value) && value > 0);
        const avgDwellSec = dwellValues.length > 0
            ? Math.round((dwellValues.reduce((acc, value) => acc + value, 0) / dwellValues.length) / 100) / 10
            : 0;
        const dashboardSessions = new Set(uiViewMetrics.filter((item) => item.page === 'dashboard').map((item) => item.sessionId)).size;
        const performanceSessions = new Set(uiViewMetrics.filter((item) => item.page === 'performance-analysis').map((item) => item.sessionId)).size;
        const presetApplyRate = dashboardSessions > 0
            ? Math.round((presetApplySessions / dashboardSessions) * 100)
            : 0;

        return {
            total: uiViewMetrics.length,
            modeChanges,
            ctaClicks,
            controlChanges,
            presetSaves,
            presetExports,
            presetApplies,
            presetApplySessions,
            presetApplyRate,
            presetRenames,
            presetScopeChanges,
            presetPinToggles,
            presetPinLimitBlocked,
            avgDwellSec,
            dashboardSessions,
            performanceSessions,
        };
    }, [uiViewMetrics]);

    const uiViewMetricCards = useMemo(() => [
        {
            key: 'ui-metric-total',
            label: '사용 기록',
            value: uiViewMetricSummary.total,
            helper: '최근 이 기기에 쌓인 사용 기록',
            tone: BRAND_TONE.whiteSoft,
        },
        {
            key: 'ui-metric-mode',
            label: '모드 변경',
            value: uiViewMetricSummary.modeChanges,
            helper: '화면 보기 방식 변경',
            tone: uiViewMetricSummary.modeChanges > 0 ? BRAND_TONE.indigoSoft70 : BRAND_TONE.whiteSoft,
        },
        {
            key: 'ui-metric-cta',
            label: '핵심 클릭',
            value: uiViewMetricSummary.ctaClicks,
            helper: '주요 버튼 선택',
            tone: uiViewMetricSummary.ctaClicks > 0 ? BRAND_TONE.emeraldSoft80 : BRAND_TONE.whiteSoft,
        },
        {
            key: 'ui-metric-preset',
            label: '저장 조건 적용',
            value: uiViewMetricSummary.presetApplies,
            helper: `저장 ${uiViewMetricSummary.presetSaves}건 · 내보내기 ${uiViewMetricSummary.presetExports}건 · 이름수정 ${uiViewMetricSummary.presetRenames}건 · 고정전환 ${uiViewMetricSummary.presetPinToggles}건 · 제한차단 ${uiViewMetricSummary.presetPinLimitBlocked}건 · 범위전환 ${uiViewMetricSummary.presetScopeChanges}건 · 대시보드 사용 중 적용률 ${uiViewMetricSummary.presetApplyRate}%`,
            tone: uiViewMetricSummary.presetApplies > 0 ? BRAND_TONE.indigoSoft70 : BRAND_TONE.whiteSoft,
        },
        {
            key: 'ui-metric-dwell',
            label: '평균 체류',
            value: `${uiViewMetricSummary.avgDwellSec.toFixed(1)}초`,
            helper: 'view_exit dwell 평균',
            tone: BRAND_TONE.slate,
        },
    ], [uiViewMetricSummary]);

    const presetSourceTargetStatus = useMemo(() => {
        if (uiViewMetricSummary.presetApplies === 0) {
            return {
                label: '데이터 수집 중',
            description: '저장 조건 적용 기록이 누적되면 빠른 실행 사용률 목표(60%) 달성 여부를 평가합니다.',
                toneClassName: 'text-slate-600',
            };
        }

        if (uiViewMetricSummary.presetPinnedSourceRate >= PRESET_PINNED_SOURCE_TARGET_RATE) {
            return {
                label: '목표 달성',
                description: `빠른실행 비중 ${uiViewMetricSummary.presetPinnedSourceRate}%로 목표 ${PRESET_PINNED_SOURCE_TARGET_RATE}% 이상입니다.`,
                toneClassName: 'text-emerald-700',
            };
        }

        return {
            label: '개선 필요',
            description: `빠른 실행 비중이 ${uiViewMetricSummary.presetPinnedSourceRate}%로 목표 ${PRESET_PINNED_SOURCE_TARGET_RATE}% 미만입니다. 고정한 저장 조건의 위치와 이름을 점검하세요.`,
            toneClassName: 'text-amber-700',
        };
    }, [uiViewMetricSummary.presetApplies, uiViewMetricSummary.presetPinnedSourceRate]);

    const quickActionSummary = useMemo(() => {
        const quickActionEvents = uiViewMetrics.filter((item) => (
            item.event === 'cta_click'
            && String(item.payload?.panel || '') === 'pc_quick_actions'
        ));
        const tunedEvents = quickActionEvents.filter((item) => String(item.payload?.uiVariant || '') === 'v2-lowfreq-tuning-1');
        const guideV2Events = quickActionEvents.filter((item) => (
            String(item.payload?.actionKey || '') === 'open_beginner_guide'
            && String(item.payload?.uiVariant || '') === 'v2-lowfreq-tuning-1'
        ));
        const guideV3Events = quickActionEvents.filter((item) => (
            String(item.payload?.actionKey || '') === 'open_beginner_guide'
            && String(item.payload?.uiVariant || '') === 'v3-targeted-tuning-1'
        ));
        const guideV3CopyAEvents = guideV3Events.filter((item) => String(item.payload?.copyVariant || '') === 'A');
        const guideV3CopyBEvents = guideV3Events.filter((item) => String(item.payload?.copyVariant || '') === 'B');

        const toLocalDayKey = (value: string) => {
            const date = new Date(value);
            if (Number.isNaN(date.getTime())) return '';
            const year = date.getFullYear();
            const month = String(date.getMonth() + 1).padStart(2, '0');
            const day = String(date.getDate()).padStart(2, '0');
            return `${year}-${month}-${day}`;
        };

        const now = new Date();
        const todayKey = toLocalDayKey(now.toISOString());
        const yesterdayDate = new Date(now);
        yesterdayDate.setDate(yesterdayDate.getDate() - 1);
        const yesterdayKey = toLocalDayKey(yesterdayDate.toISOString());
        const tunedTodayClicks = tunedEvents.filter((item) => toLocalDayKey(item.timestamp) === todayKey).length;
        const tunedYesterdayClicks = tunedEvents.filter((item) => toLocalDayKey(item.timestamp) === yesterdayKey).length;
        const tunedDelta = tunedTodayClicks - tunedYesterdayClicks;
        const tunedDeltaRate = tunedYesterdayClicks > 0
            ? Math.round((tunedDelta / tunedYesterdayClicks) * 100)
            : tunedTodayClicks > 0
                ? 100
                : 0;
        const guideV2TodayClicks = guideV2Events.filter((item) => toLocalDayKey(item.timestamp) === todayKey).length;
        const guideV3TodayClicks = guideV3Events.filter((item) => toLocalDayKey(item.timestamp) === todayKey).length;
        const observeFrom = Date.now() - GUIDE_COPY_OBSERVE_MS;
        const guideV3RecentA = guideV3CopyAEvents.filter((item) => {
            const timestamp = new Date(item.timestamp).getTime();
            return !Number.isNaN(timestamp) && timestamp >= observeFrom;
        }).length;
        const guideV3RecentB = guideV3CopyBEvents.filter((item) => {
            const timestamp = new Date(item.timestamp).getTime();
            return !Number.isNaN(timestamp) && timestamp >= observeFrom;
        }).length;
        const guideV3RecentTotal = guideV3RecentA + guideV3RecentB;
        const guideV3Gap = Math.abs(guideV3RecentA - guideV3RecentB);
        const guideV3WinnerCandidate: GuideCopyVariant | null = guideV3RecentA === guideV3RecentB
            ? null
            : guideV3RecentA > guideV3RecentB
                ? 'A'
                : 'B';
        const shouldAutoLockWinner = !guideCopyWinnerLock
            && guideV3RecentTotal >= GUIDE_COPY_MIN_EVENTS
            && guideV3Gap >= GUIDE_COPY_MIN_GAP
            && guideV3WinnerCandidate !== null;

        const grouped = quickActionEvents.reduce((acc, item) => {
            const page = String(item.page || 'unknown').trim() || 'unknown';
            const actionKey = String(item.payload?.actionKey || 'unknown').trim() || 'unknown';
            const key = `${page}::${actionKey}`;
            const current = acc.get(key);
            if (!current) {
                acc.set(key, {
                    key,
                    page,
                    actionKey,
                    count: 1,
                    latestTimestamp: item.timestamp,
                });
                return acc;
            }

            const latestCurrent = new Date(current.latestTimestamp).getTime();
            const latestIncoming = new Date(item.timestamp).getTime();
            current.count += 1;
            if (!Number.isNaN(latestIncoming) && (Number.isNaN(latestCurrent) || latestIncoming > latestCurrent)) {
                current.latestTimestamp = item.timestamp;
            }
            return acc;
        }, new Map<string, {
            key: string;
            page: string;
            actionKey: string;
            count: number;
            latestTimestamp: string;
        }>());

        const topActions = Array.from(grouped.values() as Iterable<{
            key: string;
            page: string;
            actionKey: string;
            count: number;
            latestTimestamp: string;
        }>)
            .sort((a, b) => b.count - a.count || b.latestTimestamp.localeCompare(a.latestTimestamp))
            .slice(0, 5);

        return {
            totalClicks: quickActionEvents.length,
            uniqueActions: grouped.size,
            tunedClicks: tunedEvents.length,
            tunedTodayClicks,
            tunedYesterdayClicks,
            tunedDelta,
            tunedDeltaRate,
            guideV2Clicks: guideV2Events.length,
            guideV3Clicks: guideV3Events.length,
            guideV2TodayClicks,
            guideV3TodayClicks,
            guideV3CopyAClicks: guideV3CopyAEvents.length,
            guideV3CopyBClicks: guideV3CopyBEvents.length,
            guideV3RecentA,
            guideV3RecentB,
            guideV3RecentTotal,
            guideV3WinnerCandidate,
            shouldAutoLockWinner,
            topActions,
        };
    }, [guideCopyWinnerLock, uiViewMetrics]);

    useEffect(() => {
        if (!quickActionSummary.shouldAutoLockWinner || !quickActionSummary.guideV3WinnerCandidate) return;
        const nextLock: GuideCopyWinnerLock = {
            winner: quickActionSummary.guideV3WinnerCandidate,
            lockedAt: new Date().toISOString(),
            sampleA: quickActionSummary.guideV3RecentA,
            sampleB: quickActionSummary.guideV3RecentB,
            windowHours: 24,
        };
        setGuideCopyWinnerLock(nextLock);
        try {
            window.localStorage.setItem(GUIDE_COPY_WINNER_LOCK_KEY, JSON.stringify(nextLock));
        } catch {
            return;
        }
    }, [quickActionSummary]);

    const recentUIViewMetrics = useMemo(() => uiViewMetrics.slice(0, 3), [uiViewMetrics]);

    const handleClearUIViewMetrics = async () => {
        const confirmed = await requestPsiConfirm({
            title: '화면 지표 기록 초기화',
            message: 'UI KPI 로그를 모두 초기화하시겠습니까?',
            confirmLabel: '기록 초기화',
            tone: 'danger',
        });
        if (!confirmed) return;
        localStorage.removeItem(UI_VIEW_MODE_METRICS_KEY);
        setUIViewMetrics([]);
        emitPsiToast({
            title: 'UI KPI 로그가 초기화되었습니다',
            tone: 'success',
        });
    };

    const handleThemeModeChange = (mode: ThemeMode) => {
        const next = setTheme(mode);
        setThemeMode(next);
        setResolvedTheme(getResolvedTheme(next));
    };

    const harnessSettingsMetrics = useMemo(() => ([
        {
            key: 'settings-harness-connected',
            label: '저장 연결',
            value: `${harnessSummary.connected}명`,
            helper: `처리 이력 연결 ${harnessSummary.runLinked}명 / 전체 ${harnessSummary.total}명`,
            tone: BRAND_TONE.emeraldSoft80,
            labelClassName: 'text-[10px] font-black uppercase tracking-[0.18em] text-emerald-700',
            helperClassName: 'mt-1 text-xs font-bold text-emerald-700',
        },
        {
            key: 'settings-harness-backlog',
            label: '검토 대기 항목',
            value: `${harnessSummary.approvalBacklog}명`,
            helper: `재검토 필요 ${harnessSummary.reviewNeeded}명`,
            tone: harnessSummary.approvalBacklog > 0 ? 'border-amber-200 bg-amber-50/80' : 'border-slate-200 bg-slate-50',
            labelClassName: `text-[10px] font-black uppercase tracking-[0.18em] ${harnessSummary.approvalBacklog > 0 ? 'text-amber-700' : 'text-slate-500'}`,
            helperClassName: `mt-1 text-xs font-bold ${harnessSummary.approvalBacklog > 0 ? 'text-amber-700' : 'text-slate-600'}`,
        },
        {
            key: 'settings-harness-attention',
            label: '즉시 보호',
            value: `${harnessSummary.immediateAttention}명`,
            helper: '설정 저장 전 현재 보호 공백 우선 확인',
            tone: harnessSummary.immediateAttention > 0 ? 'border-rose-200 bg-rose-50/80' : 'border-indigo-200 bg-indigo-50/70',
            labelClassName: `text-[10px] font-black uppercase tracking-[0.18em] ${harnessSummary.immediateAttention > 0 ? 'text-rose-700' : 'text-indigo-700'}`,
            helperClassName: `mt-1 text-xs font-bold ${harnessSummary.immediateAttention > 0 ? 'text-rose-700' : 'text-indigo-700'}`,
        },
        {
            key: 'settings-harness-fallback',
            label: '저장 보완·대기',
            value: `${harnessSummary.fallback + harnessSummary.pending}명`,
            helper: `저장 보완 ${harnessSummary.fallback}명 · 대기 ${harnessSummary.pending}명`,
            tone: harnessSummary.fallback > 0 ? 'border-amber-200 bg-amber-50/80' : 'border-slate-200 bg-slate-50',
            labelClassName: `text-[10px] font-black uppercase tracking-[0.18em] ${harnessSummary.fallback > 0 ? 'text-amber-700' : 'text-slate-500'}`,
            helperClassName: `mt-1 text-xs font-bold ${harnessSummary.fallback > 0 ? 'text-amber-700' : 'text-slate-600'}`,
        },
    ]), [harnessSummary]);

    const harnessProbeSummary = useMemo(() => {
        return (Object.values(harnessProbeResults) as HarnessProbeResult[]).reduce((acc, item) => {
            if (item.status === 'success' && item.diagnostics) {
                if (item.diagnostics.found && item.diagnostics.resolvedBy === 'workflow_run_id') acc.direct += 1;
                if (item.diagnostics.found && item.diagnostics.resolvedBy === 'source_record_id') acc.sourceFallback += 1;
                if (!item.diagnostics.found) acc.missing += 1;
            }
            if (item.warning) acc.warning += 1;
            if ((item.overrideCount || 0) > 0) acc.overrideRuns += 1;
            acc.criticalRules += Number(item.criticalRuleCount || 0);
            if (item.status === 'error') acc.error += 1;
            return acc;
        }, { direct: 0, sourceFallback: 0, missing: 0, warning: 0, overrideRuns: 0, criticalRules: 0, error: 0 });
    }, [harnessProbeResults]);

    const handleRunHarnessHealthCheck = async () => {
        setHarnessHealthState({ status: 'loading' });
        try {
            const data = await fetchHarnessPersistenceHealth();
            setHarnessHealthState({ status: 'success', data });
        } catch (error) {
            setHarnessHealthState({
                status: 'error',
                message: extractMessage(error),
            });
        }
    };

    const handleRunHarnessProbe = async () => {
        if (harnessCandidates.length === 0) return;
        setIsHarnessProbeLoading(true);
        setHarnessProbeResults((prev) => {
            const next = { ...prev };
            harnessCandidates.forEach((record) => {
                const runId = String(record.workflowRunId || '').trim();
                if (!runId) return;
                next[runId] = { status: 'loading' };
            });
            return next;
        });

        const entries = await Promise.all(harnessCandidates.map(async (record) => {
            const runId = String(record.workflowRunId || '').trim();
            if (!runId) return null;
            try {
                const response = await fetchHarnessWorkflowStatus(runId);
                return [runId, {
                    status: 'success',
                    diagnostics: response.diagnostics,
                    warning: response.persistence?.warning || null,
                    workflowState: response.workflowState,
                    riskDecision: response.riskDecision,
                    approvalState: response.approvalState,
                    overrideCount: response.ruleImpactSummary?.totalCount || response.overrides?.length || 0,
                    criticalRuleCount: response.ruleImpactSummary?.criticalCount || 0,
                    ruleImpactNarrative: response.ruleImpactSummary?.narrative || null,
                    ruleImpactRuleCodes: response.ruleImpactSummary?.items.map((item) => item.ruleCode) || [],
                    checkedAt: new Date().toISOString(),
                } satisfies HarnessProbeResult] as const;
            } catch (error) {
                return [runId, {
                    status: 'error',
                    message: extractMessage(error),
                    checkedAt: new Date().toISOString(),
                } satisfies HarnessProbeResult] as const;
            }
        }));

        setHarnessProbeResults((prev) => {
            const next = { ...prev };
            entries.forEach((entry) => {
                if (!entry) return;
                next[entry[0]] = entry[1];
            });
            return next;
        });
        setIsHarnessProbeLoading(false);
    };

    const handleExportHarnessProbeJson = () => {
        const payload = {
            exportedAt: new Date().toISOString(),
            candidateCount: harnessCandidates.length,
            summary: harnessProbeSummary,
            runs: harnessCandidates.map((record) => {
                const runId = String(record.workflowRunId || '').trim();
                const result = harnessProbeResults[runId];
                return {
                    runId,
                    recordId: record.id,
                    name: record.name,
                    jobField: record.jobField || '미분류',
                    teamLeader: record.teamLeader || '미지정',
                    date: record.date,
                    probe: result || null,
                };
            }),
        };

        downloadTextFile(
            `PSI_Harness_Probe_${new Date().toISOString().slice(0, 10)}.json`,
            JSON.stringify(payload, null, 2),
            'application/json;charset=utf-8;'
        );
    };

    const handleExportHarnessProbeCsv = () => {
        const escapeCsv = escapeSpreadsheetCsvCell;

        const rows: string[][] = [
            ['runId', 'recordId', 'name', 'jobField', 'teamLeader', 'date', 'status', 'workflowState', 'riskDecision', 'approvalState', 'resolvedBy', 'found', 'eventCount', 'approvalCount', 'timelineCount', 'warning', 'overrideCount', 'criticalRuleCount', 'ruleImpactRuleCodes', 'ruleImpactNarrative', 'checkedAt'],
        ];

        harnessCandidates.forEach((record) => {
            const runId = String(record.workflowRunId || '').trim();
            const result = harnessProbeResults[runId];
            rows.push([
                runId,
                record.id,
                record.name,
                record.jobField || '미분류',
                record.teamLeader || '미지정',
                record.date,
                result?.status || 'idle',
                result?.workflowState || record.workflowState || inferHarnessWorkflowState(record),
                result?.riskDecision || record.riskDecision || inferHarnessRiskDecision(record),
                result?.approvalState || record.approvalState || inferHarnessApprovalState(record, inferHarnessWorkflowState(record)),
                result?.diagnostics?.resolvedBy || '',
                result?.diagnostics?.found ? 'YES' : 'NO',
                String(result?.diagnostics?.eventCount ?? 0),
                String(result?.diagnostics?.approvalCount ?? 0),
                String(result?.diagnostics?.timelineCount ?? 0),
                result?.warning || '',
                String(result?.overrideCount ?? 0),
                String(result?.criticalRuleCount ?? 0),
                result?.ruleImpactRuleCodes?.join(' | ') || '',
                result?.ruleImpactNarrative || '',
                result?.checkedAt || '',
            ]);
        });

        const bom = '\uFEFF';
        const csv = rows.map((row) => row.map(escapeCsv).join(',')).join('\n');
        downloadTextFile(
            `PSI_Harness_Probe_${new Date().toISOString().slice(0, 10)}.csv`,
            bom + csv,
            'text/csv;charset=utf-8;'
        );
    };

    const updateDirectControlState = (state: DirectControlState) => {
        setDirectControlState({
            ...state,
            checkedAt: new Date().toISOString(),
        });
    };

    const handleDirectStatusCheck = () => {
        trackQuickAction('direct_status_check');
        loadUIViewMetrics();
        updateDirectControlState({
            status: activeApiKeyStatus.hasKey ? 'success' : 'warning',
            title: activeApiKeyStatus.hasKey ? '현재 운영 상태를 확인했습니다.' : '분석 연결키 확인이 필요합니다.',
            detail: [
                `처리 프로필 ${isPaidApiMode ? '대량 처리' : '비용절약 보호'}`,
                'OCR 실행 서버 관리형 유료 API + 문서당 비용가드',
                `브라우저 보조키 ${activeApiKeyStatus.hasKey ? '준비됨' : '미설정'}(${activeApiKeyStatus.sourceLabel})`,
                `OCR 엔진 ${getOcrEngineLabel(aiEngineSettings.ocrEngine)}`,
                `승인 기준 ${settings.approvalPolicy?.strictRoleGate ? '엄격' : '유연'}`,
                `배치 ${settings.batchSplitSize ?? 50}건`,
                `저장 상태 ${harnessHealthState.status === 'success' ? '정상 확인' : harnessHealthState.status === 'error' ? '오류' : '미점검'}`,
            ].join(' · '),
        });
    };

    const handleDirectPolicyCheck = () => {
        trackQuickAction('direct_policy_check');
        const issues: string[] = [];
        if (!activeApiKeyStatus.hasKey) issues.push('브라우저 보조기능용 연결키가 비어 있습니다. 서버 OCR 연결 상태는 실제 분석 요청으로 별도 확인합니다.');
        if (weightSum < 0.95 || weightSum > 1.05) issues.push(`개인 안전역량 가중치 합계가 ${weightSum.toFixed(2)}입니다.`);
        if (normalizedIntermediateThreshold >= normalizedAdvancedThreshold) issues.push('확인 단계 기준이 안정 단계 기준과 같거나 높습니다.');
        if ((settings.batchSplitSize ?? 50) > 150 && !isPaidApiMode) issues.push('비용절약 보호 모드에서 배치 처리 건수가 큽니다.');
        if (normalizeTrainingLanguagePreset(settings.trainingLanguagePreset).length < CURRENT_SITE_LANGUAGE_SET.length) issues.push('현장 기본 언어 세트보다 선택 언어가 적습니다.');
        if (harnessSummary.immediateAttention > 0) issues.push(`즉시 보호 대상 ${harnessSummary.immediateAttention}명이 남아 있습니다.`);
        if (harnessSummary.fallback + harnessSummary.pending > 0) issues.push(`저장 보완·대기 ${harnessSummary.fallback + harnessSummary.pending}명이 있습니다.`);

        updateDirectControlState({
            status: issues.length > 0 ? 'warning' : 'success',
            title: issues.length > 0 ? '운영 기준 체크 결과 보강이 필요합니다.' : '운영 기준 체크를 통과했습니다.',
            detail: issues.length > 0
                ? issues.slice(0, 5).join(' / ')
                : '서버 OCR 비용가드, 보조키, 가중치, 등급 기준, 배치 단위, 언어 세트가 현재 운영 기준 안에 있습니다.',
        });
    };

    const handleDirectStorageCheck = () => {
        trackQuickAction('direct_storage_check');
        updateDirectControlState({
            status: 'loading',
            title: '중앙 저장소 상태 점검을 실행했습니다.',
            detail: '아래 중앙 서버 연동 카드에서 연결값, 테이블 준비, 처리 기록 수를 함께 확인하세요.',
        });
        void handleRunHarnessHealthCheck();
    };

    const handleDirectOcrEngineChange = (ocrEngine: OcrEngineMode) => {
        const next = {
            ...aiEngineSettings,
            ocrEngine,
        };
        setAiEngineSettings(next);
        setAiEngineSettingsState(next);
        trackQuickAction('direct_ocr_engine_change', { ocrEngine });
        updateDirectControlState({
            status: 'success',
            title: `${getOcrEngineLabel(ocrEngine)}으로 변경했습니다.`,
            detail: '이후 OCR 분석 실행 시 변경된 엔진 기준을 사용합니다.',
        });
    };

    const handleDirectStrictApprovalChange = (strictRoleGate: boolean) => {
        const next = persistSettingsImmediately({
            ...settings,
            approvalPolicy: {
                ...(settings.approvalPolicy || { strictRoleGate: false }),
                strictRoleGate,
            },
        });
        trackQuickAction('direct_approval_policy_change', { strictRoleGate });
        updateDirectControlState({
            status: 'success',
            title: strictRoleGate ? '엄격 승인 기준으로 변경했습니다.' : '유연 승인 기준으로 변경했습니다.',
            detail: `현재 승인 정책은 ${next.approvalPolicy?.strictRoleGate ? '안전관리자 엄격 기준' : '현장 운영 유연 기준'}입니다.`,
        });
    };

    const handleDirectBatchPreset = (batchSplitSize: number) => {
        const next = persistSettingsImmediately({
            ...settings,
            batchSplitSize,
        });
        trackQuickAction('direct_batch_preset', { batchSplitSize });
        updateDirectControlState({
            status: batchSplitSize > 150 ? 'warning' : 'success',
            title: `일괄 분석 처리 단위를 ${next.batchSplitSize ?? batchSplitSize}건으로 변경했습니다.`,
            detail: batchSplitSize > 150
                ? '대량 처리 속도는 빨라지지만 API 한도와 실패 격리 상태를 더 자주 확인해야 합니다.'
                : '변경값은 저장됐고 다음 OCR 일괄 처리부터 적용됩니다.',
        });
    };

    const handleDirectStableMode = () => {
        const nextEngine = { ...aiEngineSettings, ocrEngine: 'auto' as OcrEngineMode };
        setIsPaidApiModeState(false);
        setIsPaidApiMode(false);
        setAiEngineSettings(nextEngine);
        setAiEngineSettingsState(nextEngine);
        const next = persistSettingsImmediately({
            ...settings,
            batchSplitSize: 50,
            safetyLevelThresholds: {
                advancedMin: 80,
                intermediateMin: 60,
            },
            approvalPolicy: {
                ...(settings.approvalPolicy || { strictRoleGate: false }),
                strictRoleGate: true,
            },
        });
        trackQuickAction('direct_apply_stable_mode');
        updateDirectControlState({
            status: 'success',
            title: '비용절약 안정 운영 세트로 변경했습니다.',
            detail: `OCR 자동 추천 · 서버 건당 비용가드 · 배치 ${next.batchSplitSize ?? 50}건 · 엄격 승인 · 등급 기준 80/60으로 반영했습니다.`,
        });
    };

    const handleDirectScaleMode = async () => {
        if (!paidApiKey.trim()) {
            updateDirectControlState({
                status: 'warning',
                title: '브라우저 보조기능용 유료키가 먼저 필요합니다.',
                detail: '대량 처리 운영으로 변경하려면 브라우저 보조기능용 유료키를 입력한 뒤 다시 실행하세요. 서버 OCR 키는 배포 환경에서 별도로 관리됩니다.',
            });
            return;
        }
        const confirmed = await requestPsiConfirm({
            title: '대량 처리 운영 세트 전환',
            message: `${API_MODE_WARNING_MESSAGE}\n\n대량 처리 운영 세트로 전환하면 배치 100건, OCR 가성비 분석, 엄격 승인 기준이 적용됩니다. 서버 OCR은 무료 키를 우선 사용하며, 무료 한도 소진 뒤에도 파일별 유료 사용 승인이 없으면 중단합니다.`,
            confirmLabel: '대량 처리 전환',
            tone: 'warning',
        });
        if (!confirmed) return;

        const nextEngine = { ...aiEngineSettings, ocrEngine: 'gemini-fast' as OcrEngineMode };
        setIsPaidApiModeState(true);
        setIsPaidApiMode(true);
        setAiEngineSettings(nextEngine);
        setAiEngineSettingsState(nextEngine);
        const next = persistSettingsImmediately({
            ...settings,
            batchSplitSize: 100,
            approvalPolicy: {
                ...(settings.approvalPolicy || { strictRoleGate: false }),
                strictRoleGate: true,
            },
        });
        trackQuickAction('direct_apply_scale_mode');
        updateDirectControlState({
            status: 'success',
            title: '대량 처리 운영 세트로 변경했습니다.',
            detail: `서버 비용가드 · ${getOcrEngineLabel(nextEngine.ocrEngine)} · 배치 ${next.batchSplitSize ?? 100}건 · 엄격 승인 기준으로 반영했습니다.`,
        });
    };

    const mobileSettingsBadge =
        harnessHealthState.status === 'error'
            ? { label: '연결 오류', tone: 'bg-rose-500' }
            : harnessHealthState.status === 'loading'
              ? { label: '점검 중', tone: 'bg-amber-400' }
              : { label: '운영 가능', tone: 'bg-emerald-500' };
    const visibleSettingsSectionLinks = isDeveloperExperience
        ? SETTINGS_SECTION_LINKS
        : SETTINGS_SECTION_LINKS.filter((item) => item.id !== 'settings-operations');

    const openCompanyAudit=()=>{
        const panel=document.getElementById('settings-company-qa') as HTMLDetailsElement|null;
        if(panel){panel.open=true;panel.scrollIntoView({block:'start'});}
    };
    return (
        <div className={`${styles.page} space-y-3 animate-fade-in-up sm:space-y-4 ${hasUnsavedChanges ? 'pb-28 sm:pb-24' : 'pb-10 sm:pb-12'}`}>
            <header className={styles.hero} aria-labelledby="settings-page-title">
                <div className={styles.heroMain}>
                    <div className={styles.heroHeading}>
                        <p className={styles.heroEyebrow}>08 · 환경 · ERP · 권한</p>
                        <h2 id="settings-page-title" className={styles.heroTitle}>현장 운영 기준 관리</h2>
                        <p className={styles.heroDescription}>
                            현장 정보, 위험성평가 운영 주기, 6대 지표 기준과 교육 언어를 한 곳에서 확인하고 변경합니다.
                        </p>
                    </div>
                    <div className={styles.heroActions}>
                        <span className={styles.heroStatus} role="status">
                            <span className={`mr-2 h-2 w-2 rounded-full ${mobileSettingsBadge.tone}`} aria-hidden="true" />
                            {mobileSettingsBadge.label}
                        </span>
                        <button type="button" onClick={() => openCompanyAudit()} className={styles.heroSecondary}>조직 검증 보기</button>
                        <button type="button" onClick={() => setShowGuide((prev) => !prev)} className={styles.heroSecondary}>
                            {showGuide ? '가이드 닫기' : '운영 가이드'}
                        </button>
                        {isDeveloperExperience ? (
                            <button type="button" onClick={handleRunHarnessHealthCheck} className={styles.heroPrimary}>
                                저장 상태 점검
                            </button>
                        ) : (
                            <button type="button" onClick={handleSave} className={styles.heroPrimary}>
                                저장·적용
                            </button>
                        )}
                    </div>
                </div>
                <div className={styles.heroMetrics} aria-label="현재 설정 상태">
                    {[
                        { label: '버전', value: PSI_APP_VERSION },
                        isDeveloperExperience
                            ? { label: '처리 프로필', value: isPaidApiMode ? '대량 처리' : '비용절약 보호' }
                            : { label: '운영 주기', value: assessmentCycleCopy.shortLabel },
                        isDeveloperExperience
                            ? { label: '등록 인원', value: `${workerRecords.length}명` }
                            : { label: '작성 기준', value: assessmentCycleCopy.frequencyLabel },
                        isDeveloperExperience
                            ? { label: '저장 상태', value: harnessHealthState.status === 'success' ? '정상' : harnessHealthState.status === 'error' ? '오류' : '점검 전' }
                            : { label: '환류 기준', value: assessmentCycleCopy.nextCycleLabel },
                    ].map((metric) => (
                        <div key={metric.label} className={styles.heroMetric}>
                            <p className={styles.heroMetricLabel}>{metric.label}</p>
                            <p className={styles.heroMetricValue}>{metric.value}</p>
                        </div>
                    ))}
                </div>
            </header>



            <section className={styles.overview} aria-labelledby="settings-overview-heading">
                <h3 id="settings-overview-heading" className="sr-only">설정 운영 요약</h3>
                <details className="rounded-2xl border border-slate-200 bg-white/80 p-3 dark:border-slate-700 dark:bg-slate-900/75">
                    <summary className="cursor-pointer text-xs font-black text-slate-700 dark:text-slate-200 select-none">
                        설정 운영 요약 펼치기 ({settingsSummaryCards.length}개 기준)
                    </summary>
                    <div className="mt-3 space-y-3">
                        <InterpretationCardGrid
                            items={settingsSummaryCards}
                            cardClassName="rounded-2xl border p-4"
                        />
                        {isDeveloperExperience && (
                            <SummaryMetricGrid
                                items={harnessSettingsMetrics}
                                className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4"
                                cardClassName="rounded-2xl border p-4"
                            />
                        )}
                    </div>
                </details>
            </section>
            <details
                id="settings-company-qa"
                className="mb-4 rounded-2xl border border-slate-200 bg-white/90 p-4 dark:border-slate-700 dark:bg-slate-900/90"
            >
                <summary className="cursor-pointer text-sm font-black text-slate-800 dark:text-slate-100">
                    시스템 운영 증명 · 무료 용량 · 조직 감사 (관리자 참고)
                </summary>
                <div className="mt-4 space-y-4">
                    <PsiCompanyAuditPanel />
                    <OperatorReleaseProof />
                    <FreeTierCapacityPlanner />
                </div>
            </details>


            <div className="psi-settings-tabs mb-4 items-center justify-between" role="tablist" aria-label="환경 설정 카테고리 탭">
                <div className="flex flex-wrap gap-1.5">
                    {SETTINGS_TABS.map((tab) => {
                        const isActive = activeSettingsTab === tab.id;
                        return (
                            <button
                                key={tab.id}
                                type="button"
                                role="tab"
                                aria-selected={isActive}
                                data-settings-tab={tab.id}
                                onClick={() => setActiveSettingsTab(tab.id)}
                                className={`psi-settings-tab ${isActive ? 'is-active' : ''}`}
                            >
                                {tab.label}
                            </button>
                        );
                    })}
                </div>
                <button type="button" onClick={handleSave} className={styles.sectionNavSave}>저장·적용</button>
            </div>

            <nav data-psi-settings-panel="true" hidden={activeSettingsTab !== 'all'} className={styles.sectionNav} aria-label="설정 항목 빠른 이동">
                <div className={styles.sectionNavScroller}>
                    {visibleSettingsSectionLinks.map((item) => (
                        <button
                            key={item.id}
                            type="button"
                            aria-controls={item.id}
                            aria-current={activeSettingsSection === item.id ? 'location' : undefined}
                            onClick={() => {
                                setActiveSettingsSection(item.id);
                                setActiveSettingsTab(SETTINGS_SECTION_TAB_MAP[item.id] || 'site');
                                window.history.replaceState(null, '', `#${item.id}`);
                                window.requestAnimationFrame(() => {
                                    document.getElementById(item.id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                                });
                            }}
                            className={styles.sectionNavButton}
                        >
                            {item.label}
                        </button>
                    ))}
                </div>
                <button type="button" onClick={handleSave} className={styles.sectionNavSave}>저장·적용</button>
            </nav>

            {isDeveloperExperience && (
            <section data-psi-settings-panel="true" hidden={isSettingsPanelHidden('ops')} className={styles.directControl} aria-labelledby="direct-control-heading">
                <div className={styles.directControlHeader}>
                    <div className="min-w-0">
                        <p className="text-[10px] font-black uppercase tracking-[0.16em] text-slate-500 dark:text-slate-400">운영 직접 제어</p>
                        <h3 id="direct-control-heading" className="mt-1 text-lg font-black text-slate-900 dark:text-slate-100">확인, 체크, 변경을 설정 화면에서 바로 실행</h3>
                        <p className="mt-1 max-w-3xl text-xs font-semibold leading-5 text-slate-600 dark:text-slate-400">
                            OCR 대량 처리 전 현재 연결 상태와 운영 기준을 확인하고, 비용절약 안정 운영 또는 대량 처리 운영 기준으로 즉시 전환합니다. 서버 OCR은 개인정보 보호를 위해 서버 관리형 유료 API와 건당 비용가드를 사용합니다.
                        </p>
                        <div className="mt-3 flex flex-wrap gap-2 text-[11px] font-black">
                            <span className={`rounded-full border px-2.5 py-1 ${isPaidApiMode ? 'border-rose-200 bg-rose-50 text-rose-700' : 'border-emerald-200 bg-emerald-50 text-emerald-700'}`}>
                                처리 {isPaidApiMode ? '대량' : '비용절약'}
                            </span>
                            <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-indigo-700">
                                OCR {getOcrEngineLabel(aiEngineSettings.ocrEngine)}
                            </span>
                            <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                                승인 {settings.approvalPolicy?.strictRoleGate ? '엄격' : '유연'}
                            </span>
                            <span className="rounded-full border border-sky-200 bg-sky-50 px-2.5 py-1 text-sky-700">
                                배치 {settings.batchSplitSize ?? 50}건
                            </span>
                        </div>
                    </div>

                    <div className={`rounded-2xl border px-4 py-3 xl:w-[380px] ${
                        directControlState.status === 'success'
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                            : directControlState.status === 'warning'
                                ? 'border-amber-200 bg-amber-50 text-amber-800'
                                : directControlState.status === 'error'
                                    ? 'border-rose-200 bg-rose-50 text-rose-800'
                                    : directControlState.status === 'loading'
                                        ? 'border-indigo-200 bg-indigo-50 text-indigo-800'
                                        : 'border-slate-200 bg-slate-50 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                    }`}>
                        <p className="text-[10px] font-black uppercase tracking-[0.16em] opacity-75">실행 결과</p>
                        <p className="mt-1 text-sm font-black leading-5">{directControlState.title}</p>
                        <p className="mt-1 text-xs font-bold leading-5 opacity-90">{directControlState.detail}</p>
                        {directControlState.checkedAt ? (
                            <p className="mt-2 text-[11px] font-bold opacity-70">최근 실행: {new Date(directControlState.checkedAt).toLocaleString('ko-KR')}</p>
                        ) : null}
                    </div>
                </div>

                <div className={styles.directControlGroups}>
                    <fieldset className={`${styles.controlGroup} ${styles.controlGroupInspect}`}>
                        <legend className={styles.controlGroupLegend}>점검</legend>
                        <div className={styles.controlGroupGrid}>
                            <ActionButton variant="indigo" fullWidth onClick={handleDirectStatusCheck}>현재 상태 확인</ActionButton>
                            <ActionButton variant="amberSoft" fullWidth onClick={handleDirectPolicyCheck}>운영 기준 체크</ActionButton>
                            <ActionButton variant="emeraldSoft" fullWidth onClick={handleDirectStorageCheck}>저장 상태 점검</ActionButton>
                        </div>
                    </fieldset>
                    <fieldset className={`${styles.controlGroup} ${styles.controlGroupMode}`}>
                        <legend className={styles.controlGroupLegend}>운영 모드</legend>
                        <div className={styles.controlGroupGrid}>
                            <ActionButton variant="emeraldSolid" fullWidth onClick={handleDirectStableMode}>비용절약 안정 운영</ActionButton>
                            <ActionButton variant="indigoSolid" fullWidth onClick={handleDirectScaleMode}>대량 처리 운영</ActionButton>
                        </div>
                    </fieldset>
                    <fieldset className={`${styles.controlGroup} ${styles.controlGroupOcr}`}>
                        <legend className={styles.controlGroupLegend}>OCR 엔진</legend>
                        <div className={styles.controlGroupGrid}>
                            <ActionButton variant={aiEngineSettings.ocrEngine === 'auto' ? 'slateSolid' : 'slate'} fullWidth onClick={() => handleDirectOcrEngineChange('auto')}>OCR 자동</ActionButton>
                            <ActionButton variant={aiEngineSettings.ocrEngine === 'gemini-fast' ? 'slateSolid' : 'slate'} fullWidth onClick={() => handleDirectOcrEngineChange('gemini-fast')}>OCR 빠른 분석</ActionButton>
                            <ActionButton variant={aiEngineSettings.ocrEngine === 'gemini-precise' ? 'slateSolid' : 'slate'} fullWidth onClick={() => handleDirectOcrEngineChange('gemini-precise')}>OCR 정밀 분석</ActionButton>
                        </div>
                    </fieldset>
                    <fieldset className={`${styles.controlGroup} ${styles.controlGroupApproval}`}>
                        <legend className={styles.controlGroupLegend}>승인 기준</legend>
                        <div className={styles.controlGroupGrid}>
                            <ActionButton variant={settings.approvalPolicy?.strictRoleGate ? 'roseSoft' : 'slate'} fullWidth onClick={() => handleDirectStrictApprovalChange(true)}>엄격 승인 기준</ActionButton>
                            <ActionButton variant={!settings.approvalPolicy?.strictRoleGate ? 'emeraldSoft' : 'slate'} fullWidth onClick={() => handleDirectStrictApprovalChange(false)}>유연 승인 기준</ActionButton>
                        </div>
                    </fieldset>
                    <fieldset className={`${styles.controlGroup} ${styles.controlGroupBatch}`}>
                        <legend className={styles.controlGroupLegend}>처리 건수</legend>
                        <div className={styles.controlGroupGrid}>
                            <ActionButton variant={(settings.batchSplitSize ?? 50) === 50 ? 'sky' : 'slate'} fullWidth onClick={() => handleDirectBatchPreset(50)}>배치 50건</ActionButton>
                            <ActionButton variant={(settings.batchSplitSize ?? 50) === 100 ? 'sky' : 'slate'} fullWidth onClick={() => handleDirectBatchPreset(100)}>배치 100건</ActionButton>
                        </div>
                    </fieldset>
                </div>
            </section>
            )}

            {isDeveloperExperience && (
            <aside data-psi-settings-panel="true" hidden={isSettingsPanelHidden('ops')} className={`${styles.quickActions} hidden lg:block`} aria-labelledby="settings-quick-actions-heading">
                <p className="text-[10px] font-black uppercase tracking-[0.16em] text-indigo-700">PC 운영 바로가기</p>
                <p id="settings-quick-actions-heading" className="mt-1 text-[11px] font-semibold text-indigo-700">설정/진단/저장을 상단에서 즉시 실행해 운영 점검 반복 시간을 줄입니다.</p>
                <div className={styles.quickActionGrid}>
                    <button type="button" onClick={() => { trackQuickAction('open_beginner_guide', { uiVariant: 'v3-targeted-tuning-1', copyVariant: guideCopyVariant, copyLabel: guideCopyLabel }); setShowGuide(true); }} className="min-h-[44px] rounded-xl border border-indigo-200 bg-white px-3 py-2 text-left text-xs font-black text-indigo-700 hover:bg-indigo-50">{guideCopyLabel}</button>
                    <button type="button" onClick={() => { trackQuickAction('set_theme_system_mode', { currentThemeMode: themeMode }); handleThemeModeChange('system'); }} className="min-h-[44px] rounded-xl border border-indigo-200 bg-white px-3 py-2 text-left text-xs font-black text-indigo-700 hover:bg-indigo-50">테마 자동 모드</button>
                    <button type="button" onClick={() => { trackQuickAction('refresh_ui_metrics'); loadUIViewMetrics(); }} className="min-h-[44px] rounded-xl border border-slate-200 bg-white px-3 py-2 text-left text-xs font-black text-slate-700 hover:bg-slate-50">UI 지표 새로고침</button>
                    <button type="button" onClick={() => { trackQuickAction('run_harness_health_check'); handleRunHarnessHealthCheck(); }} className="min-h-[44px] rounded-xl border border-emerald-200 bg-white px-3 py-2 text-left text-xs font-black text-emerald-700 hover:bg-emerald-50">저장 상태 확인</button>
                    <button type="button" onClick={() => { trackQuickAction('run_workflow_probe', { candidateCount: harnessCandidates.length }); handleRunHarnessProbe(); }} disabled={isHarnessProbeLoading || harnessCandidates.length === 0} className={`min-h-[44px] rounded-xl border border-violet-200 bg-white px-3 py-2 text-left text-xs font-black text-violet-700 ${isHarnessProbeLoading || harnessCandidates.length === 0 ? 'opacity-50 cursor-not-allowed' : 'hover:bg-violet-50'}`}>조치 흐름 진단 실행</button>
                    <button type="button" onClick={handleResetMenuComposition} className="min-h-[44px] rounded-xl border border-amber-200 bg-white px-3 py-2 text-left text-xs font-black text-amber-700 hover:bg-amber-50">메뉴 구성 기본값 복원</button>
                    <button type="button" onClick={() => { trackQuickAction('save_settings'); handleSave(); }} className="min-h-[44px] rounded-xl border border-sky-200 bg-white px-3 py-2 text-left text-xs font-black text-sky-700 hover:bg-sky-50">설정 저장/적용</button>
                </div>
            </aside>
            )}

            <section data-psi-settings-panel="true" hidden={isSettingsPanelHidden('display')} id="settings-display" className={`${styles.sectionBlock} psi-industrial-panel p-5 sm:p-7`} aria-labelledby="settings-display-heading">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                        <h3 id="settings-display-heading" className="text-lg sm:text-xl font-bold text-slate-900">테마/다크모드 운영 설정</h3>
                        <p className="mt-1 text-xs sm:text-sm text-slate-500 leading-relaxed">
                            평가자 관점(검증 가능성)과 실무자 관점(야간/장시간 사용 피로도)을 함께 반영해 테마를 선택합니다.
                        </p>
                    </div>
                    <div className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-[11px] font-black text-slate-700">
                        적용 상태: {themeMode === 'system' ? '시스템 자동' : themeMode === 'dark' ? '다크' : '라이트'} / 현재 {resolvedTheme === 'dark' ? '다크' : '라이트'}
                    </div>
                </div>

                <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-3" role="group" aria-label="화면 테마 선택">
                    <button
                        type="button"
                        onClick={() => handleThemeModeChange('light')}
                        aria-pressed={themeMode === 'light'}
                        className={`rounded-xl border px-4 py-3 text-sm font-black transition-colors ${themeMode === 'light' ? 'border-indigo-300 bg-indigo-50 text-indigo-800' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'}`}
                    >
                        라이트 고정
                    </button>
                    <button
                        type="button"
                        onClick={() => handleThemeModeChange('dark')}
                        aria-pressed={themeMode === 'dark'}
                        className={`rounded-xl border px-4 py-3 text-sm font-black transition-colors ${themeMode === 'dark' ? 'border-indigo-300 bg-indigo-50 text-indigo-800' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'}`}
                    >
                        다크 고정
                    </button>
                    <button
                        type="button"
                        onClick={() => handleThemeModeChange('system')}
                        aria-pressed={themeMode === 'system'}
                        className={`rounded-xl border px-4 py-3 text-sm font-black transition-colors ${themeMode === 'system' ? 'border-indigo-300 bg-indigo-50 text-indigo-800' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'}`}
                    >
                        시스템 자동
                    </button>
                </div>

                <BackdropSkinStudio />

                <InterpretationCardGrid
                    items={themeInterpretationCards}
                    className="mt-4 grid-cols-1 xl:grid-cols-3"
                    cardClassName="rounded-2xl border p-4 shadow-sm"
                />

                <SummaryMetricGrid
                    items={displayAuditMetrics}
                    className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4"
                    cardClassName="rounded-2xl border p-4 shadow-sm"
                />

                <NoticeCallout
                    variant={resolvedTheme === 'dark' ? 'indigo' : 'emerald'}
                    className="mt-4 rounded-2xl px-4 py-3"
                    eyebrow="QUALITY CHECK"
                    title="다크모드 검증 체크: 본문 가독성, 입력창 경계, 모바일 터치 영역(44px+)"
                    description="테마 전환 후 입력 폼·표·배지에서 색만 바뀌고 의미가 흐려지지 않는지 확인하면, 평가/실무 모두에서 재작업이 줄어듭니다."
                    titleClassName="text-sm font-black"
                    descriptionClassName="mt-1 text-xs font-semibold"
                    bodyClassName="block"
                />
            </section>

            {isDeveloperExperience && (
            <section data-psi-settings-panel="true" hidden={isSettingsPanelHidden('display')} className={`${styles.diagnosticsBlock} bg-white p-5 dark:bg-slate-900 sm:p-8 rounded-3xl border border-indigo-100 dark:border-indigo-950/40`} aria-labelledby="settings-ui-metrics-heading">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                        <h3 id="settings-ui-metrics-heading" className="text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100">UI 모드 실험 KPI 요약</h3>
                        <p className="mt-1 text-xs sm:text-sm text-slate-500 leading-relaxed">
                            Dashboard/PerformanceAnalysis의 모드 전환, 핵심 클릭, 체류시간 로그를 로컬 기준으로 빠르게 확인합니다.
                        </p>
                    </div>
                    <div className="flex gap-2">
                        <button
                            type="button"
                            onClick={loadUIViewMetrics}
                            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-black text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                            지표 새로고침
                        </button>
                        <button
                            type="button"
                            onClick={handleClearUIViewMetrics}
                            className="rounded-xl border border-rose-200 dark:border-rose-900/30 bg-rose-50 dark:bg-rose-950/20 px-3 py-2 text-xs font-black text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-900/40"
                        >
                            지표 초기화
                        </button>
                    </div>
                </div>

                <SummaryMetricGrid
                    items={uiViewMetricCards}
                    className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4"
                    cardClassName="rounded-2xl border p-4 shadow-sm"
                />

                <div className="mt-4 rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
                    <p className="text-[11px] font-black uppercase tracking-[0.18em] text-slate-500">세션 요약</p>
                    <p className="mt-2 text-sm font-bold text-slate-700">
                        대시보드 사용 {uiViewMetricSummary.dashboardSessions}회 · 성과 분석 사용 {uiViewMetricSummary.performanceSessions}회 · 설정 변경 {uiViewMetricSummary.controlChanges}건 · 저장 조건 적용 {uiViewMetricSummary.presetApplySessions}회
                    </p>
                    <p className="mt-1 text-xs font-semibold text-slate-600">
                        저장 조건 적용 경로: 빠른 실행 {uiViewMetricSummary.presetApplyFromPinnedLane}건({uiViewMetricSummary.presetPinnedSourceRate}%) · 목록 {uiViewMetricSummary.presetApplyFromPresetList}건({uiViewMetricSummary.presetListSourceRate}%) · 기타 {uiViewMetricSummary.presetApplyFromUnknown}건
                    </p>
                    <p className={`mt-1 text-xs font-black ${presetSourceTargetStatus.toneClassName}`}>
                        빠른실행 사용률 목표(60%): {presetSourceTargetStatus.label} · {presetSourceTargetStatus.description}
                    </p>
                </div>

                <div className="mt-4 rounded-2xl border border-slate-200 bg-white p-4">
                    <p className="text-[11px] font-black uppercase tracking-[0.18em] text-slate-500">PC 운영 바로가기 클릭 Top 5</p>
                    <p className="mt-1 text-xs font-semibold text-slate-600">
                        총 클릭 {quickActionSummary.totalClicks}건 · 액션 종류 {quickActionSummary.uniqueActions}개
                    </p>
                    <p className="mt-1 text-xs font-semibold text-indigo-700">
                        미세조정(v2) 비교 대상 클릭 {quickActionSummary.tunedClicks}건 (가이드/미리보기/인쇄)
                    </p>
                    <p className={`mt-1 text-xs font-black ${quickActionSummary.tunedDelta >= 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                        일간 추이: 오늘 {quickActionSummary.tunedTodayClicks}건 · 어제 {quickActionSummary.tunedYesterdayClicks}건 · 변화 {quickActionSummary.tunedDelta >= 0 ? '+' : ''}{quickActionSummary.tunedDelta}건 ({quickActionSummary.tunedDelta >= 0 ? '+' : ''}{quickActionSummary.tunedDeltaRate}%)
                    </p>
                    <p className="mt-1 text-xs font-semibold text-violet-700">
                        2차 보정 대상(가이드): v2 누적 {quickActionSummary.guideV2Clicks}건 / v3 누적 {quickActionSummary.guideV3Clicks}건 · 오늘 v2 {quickActionSummary.guideV2TodayClicks}건 / v3 {quickActionSummary.guideV3TodayClicks}건
                    </p>
                    <p className="mt-1 text-xs font-semibold text-indigo-700">
                        v3 카피 A/B: A {quickActionSummary.guideV3CopyAClicks}건 · B {quickActionSummary.guideV3CopyBClicks}건 · 현재 세션 노출 {guideCopyVariant}안
                    </p>
                    <p className={`mt-1 text-xs font-black ${guideCopyWinnerLock ? 'text-emerald-700' : 'text-slate-600'}`}>
                        {guideCopyWinnerLock
                            ? `승자 고정 완료: ${guideCopyWinnerLock.winner}안 (표본 A ${guideCopyWinnerLock.sampleA} / B ${guideCopyWinnerLock.sampleB}, ${guideCopyWinnerLock.windowHours}h 기준)`
                            : `승자 관찰 중: 최근 24h 표본 A ${quickActionSummary.guideV3RecentA} / B ${quickActionSummary.guideV3RecentB} (최소 ${GUIDE_COPY_MIN_EVENTS}건, 격차 ${GUIDE_COPY_MIN_GAP}건 필요)`}
                    </p>
                    {quickActionSummary.topActions.length === 0 ? (
                        <p className="mt-3 text-sm font-semibold text-slate-500">pc_quick_actions 클릭 로그가 아직 없습니다.</p>
                    ) : (
                        <div className="mt-3 space-y-2">
                            {quickActionSummary.topActions.map((item, index) => (
                                <div key={item.key} className="rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2">
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <p className="text-xs font-black text-slate-900">{index + 1}. {item.actionKey}</p>
                                        <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[11px] font-black text-indigo-700">{item.count}회</span>
                                    </div>
                                    <p className="mt-1 text-[11px] font-semibold text-slate-600">페이지: {item.page} · 최근 {new Date(item.latestTimestamp).toLocaleString('ko-KR')}</p>
                                </div>
                            ))}
                        </div>
                    )}
                </div>

                <div className="mt-4 rounded-2xl border border-slate-200 overflow-hidden">
                    <div className="bg-slate-50 px-4 py-2 text-[11px] font-black uppercase tracking-[0.18em] text-slate-500">최근 이벤트 3건</div>
                    {recentUIViewMetrics.length === 0 ? (
                        <div className="px-4 py-5 text-sm font-semibold text-slate-500">수집된 이벤트가 없습니다.</div>
                    ) : (
                        <div className="divide-y divide-slate-200 bg-white">
                            {recentUIViewMetrics.map((item, index) => (
                                <div key={`${item.timestamp}-${item.sessionId}-${index}`} className="px-4 py-3">
                                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-black text-slate-700">
                                        <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5">{item.page}</span>
                                        <span className="rounded-full border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-indigo-700">{item.event}</span>
                                        <span className="text-slate-400 font-semibold">{new Date(item.timestamp).toLocaleString('ko-KR')}</span>
                                    </div>
                                    <p className="mt-1 text-xs text-slate-500 break-all">session: {item.sessionId}</p>
                                    {item.payload ? (
                                        <p className="mt-1 text-xs text-slate-600 break-all">기록 내용: {JSON.stringify(item.payload)}</p>
                                    ) : null}
                                </div>
                            ))}
                            {uiViewMetrics.length > recentUIViewMetrics.length && (
                                <div className="px-4 py-2 text-[11px] font-bold text-slate-500 bg-slate-50/70">
                                    전체 {uiViewMetrics.length}건 중 최근 3건만 표시합니다.
                                </div>
                            )}
                        </div>
                    )}
                </div>
            </section>
            )}

            {isDeveloperExperience && (harnessSummary.immediateAttention > 0 || harnessSummary.approvalBacklog > 0 || harnessSummary.fallback > 0) && (
                <div data-psi-settings-panel="true" hidden={isSettingsPanelHidden('ops')}>
                    <NoticeCallout
                    variant={harnessSummary.immediateAttention > 0 ? 'rose' : harnessSummary.fallback > 0 ? 'amber' : 'indigo'}
                    eyebrow="Harness priority"
                    title={harnessSummary.immediateAttention > 0
                        ? `설정 조정 전에 즉시 관찰 보호 대상 ${harnessSummary.immediateAttention}명을 먼저 확인해야 합니다.`
                        : harnessSummary.fallback > 0
                            ? `로컬 보관 ${harnessSummary.fallback}명이 있어 운영 기준 변경 전 저장 연동 상태를 함께 점검해야 합니다.`
                            : `검토 대기 항목이 ${harnessSummary.approvalBacklog}명이 남아 있어 설정 변경과 함께 결재 검토 순서를 먼저 정리해야 합니다.`}
                    description="설정 화면은 정책 기준을 바꾸는 곳이므로, 현재 보호 흐름이 끊긴 레코드가 있는지 먼저 확인해야 운영 기준 변경이 현장 혼선을 만들지 않습니다."
                    className="rounded-2xl border px-4 py-3 shadow-sm"
                    bodyClassName="block"
                    titleClassName="text-sm font-black"
                    descriptionClassName="mt-1 text-xs font-semibold leading-relaxed"
                />
                </div>
            )}

            {isDeveloperExperience && (
            <div data-psi-settings-panel="true" hidden={isSettingsPanelHidden('ops')} className="bg-white dark:bg-slate-900 p-5 sm:p-8 rounded-3xl shadow-xl border border-indigo-100 dark:border-indigo-950/40">
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/40 px-4 py-4">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                        <div>
                            <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-slate-100">중앙 서버 연동 및 데이터 보존 상태</h3>
                            <p className="mt-1 text-xs sm:text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
                                중앙 저장소 연결값, 운영 키 방식, 서버 테이블 준비 상태와 현재 적재 건수를 한 번에 확인해 실제 데이터 저장 전 환경 문제를 먼저 분리합니다.
                            </p>
                        </div>
                        <button
                            type="button"
                            onClick={handleRunHarnessHealthCheck}
                            disabled={harnessHealthState.status === 'loading'}
                            className={`px-4 py-2.5 rounded-2xl text-sm font-black transition-all ${harnessHealthState.status === 'loading' ? 'bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-600 cursor-not-allowed' : 'bg-slate-900 dark:bg-slate-800 text-white hover:bg-slate-800 dark:hover:bg-slate-700 shadow-lg'}`}
                        >
                            {harnessHealthState.status === 'loading' ? '환경 점검 중...' : '환경 상태 점검'}
                        </button>
                    </div>

                    <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
                        <div className={`rounded-2xl border px-4 py-3 ${harnessHealthState.data?.envConfigured ? 'border-emerald-200 bg-emerald-50/80 dark:border-emerald-950/50 dark:bg-emerald-950/20' : 'border-amber-200 bg-amber-50/80 dark:border-amber-950/50 dark:bg-amber-950/20'}`}>
                            <p className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-600 dark:text-slate-400">연결값</p>
                            <p className="mt-1 text-xl font-black text-slate-900 dark:text-slate-100">{harnessHealthState.data?.envConfigured ? '준비됨' : '연결값 필요'}</p>
                        </div>
                        <div className={`rounded-2xl border px-4 py-3 ${harnessHealthState.data?.keyMode === 'service_role' ? 'border-indigo-200 bg-indigo-50/70 dark:border-indigo-950/50 dark:bg-indigo-950/20' : harnessHealthState.data?.keyMode === 'anon' ? 'border-amber-200 bg-amber-50/80 dark:border-amber-950/50 dark:bg-amber-950/20' : 'border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-900/40'}`}>
                            <p className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-600 dark:text-slate-400">운영 키</p>
                            <p className="mt-1 text-xl font-black text-slate-900 dark:text-slate-100">{harnessHealthState.data?.keyMode === 'service_role' ? '서버 운영키' : harnessHealthState.data?.keyMode === 'anon' ? '제한 운영키' : '-'}</p>
                        </div>
                        <div className={`rounded-2xl border px-4 py-3 ${harnessHealthState.data?.tablesReady ? 'border-emerald-200 bg-emerald-50/80 dark:border-emerald-950/50 dark:bg-emerald-950/20' : 'border-amber-200 bg-amber-50/80 dark:border-amber-950/50 dark:bg-amber-950/20'}`}>
                            <p className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-600 dark:text-slate-400">테이블 준비</p>
                            <p className="mt-1 text-xl font-black text-slate-900 dark:text-slate-100">{harnessHealthState.data?.tablesReady ? '완료' : '미확인'}</p>
                        </div>
                        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/40 px-4 py-3">
                            <p className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-600 dark:text-slate-400">처리 기록</p>
                            <p className="mt-1 text-xl font-black text-slate-900 dark:text-slate-100">{harnessHealthState.data?.counts.workflowRuns ?? 0}</p>
                        </div>
                        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/40 px-4 py-3">
                            <p className="text-[10px] font-black uppercase tracking-[0.18em] text-slate-600 dark:text-slate-400">이력 / 승인</p>
                            <p className="mt-1 text-xl font-black text-slate-900 dark:text-slate-100">{`${harnessHealthState.data?.counts.workflowEvents ?? 0} / ${harnessHealthState.data?.counts.humanApprovals ?? 0}`}</p>
                        </div>
                    </div>

                    {harnessHealthState.status === 'error' ? (
                        <p className="mt-3 text-xs font-bold text-rose-700 dark:text-rose-400">{formatCentralStorageMessage(harnessHealthState.message)}</p>
                    ) : null}
                    {harnessHealthState.data?.warning ? (
                        <p className="mt-3 text-xs font-bold text-amber-700 dark:text-amber-400">{formatCentralStorageMessage(harnessHealthState.data.warning)}</p>
                    ) : null}
                    {harnessHealthState.data?.checkedAt ? (
                        <p className="mt-2 text-[11px] font-semibold text-slate-500 dark:text-slate-400">마지막 점검: {new Date(harnessHealthState.data.checkedAt).toLocaleString('ko-KR')}</p>
                    ) : null}
                </div>

                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                    <div>
                        <h3 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100">중앙 저장소 보존 진단 준비</h3>
                        <p className="mt-1 text-xs sm:text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
                            최근 처리 번호가 연결된 기록을 기준으로 서버 저장 상태를 즉시 조회해 직접 확인, 원본 기록 기준 확인, 실데이터 미발견 케이스를 설정 화면에서 바로 분류할 수 있습니다.
                        </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                        <button
                            type="button"
                            onClick={handleExportHarnessProbeCsv}
                            disabled={harnessCandidates.length === 0}
                            className={`px-4 py-2.5 rounded-2xl text-sm font-black transition-all ${harnessCandidates.length === 0 ? 'bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-600 cursor-not-allowed' : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800'}`}
                        >
                            진단 CSV 내보내기
                        </button>
                        <button
                            type="button"
                            onClick={handleExportHarnessProbeJson}
                            disabled={harnessCandidates.length === 0}
                            className={`px-4 py-2.5 rounded-2xl text-sm font-black transition-all ${harnessCandidates.length === 0 ? 'bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-600 cursor-not-allowed' : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800'}`}
                        >
                            진단 JSON 내보내기
                        </button>
                        <button
                            type="button"
                            onClick={handleRunHarnessProbe}
                            disabled={isHarnessProbeLoading || harnessCandidates.length === 0}
                            className={`px-4 py-2.5 rounded-2xl text-sm font-black transition-all ${isHarnessProbeLoading || harnessCandidates.length === 0 ? 'bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-600 cursor-not-allowed' : 'bg-indigo-600 text-white hover:bg-indigo-700 shadow-lg'}`}
                        >
                            {isHarnessProbeLoading ? '진단 조회 중...' : '최근 조치 흐름 진단 새로고침'}
                        </button>
                    </div>
                </div>

                <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-6 gap-3">
                    <div className="rounded-2xl border border-emerald-200 dark:border-emerald-950 bg-emerald-50/80 dark:bg-emerald-950/20 px-4 py-3">
                        <p className="text-[10px] font-black uppercase tracking-[0.18em] text-emerald-700 dark:text-emerald-400">직접 조회</p>
                        <p className="mt-1 text-2xl font-black text-slate-900 dark:text-slate-100">{harnessProbeSummary.direct}</p>
                    </div>
                    <div className="rounded-2xl border border-indigo-200 dark:border-indigo-950 bg-indigo-50/70 dark:bg-indigo-950/20 px-4 py-3">
                        <p className="text-[10px] font-black uppercase tracking-[0.18em] text-indigo-700 dark:text-indigo-400">원본 레코드 보정</p>
                        <p className="mt-1 text-2xl font-black text-slate-900 dark:text-slate-100">{harnessProbeSummary.sourceFallback}</p>
                    </div>
                    <div className="rounded-2xl border border-amber-200 dark:border-amber-950 bg-amber-50/80 dark:bg-amber-950/20 px-4 py-3">
                        <p className="text-[10px] font-black uppercase tracking-[0.18em] text-amber-700 dark:text-amber-400">실데이터 미발견</p>
                        <p className="mt-1 text-2xl font-black text-slate-900 dark:text-slate-100">{harnessProbeSummary.missing}</p>
                    </div>
                    <div className="rounded-2xl border border-amber-200 dark:border-amber-950 bg-amber-50/80 dark:bg-amber-950/20 px-4 py-3">
                        <p className="text-[10px] font-black uppercase tracking-[0.18em] text-amber-700 dark:text-amber-400">경고 포함</p>
                        <p className="mt-1 text-2xl font-black text-slate-900 dark:text-slate-100">{harnessProbeSummary.warning}</p>
                    </div>
                    <div className="rounded-2xl border border-amber-200 dark:border-amber-950 bg-amber-50/80 dark:bg-amber-950/20 px-4 py-3">
                        <p className="text-[10px] font-black uppercase tracking-[0.18em] text-amber-700 dark:text-amber-400">룰 개입 런</p>
                        <p className="mt-1 text-2xl font-black text-slate-900 dark:text-slate-100">{harnessProbeSummary.overrideRuns}</p>
                        <p className="mt-1 text-[10px] font-bold text-amber-700 dark:text-amber-500">Critical 합계 {harnessProbeSummary.criticalRules}</p>
                    </div>
                    <div className="rounded-2xl border border-rose-200 bg-rose-50/80 px-4 py-3">
                        <p className="text-[10px] font-black uppercase tracking-[0.18em] text-rose-700">조회 실패</p>
                        <p className="mt-1 text-2xl font-black text-slate-900">{harnessProbeSummary.error}</p>
                    </div>
                </div>

                {harnessCandidates.length === 0 ? (
                    <div className="mt-4 rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-4 py-5 text-sm font-semibold text-slate-500">
                        아직 처리 이력이 연결된 최신 기록이 없어 실제 데이터 저장 상태를 확인할 수 없습니다. 먼저 문서 분석이나 보고서 화면에서 안전 이행 기록을 생성해 주세요.
                    </div>
                ) : (
                    <div className="mt-4 space-y-3">
                        {harnessCandidates.map((record) => {
                            const runId = String(record.workflowRunId || '').trim();
                            const result = harnessProbeResults[runId];
                            const statusLabel = result?.status === 'loading'
                                ? '조회 중'
                                : result?.status === 'error'
                                    ? '조회 실패'
                                    : result?.diagnostics?.found
                                        ? result.diagnostics.resolvedBy === 'source_record_id'
                                            ? '원본 레코드 기준 조회'
                                            : '직접 조회 성공'
                                        : result?.status === 'success'
                                            ? '실데이터 미발견'
                                            : '검증 대기';
                            const statusClassName = result?.status === 'loading'
                                ? 'bg-slate-100 text-slate-600 border-slate-200'
                                : result?.status === 'error'
                                    ? 'bg-rose-100 text-rose-700 border-rose-200'
                                    : result?.diagnostics?.found
                                        ? result.diagnostics.resolvedBy === 'source_record_id'
                                            ? 'bg-indigo-100 text-indigo-700 border-indigo-200'
                                            : 'bg-emerald-100 text-emerald-700 border-emerald-200'
                                        : result?.status === 'success'
                                            ? 'bg-amber-100 text-amber-700 border-amber-200'
                                            : 'bg-slate-100 text-slate-500 border-slate-200';

                            return (
                                <div key={runId} className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-4">
                                    <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                                        <div>
                                            <p className="text-sm font-black text-slate-900">{record.name} · {record.jobField || '미분류'}</p>
                                            <p className="mt-1 text-xs font-semibold text-slate-500">{record.date} · 팀 {record.teamLeader || '미지정'} · Run {runId}</p>
                                        </div>
                                        <span className={`inline-flex items-center rounded-full border px-3 py-1 text-[11px] font-black ${statusClassName}`}>{statusLabel}</span>
                                    </div>
                                    <div className="mt-3 grid grid-cols-1 gap-2 text-xs font-semibold text-slate-600 sm:grid-cols-2 xl:grid-cols-4">
                                        <div>workflow: <span className="font-black text-slate-800">{result?.workflowState || record.workflowState || inferHarnessWorkflowState(record)}</span></div>
                                        <div>risk: <span className="font-black text-slate-800">{result?.riskDecision || record.riskDecision || inferHarnessRiskDecision(record)}</span></div>
                                        <div>approval: <span className="font-black text-slate-800">{result?.approvalState || record.approvalState || inferHarnessApprovalState(record, inferHarnessWorkflowState(record))}</span></div>
                                        <div>counts: <span className="font-black text-slate-800">E {result?.diagnostics?.eventCount ?? 0} · A {result?.diagnostics?.approvalCount ?? 0} · T {result?.diagnostics?.timelineCount ?? 0}</span></div>
                                    </div>
                                    {result?.status === 'success' ? (
                                        <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50/80 px-3 py-3">
                                            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                                                <p className="text-[10px] font-black uppercase tracking-[0.18em] text-amber-700">Rule Impact Summary</p>
                                                <p className="text-[11px] font-black text-amber-800">오버라이드 {result?.overrideCount ?? 0}건 · Critical {result?.criticalRuleCount ?? 0}</p>
                                            </div>
                                            <p className="mt-2 text-xs font-bold leading-relaxed text-amber-800">{result?.ruleImpactNarrative || '저장된 룰 개입 요약이 없습니다.'}</p>
                                            {result?.ruleImpactRuleCodes && result.ruleImpactRuleCodes.length > 0 ? (
                                                <p className="mt-1 text-[10px] font-bold text-amber-700 break-all">룰 코드: {result.ruleImpactRuleCodes.slice(0, 4).join(', ')}{result.ruleImpactRuleCodes.length > 4 ? ` 외 ${result.ruleImpactRuleCodes.length - 4}개` : ''}</p>
                                            ) : null}
                                        </div>
                                    ) : null}
                                    {result?.message ? <p className="mt-2 text-xs font-bold text-rose-700">{result.message}</p> : null}
                                    {result?.warning ? <p className="mt-2 text-xs font-bold text-amber-700">{result.warning}</p> : null}
                                    {result?.diagnostics && !result.diagnostics.found ? (
                                        <p className="mt-2 text-xs font-bold text-amber-700">저장 환경은 응답했지만 해당 run의 persisted 데이터는 아직 확인되지 않았습니다.</p>
                                    ) : null}
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>
            )}

            {showGuide && <SettingsGuide onClose={() => setShowGuide(false)} isDeveloperExperience={isDeveloperExperience} />}

            <div id="settings-core" className="grid scroll-mt-24 grid-cols-1 lg:grid-cols-2 gap-5 sm:gap-8">
                {isDeveloperExperience && (
                <div data-psi-settings-panel="true" hidden={isSettingsPanelHidden('ops')} className="bg-white p-5 sm:p-8 rounded-3xl shadow-xl border border-indigo-100">
                    <h3 className="text-lg sm:text-xl font-bold text-slate-900 mb-5 sm:mb-6">1단계: 브라우저 보조 AI 연결 (서버 OCR과 분리)</h3>
                    <InterpretationCardGrid
                        items={apiInterpretationCards}
                        className="grid grid-cols-1 gap-3 mb-5"
                        cardClassName="rounded-2xl border p-4"
                    />
                    <label className="block text-sm font-bold text-slate-600 mb-2">브라우저 보조기능용 무료키</label>
                    <div className="relative mb-4">
                        <input
                            type={showKey ? 'text' : 'password'}
                            value={freeApiKey}
                            onChange={(e) => handleFreeApiKeyChange(e.target.value)}
                            placeholder="보조기능 무료키 입력"
                            className="w-full p-4 pr-12 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:border-indigo-500 font-mono text-sm transition-all"
                        />
                    </div>

                    <label className="block text-sm font-bold text-slate-600 mb-2">브라우저 보조기능용 유료키</label>
                    <div className="relative mb-4">
                        <input
                            type={showKey ? 'text' : 'password'}
                            value={paidApiKey}
                            onChange={(e) => handlePaidApiKeyChange(e.target.value)}
                            placeholder="보조기능 유료키 입력"
                            className="w-full p-4 pr-12 bg-slate-50 border border-slate-200 rounded-xl focus:bg-white focus:border-indigo-500 font-mono text-sm transition-all"
                        />
                        <button onClick={() => setShowKey(!showKey)} className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 hover:text-indigo-600">{showKey ? '숨김' : '보기'}</button>
                    </div>

                    <div className="relative mb-2 rounded-xl border border-indigo-100 bg-indigo-50/70 px-4 py-3 text-xs font-semibold leading-5 text-indigo-700">
                        중요: 서버 OCR은 여기 입력한 키를 사용하지 않습니다. Vercel 서버 비밀키의 무료 구간을 우선 사용하고, 무료 한도 소진 시 파일별 승인을 받은 요청만 유료 키로 처리합니다. 모든 OCR 요청에는 토큰 사전계산과 문서당 USD 0.05 비용가드를 적용합니다.
                    </div>
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs dark:border-slate-700 dark:bg-slate-800/60">
                        <label className="inline-flex cursor-pointer items-center gap-2 font-bold text-slate-700 dark:text-slate-200">
                            <input
                                type="checkbox"
                                checked={apiKeyStorageMode === 'session'}
                                onChange={(e) => handleApiKeyStorageModeChange(e.target.checked)}
                                className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                            />
                            세션 전용 보관 (탭 종료 시 브라우저 보조키 자동 삭제)
                        </label>
                        <button
                            type="button"
                            onClick={() => { void handleClearBrowserApiKeys(); }}
                            disabled={!freeApiKey && !paidApiKey}
                            className="rounded-lg border border-rose-200 bg-white px-2.5 py-1 text-[11px] font-black text-rose-700 hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-45 dark:border-rose-500/40 dark:bg-slate-900 dark:text-rose-300"
                        >
                            브라우저 보조키 즉시 삭제
                        </button>
                    </div>
                    <span className="text-xs text-indigo-500 font-normal cursor-pointer hover:underline" onClick={() => window.open('https://aistudio.google.com/app/apikey')}>키가 없으신가요?</span>
                    <div className="mt-5 flex items-center justify-between gap-3">
                        <label className="inline-flex items-center gap-3 cursor-pointer select-none">
                        <input
                            type="checkbox"
                            checked={isPaidApiMode}
                            onChange={(e) => handlePaidApiModeToggle(e.target.checked)}
                            className="w-5 h-5 rounded border-slate-300 text-indigo-600"
                        />
                        <span className="text-sm font-bold text-slate-700">🚀 대량 처리 프로필 (브라우저 보조기능 유료키)</span>
                        </label>
                        <span className={`text-xs font-black px-3 py-1 rounded-full ${isPaidApiMode ? 'bg-rose-100 text-rose-700' : 'bg-emerald-100 text-emerald-700'}`}>
                            {isPaidApiMode ? '현재: 대량 처리' : '현재: 비용절약 보호'}
                        </span>
                    </div>
                    <div className={`mt-3 rounded-xl border px-3 py-2 text-xs font-semibold ${activeApiKeyStatus.hasKey ? 'border-emerald-200 bg-emerald-50/70 text-emerald-800' : 'border-amber-200 bg-amber-50/80 text-amber-800'}`}>
                        브라우저 보조키 상태: {activeApiKeyStatus.hasKey ? '준비됨' : '미설정'} · 위치: {activeApiKeyStatus.sourceLabel} · 서버 OCR 키는 화면에 노출되지 않음
                    </div>
                </div>
                )}

                <div data-psi-settings-panel="true" hidden={isSettingsPanelHidden('site')} className={`bg-white p-5 sm:p-8 rounded-3xl shadow-xl border border-slate-200 ${isDeveloperExperience ? '' : 'lg:col-span-2'}`}>
                    <h3 className="text-lg sm:text-xl font-bold text-slate-900 mb-5 sm:mb-6">{isDeveloperExperience ? '2단계' : '1단계'}: 현장 정보 설정</h3>
                    <div className="space-y-4">
                        <div>
                            <label className="block text-sm font-bold text-slate-600 mb-2">현장명</label>
                            <input type="text" value={settings.siteName} onChange={(e) => setSettings({ ...settings, siteName: e.target.value })} className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl" />
                        </div>
                        <div>
                            <label className="block text-sm font-bold text-slate-600 mb-2">현장 소재 지역 (실시간 기상 · 골조 위험 판정 연동)</label>
                            <select
                                aria-label="현장 소재 지역"
                                value={settings.siteRegionCode || inferSiteWeatherRegion(settings.siteName).code}
                                onChange={(e) => setSettings({ ...settings, siteRegionCode: e.target.value })}
                                className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl font-bold text-slate-800"
                            >
                                {KOREA_SITE_WEATHER_REGIONS.map((region) => (
                                    <option key={region.code} value={region.code}>{region.label}</option>
                                ))}
                            </select>
                            <div className="mt-2">
                                <SiteWeatherBadge
                                    variant="chip"
                                    regionCode={settings.siteRegionCode}
                                    siteName={settings.siteName}
                                />
                            </div>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                            <div>
                                <label className="block text-sm font-bold text-slate-600 mb-2">현장소장</label>
                                <input type="text" value={settings.siteManager} onChange={(e) => setSettings({ ...settings, siteManager: e.target.value })} className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl" />
                            </div>
                            <div>
                                <label className="block text-sm font-bold text-slate-600 mb-2">안전관리자</label>
                                <input type="text" value={settings.safetyManager} onChange={(e) => setSettings({ ...settings, safetyManager: e.target.value })} className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl" />
                            </div>
                        </div>
                    </div>
                </div>

                <section data-psi-settings-panel="true" hidden={isSettingsPanelHidden('site')} className="bg-white p-5 sm:p-8 rounded-3xl shadow-xl border border-sky-200 lg:col-span-2" aria-labelledby="assessment-cycle-heading">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                        <div>
                            <p className="text-[10px] font-black uppercase tracking-[0.16em] text-sky-700">Assessment Cycle</p>
                            <h3 id="assessment-cycle-heading" className="mt-1 text-lg sm:text-xl font-bold text-slate-900">
                                {isDeveloperExperience ? '3단계' : '2단계'}: 위험성평가 운영 주기
                            </h3>
                            <p className="mt-1 max-w-3xl text-xs font-semibold leading-5 text-slate-600">
                                현장 운영 방식에 맞춰 기록지 작성 간격을 정하면 대시보드, 교육 환류, 계도 리포트의 문구가 같은 기준으로 바뀝니다.
                            </p>
                        </div>
                        <div className="rounded-2xl border border-sky-200 bg-sky-50 px-4 py-3 text-right">
                            <p className="text-[10px] font-black text-sky-700">현재 운영 기준</p>
                            <p className="mt-1 text-sm font-black text-slate-900">{assessmentCycleCopy.cadenceLabel}</p>
                            <p className="mt-0.5 text-[11px] font-bold text-sky-800">{assessmentCycleCopy.frequencyLabel}</p>
                        </div>
                    </div>

                    <fieldset className="mt-5">
                        <legend className="text-sm font-black text-slate-800">작성 주기 선택</legend>
                        <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-5">
                            {ASSESSMENT_CADENCE_OPTIONS.map((option) => {
                                const isSelected = assessmentCycle.cadence === option.value;
                                return (
                                    <button
                                        key={option.value}
                                        type="button"
                                        aria-pressed={isSelected}
                                        onClick={() => setSettings((prev) => ({
                                            ...prev,
                                            assessmentCycle: normalizeAssessmentCycle({
                                                ...prev.assessmentCycle,
                                                cadence: option.value,
                                            }),
                                        }))}
                                        className={`min-h-[96px] rounded-2xl border px-4 py-3 text-left transition-colors ${
                                            isSelected
                                                ? 'border-sky-500 bg-sky-50 ring-2 ring-sky-200'
                                                : 'border-slate-200 bg-white hover:border-sky-300 hover:bg-sky-50/60'
                                        }`}
                                    >
                                        <span className={`text-sm font-black ${isSelected ? 'text-sky-800' : 'text-slate-800'}`}>{option.label}</span>
                                        <span className="mt-1 block text-[11px] font-semibold leading-4 text-slate-600">{option.description}</span>
                                    </button>
                                );
                            })}
                        </div>
                    </fieldset>

                    <div className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-2">
                        <label className="block text-sm font-bold text-slate-700">
                            현장에서 사용하는 기록지 명칭
                            <input
                                type="text"
                                maxLength={40}
                                value={assessmentCycle.recordLabel}
                                onChange={(event) => setSettings((prev) => ({
                                    ...prev,
                                    assessmentCycle: normalizeAssessmentCycle({
                                        ...prev.assessmentCycle,
                                        recordLabel: event.target.value,
                                    }),
                                }))}
                                className="mt-2 w-full rounded-xl border border-slate-200 bg-slate-50 p-3"
                                placeholder="예: 위험성평가 기록지"
                            />
                        </label>

                        {assessmentCycle.cadence === 'weekly' && (
                            <label className="block text-sm font-bold text-slate-700">
                                주간 작성·검토 기준 요일
                                <select
                                    value={assessmentCycle.weeklyDueDay}
                                    onChange={(event) => setSettings((prev) => ({
                                        ...prev,
                                        assessmentCycle: normalizeAssessmentCycle({
                                            ...prev.assessmentCycle,
                                            weeklyDueDay: Number(event.target.value),
                                        }),
                                    }))}
                                    className="mt-2 w-full rounded-xl border border-slate-200 bg-slate-50 p-3"
                                >
                                    {['일요일', '월요일', '화요일', '수요일', '목요일', '금요일', '토요일'].map((label, index) => (
                                        <option key={label} value={index}>{label}</option>
                                    ))}
                                </select>
                            </label>
                        )}

                        {assessmentCycle.cadence === 'monthly' && (
                            <label className="block text-sm font-bold text-slate-700">
                                월간 작성·검토 기준일
                                <select
                                    value={assessmentCycle.monthlyDueDay}
                                    onChange={(event) => setSettings((prev) => ({
                                        ...prev,
                                        assessmentCycle: normalizeAssessmentCycle({
                                            ...prev.assessmentCycle,
                                            monthlyDueDay: Number(event.target.value),
                                        }),
                                    }))}
                                    className="mt-2 w-full rounded-xl border border-slate-200 bg-slate-50 p-3"
                                >
                                    {Array.from({ length: 28 }, (_, index) => index + 1).map((day) => (
                                        <option key={day} value={day}>매월 {day}일</option>
                                    ))}
                                </select>
                            </label>
                        )}

                        {(assessmentCycle.cadence === 'biweekly' || assessmentCycle.cadence === 'custom') && (
                            <label className="block text-sm font-bold text-slate-700">
                                주기 계산 기준일
                                <input
                                    type="date"
                                    value={assessmentCycle.anchorDate}
                                    onChange={(event) => setSettings((prev) => ({
                                        ...prev,
                                        assessmentCycle: normalizeAssessmentCycle({
                                            ...prev.assessmentCycle,
                                            anchorDate: event.target.value,
                                        }),
                                    }))}
                                    className="mt-2 w-full rounded-xl border border-slate-200 bg-slate-50 p-3"
                                />
                            </label>
                        )}

                        {assessmentCycle.cadence === 'custom' && (
                            <label className="block text-sm font-bold text-slate-700">
                                맞춤 작성 간격
                                <span className="mt-2 flex items-center gap-2">
                                    <input
                                        type="number"
                                        min={1}
                                        max={365}
                                        value={assessmentCycle.customIntervalDays}
                                        onChange={(event) => setSettings((prev) => ({
                                            ...prev,
                                            assessmentCycle: normalizeAssessmentCycle({
                                                ...prev.assessmentCycle,
                                                customIntervalDays: Number(event.target.value),
                                            }),
                                        }))}
                                        className="w-full rounded-xl border border-slate-200 bg-slate-50 p-3"
                                    />
                                    <span className="shrink-0 text-sm font-black text-slate-600">일마다</span>
                                </span>
                            </label>
                        )}
                    </div>

                    <div className="mt-5 rounded-2xl border border-emerald-200 bg-emerald-50/80 px-4 py-4">
                        <p className="text-[10px] font-black uppercase tracking-[0.16em] text-emerald-700">화면 문구 미리보기</p>
                        <p className="mt-2 text-sm font-black text-emerald-950">{assessmentCycleCopy.scheduleDescription}</p>
                        <div className="mt-3 flex flex-wrap gap-2 text-[11px] font-bold text-emerald-800">
                            <span className="rounded-full bg-white px-3 py-1">{assessmentCycleCopy.reportLabel}</span>
                            <span className="rounded-full bg-white px-3 py-1">{assessmentCycleCopy.trackingLabel}</span>
                            <span className="rounded-full bg-white px-3 py-1">{assessmentCycleCopy.educationReturnLabel}</span>
                        </div>
                        <p className="mt-3 text-[11px] font-semibold leading-5 text-emerald-800">
                            주기를 바꾸면 현장 시간 기준으로 저장한 날짜부터 새 기준을 적용합니다. 이전 기록은 당시 사용한 주기 이력으로 보존해 과거 추세가 다시 분류되지 않습니다.
                        </p>
                    </div>
                </section>

                <div data-psi-settings-panel="true" hidden={isSettingsPanelHidden('site')} className="bg-white p-5 sm:p-8 rounded-3xl shadow-xl border border-slate-200 lg:col-span-2">
                    <h3 className="text-lg sm:text-xl font-bold text-slate-900 mb-5 sm:mb-6">{isDeveloperExperience ? '4단계' : '3단계'}: 공종 및 팀 구성</h3>
                    <textarea value={jobFieldInput} onChange={(e) => setJobFieldInput(e.target.value)} className="w-full p-4 bg-slate-50 border border-slate-200 rounded-xl h-32" placeholder="시스템, 철근, 형틀, 전기..." />
                    <div className="text-xs text-slate-500 dark:text-slate-300 mt-2">감지된 공종: <span className="font-bold text-emerald-700 dark:text-emerald-300">{jobFieldInput.split(',').filter((s) => s.trim()).length}개</span></div>
                </div>

                <div data-psi-settings-panel="true" hidden={isSettingsPanelHidden('policy')} className="bg-white p-5 sm:p-8 rounded-3xl shadow-xl border border-violet-200 dark:border-violet-700/60 dark:bg-slate-900/90 lg:col-span-2">
                    <div className="mb-5 sm:mb-6 flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                        <div>
                            <p className="text-[10px] font-black uppercase tracking-[0.16em] text-violet-700 dark:text-violet-300">Competency Weight</p>
                            <h3 className="mt-1 text-lg sm:text-xl font-bold text-slate-900 dark:text-white">개인 안전역량 가중치 설정</h3>
                            <p className="mt-1 text-xs font-semibold leading-5 text-slate-600 dark:text-slate-300">
                                W1~W5는 개인 안전역량 점수의 비중이고, W6은 반복지적 감점 배율입니다. 회사 규칙이나 현장 중점사항에 맞춰 조정할 수 있습니다.
                            </p>
                        </div>
                        <div className={`rounded-2xl border px-4 py-3 text-xs font-black ${weightSum >= 0.95 && weightSum <= 1.05 ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-700/60 dark:bg-emerald-950/60 dark:text-emerald-200' : 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-700/60 dark:bg-amber-950/60 dark:text-amber-200'}`}>
                            W1~W5 합계 {weightSum.toFixed(2)} / W6 {repeatViolationMultiplier.toFixed(1)}배
                        </div>
                    </div>
                    <InterpretationCardGrid
                        items={policyInterpretationCards}
                        className="grid grid-cols-1 xl:grid-cols-3 gap-3 mb-5"
                        cardClassName="rounded-2xl border p-4"
                    />

                    <div className="mb-5 grid grid-cols-1 gap-2 md:grid-cols-4">
                        {COMPETENCY_WEIGHT_PRESETS.map((preset) => (
                            <button
                                key={preset.id}
                                type="button"
                                onClick={() => applyWeightPreset(preset.id)}
                                className="min-h-[72px] rounded-2xl border border-violet-200 bg-violet-50/60 px-4 py-3 text-left transition-colors hover:bg-violet-100 dark:border-violet-500/40 dark:bg-violet-950/50 dark:hover:bg-violet-900/60"
                            >
                                <p className="text-sm font-black text-violet-900 dark:text-violet-100">{preset.label}</p>
                                <p className="mt-1 text-[11px] font-semibold leading-4 text-violet-700 dark:text-violet-200">{preset.description}</p>
                            </button>
                        ))}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                        {COMPETENCY_WEIGHT_FIELDS.map((field) => {
                            const value = Number(resolvedCompetencyWeights[field.key] ?? field.defaultValue);
                            const isPenalty = field.role === 'penalty-multiplier';
                            return (
                                <div key={field.key} className={`rounded-2xl border p-3 ${isPenalty ? 'border-rose-200 bg-rose-50/60 dark:border-rose-500/40 dark:bg-rose-950/50' : 'border-slate-200 bg-slate-50 dark:border-slate-700 dark:bg-slate-800/75'}`}>
                                    <div className="mb-2 flex items-start justify-between gap-2">
                                        <label className="block text-xs font-black text-slate-800 dark:text-slate-100">
                                            <span className={`mr-1 rounded-md px-1.5 py-0.5 text-[10px] ${isPenalty ? 'bg-rose-100 text-rose-800 dark:bg-rose-900/80 dark:text-rose-200' : 'bg-violet-100 text-violet-800 dark:bg-violet-900/80 dark:text-violet-200'}`}>{field.code}</span>
                                            {field.label}
                                        </label>
                                        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-black ${isPenalty ? 'bg-rose-100 text-rose-800 dark:bg-rose-900/80 dark:text-rose-200' : 'bg-white text-slate-700 border border-slate-200 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200'}`}>
                                            {isPenalty ? '감점 배율' : '점수 비중'}
                                        </span>
                                    </div>
                                    <input
                                        type="number"
                                        min={0}
                                        max={isPenalty ? 3 : 1}
                                        step={field.step}
                                        value={value}
                                        onChange={(e) => updateWeights({ [field.key]: Number(e.target.value) } as Partial<NonNullable<AppSettings['competencyWeights']>>)}
                                        className="w-full rounded-lg border border-slate-200 bg-white p-2.5 text-sm font-bold text-slate-900 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100"
                                    />
                                    <p className="mt-2 text-[11px] font-semibold leading-4 text-slate-600 dark:text-slate-300">{field.help}</p>
                                </div>
                            );
                        })}
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-3">
                        <div>
                            <label className="block text-xs font-bold text-slate-600 dark:text-slate-300 mb-1">가중치 버전</label>
                            <input type="text" value={resolvedCompetencyWeights.version} onChange={(e) => updateWeights({ version: e.target.value })} className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-lg font-bold text-sm text-slate-900 dark:bg-slate-900 dark:border-slate-600 dark:text-slate-100" />
                        </div>
                        <div className={`text-xs font-bold rounded-lg p-3 border ${weightSum >= 0.95 && weightSum <= 1.05 ? 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-200 dark:border-emerald-700/60' : 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-200 dark:border-amber-700/60'}`}>
                            현재 W1~W5 합계: {weightSum.toFixed(2)} {weightSum >= 0.95 && weightSum <= 1.05 ? '(권장 범위)' : '(권장 범위 이탈)'}<br/>
                            <span className="font-semibold text-slate-600 dark:text-slate-300">산식: W1~W5 가중합 - 반복지적감점 x W6</span>
                        </div>
                    </div>
                </div>

                <div data-psi-settings-panel="true" hidden={isSettingsPanelHidden('policy')} id="settings-policy" className="scroll-mt-24 bg-white p-5 sm:p-8 rounded-3xl shadow-xl border border-amber-200 lg:col-span-2">
                    <h3 className="text-lg sm:text-xl font-bold text-slate-900 mb-4">승인 정책</h3>
                    <label className="inline-flex items-center gap-3 cursor-pointer select-none">
                        <input type="checkbox" checked={!!settings.approvalPolicy?.strictRoleGate} onChange={(e) => setSettings({ ...settings, approvalPolicy: { ...(settings.approvalPolicy || { strictRoleGate: false }), strictRoleGate: e.target.checked } })} className="w-5 h-5 rounded border-slate-300 text-amber-600" />
                        <span className="text-sm font-bold text-slate-700">항상 안전관리자 엄격 기준으로 승인 차단 규칙 적용</span>
                    </label>
                </div>

                <div data-psi-settings-panel="true" hidden={isSettingsPanelHidden('policy')} className="bg-white p-5 sm:p-8 rounded-3xl shadow-xl border border-emerald-200 lg:col-span-2">
                    <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
                        <h3 className="text-lg sm:text-xl font-bold text-slate-900">지원단계 기준</h3>
                        <button
                            type="button"
                            onClick={() => setSettings((prev) => ({
                                ...prev,
                                safetyLevelThresholds: {
                                    advancedMin: 80,
                                    intermediateMin: 60,
                                },
                            }))}
                            className="px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 text-[11px] font-black border border-emerald-200 hover:bg-emerald-100"
                        >
                            기준 복원 (80/60)
                        </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                            <label className="block text-xs font-bold text-slate-500 mb-1">
                                안정 단계 시작점{isDeveloperExperience ? ' (internal advancedMin)' : ''}
                            </label>
                            <input
                                type="number"
                                min={0}
                                max={100}
                                value={settings.safetyLevelThresholds?.advancedMin ?? 80}
                                onChange={(e) => setSettings({
                                    ...settings,
                                    safetyLevelThresholds: {
                                        advancedMin: Number(e.target.value) || 0,
                                        intermediateMin: settings.safetyLevelThresholds?.intermediateMin ?? 60,
                                    },
                                })}
                                className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                            />
                        </div>
                        <div>
                            <label className="block text-xs font-bold text-slate-500 mb-1">
                                확인 단계 시작점{isDeveloperExperience ? ' (internal intermediateMin)' : ''}
                            </label>
                            <input
                                type="number"
                                min={0}
                                max={100}
                                value={settings.safetyLevelThresholds?.intermediateMin ?? 60}
                                onChange={(e) => setSettings({
                                    ...settings,
                                    safetyLevelThresholds: {
                                        advancedMin: settings.safetyLevelThresholds?.advancedMin ?? 80,
                                        intermediateMin: Number(e.target.value) || 0,
                                    },
                                })}
                                className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl font-bold"
                            />
                        </div>
                    </div>
                    <p className="mt-3 text-xs text-slate-500 leading-relaxed">
                        저장 시 자동 보정 규칙: 0~100 범위로 정규화되며, 확인 단계 기준은 안정 단계 기준을 초과할 수 없습니다.
                    </p>
                    <div className="mt-4 bg-slate-50 border border-slate-200 rounded-xl p-3">
                        <p className="text-[11px] font-black text-slate-600 mb-2">실시간 지원단계 예시</p>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs font-bold">
                            <div className="bg-white border border-slate-200 rounded-lg px-3 py-2">68 → {getSafetyLevelDisplayLabel(getPreviewSafetyLevel(68))}</div>
                            <div className="bg-white border border-slate-200 rounded-lg px-3 py-2">69 → {getSafetyLevelDisplayLabel(getPreviewSafetyLevel(69))}</div>
                            <div className="bg-white border border-slate-200 rounded-lg px-3 py-2">92 → {getSafetyLevelDisplayLabel(getPreviewSafetyLevel(92))}</div>
                        </div>
                        <p className="mt-2 text-[11px] text-slate-500">현재 기준: 안정 ≥ {normalizedAdvancedThreshold}, 확인 ≥ {normalizedIntermediateThreshold}, 그 미만 우선지원</p>
                    </div>
                </div>

                {/* OCR 배치 분할 단위 설정 */}
                {isDeveloperExperience && (
                <div data-psi-settings-panel="true" hidden={isSettingsPanelHidden('ops')} id="settings-operations" className="scroll-mt-24 bg-white p-5 sm:p-8 rounded-3xl shadow-xl border border-violet-200 lg:col-span-2">
                    <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                        <div>
                            <h3 className="text-lg sm:text-xl font-bold text-slate-900">문서 일괄 분석 처리 건수</h3>
                            <p className="text-xs text-slate-500 mt-1">전체 재분석 시 한 번에 처리할 최대 건수입니다. 서비스 사용량을 아끼려면 50~100건을 권장합니다.</p>
                        </div>
                        <button
                            type="button"
                            onClick={() => setSettings((prev) => ({ ...prev, batchSplitSize: 50 }))}
                            className="px-3 py-1.5 rounded-lg bg-violet-50 text-violet-700 text-[11px] font-black border border-violet-200 hover:bg-violet-100"
                        >
                            기본값 복원 (50)
                        </button>
                    </div>
                    <div className="flex items-center gap-4">
                        <input
                            type="range"
                            min={10}
                            max={300}
                            step={10}
                            value={settings.batchSplitSize ?? 50}
                            onChange={(e) => setSettings({ ...settings, batchSplitSize: Number(e.target.value) })}
                            className="flex-1 accent-violet-600"
                        />
                        <input
                            type="number"
                            min={10}
                            max={500}
                            step={10}
                            value={settings.batchSplitSize ?? 50}
                            onChange={(e) => setSettings({ ...settings, batchSplitSize: Number(e.target.value) || 50 })}
                            className="w-20 p-2 bg-slate-50 border border-slate-200 rounded-xl font-black text-center text-sm"
                        />
                        <span className="text-sm font-bold text-slate-600 whitespace-nowrap">건 / 회</span>
                    </div>
                    <div className="mt-3 grid grid-cols-3 gap-2 text-center text-[11px]">
                        <div className={`p-2 rounded-lg border ${(settings.batchSplitSize ?? 50) <= 50 ? 'bg-emerald-50 border-emerald-200 text-emerald-700 font-black' : 'border-slate-200 text-slate-500'}`}>
                            10~50건<br/><span className="font-normal">절약 모드</span>
                        </div>
                        <div className={`p-2 rounded-lg border ${(settings.batchSplitSize ?? 50) > 50 && (settings.batchSplitSize ?? 50) <= 150 ? 'bg-violet-50 border-violet-200 text-violet-700 font-black' : 'border-slate-200 text-slate-500'}`}>
                            51~150건<br/><span className="font-normal">균형 모드</span>
                        </div>
                        <div className={`p-2 rounded-lg border ${(settings.batchSplitSize ?? 50) > 150 ? 'bg-amber-50 border-amber-200 text-amber-700 font-black' : 'border-slate-200 text-slate-500'}`}>
                            151건 이상<br/><span className="font-normal">⚠️ 할당량 주의</span>
                        </div>
                    </div>
                </div>
                )}

                {isDeveloperExperience && (
                <div data-psi-settings-panel="true" hidden={isSettingsPanelHidden('ops')} className="bg-white p-5 sm:p-8 rounded-3xl shadow-xl border border-indigo-200 lg:col-span-2">
                    <h3 className="text-lg sm:text-xl font-bold text-slate-900 mb-5">피드백 전송 연동 (Webhook)</h3>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                        <div className="md:col-span-2">
                            <label className="block text-sm font-bold text-slate-600 mb-2">Webhook URL</label>
                            <input
                                type="url"
                                value={settings.feedbackChannel?.webhookUrl || ''}
                                onChange={(e) => setSettings({
                                    ...settings,
                                    feedbackChannel: {
                                        webhookUrl: e.target.value,
                                        timeoutMs: settings.feedbackChannel?.timeoutMs ?? 8000,
                                        includeMetadata: settings.feedbackChannel?.includeMetadata ?? true,
                                    },
                                })}
                                placeholder="https://hooks.slack.com/services/..."
                                className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl"
                            />
                        </div>
                        <div>
                            <label className="block text-sm font-bold text-slate-600 mb-2">타임아웃(ms)</label>
                            <input
                                type="number"
                                min={2000}
                                step={500}
                                value={settings.feedbackChannel?.timeoutMs ?? 8000}
                                onChange={(e) => setSettings({
                                    ...settings,
                                    feedbackChannel: {
                                        webhookUrl: settings.feedbackChannel?.webhookUrl || '',
                                        timeoutMs: Number(e.target.value) || 8000,
                                        includeMetadata: settings.feedbackChannel?.includeMetadata ?? true,
                                    },
                                })}
                                className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl"
                            />
                        </div>
                    </div>
                    <label className="inline-flex items-center gap-3 cursor-pointer select-none mt-4">
                        <input
                            type="checkbox"
                            checked={settings.feedbackChannel?.includeMetadata ?? true}
                            onChange={(e) => setSettings({
                                ...settings,
                                feedbackChannel: {
                                    webhookUrl: settings.feedbackChannel?.webhookUrl || '',
                                    timeoutMs: settings.feedbackChannel?.timeoutMs ?? 8000,
                                    includeMetadata: e.target.checked,
                                },
                            })}
                            className="w-5 h-5 rounded border-slate-300 text-indigo-600"
                        />
                        <span className="text-sm font-bold text-slate-700">전송 시 현장·시간·버전 정보 포함</span>
                    </label>
                    <p className="text-xs text-slate-500 mt-3 leading-relaxed">
                        비워두면 피드백 탭은 미전송 보관 모드로 동작합니다. URL을 입력하면 실제 전송을 시도하고,
                        실패 시 미전송 보관함에 자동 보관됩니다.
                    </p>
                </div>
                )}

                <div data-psi-settings-panel="true" hidden={isSettingsPanelHidden('site')} id="settings-languages" className="scroll-mt-24 bg-white p-5 sm:p-8 rounded-3xl shadow-xl border border-cyan-200 lg:col-span-2">
                    <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                        <h3 className="text-lg sm:text-xl font-bold text-slate-900">
                            {isDeveloperExperience ? 'QR/음성 파일럿 기본 언어 세트' : '교육자료 기본 언어'}
                        </h3>
                        <button
                            type="button"
                            onClick={() => setSettings((prev) => ({ ...prev, trainingLanguagePreset: [...CURRENT_SITE_LANGUAGE_SET] }))}
                            className="px-3 py-1.5 rounded-lg bg-cyan-50 text-cyan-700 text-[11px] font-black border border-cyan-200 hover:bg-cyan-100"
                        >
                            현장 국적 기본값 복원
                        </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                        {TRAINING_LANGUAGE_OPTIONS.map((lang) => {
                            const currentPreset = normalizeTrainingLanguagePreset(settings.trainingLanguagePreset);
                            return (
                                <label key={lang.code} className="flex items-center gap-2 p-2 rounded-lg border border-slate-200 bg-slate-50">
                                    <input
                                        type="checkbox"
                                        checked={currentPreset.includes(lang.code)}
                                        onChange={() => toggleTrainingLanguagePreset(lang.code)}
                                    />
                                    <span className="text-xs font-bold text-slate-700">{lang.label}</span>
                                </label>
                            );
                        })}
                    </div>
                    <p className="mt-3 text-xs text-slate-500 leading-relaxed">
                        여기서 저장한 기본 언어 세트는 교육자료와 근로자 안내의 초기 선택값으로 자동 반영됩니다.
                    </p>
                </div>

                <div data-psi-settings-panel="true" hidden={isSettingsPanelHidden('backup')} id="settings-backup" className="scroll-mt-24 lg:col-span-2">
                    <BackupRestoreCenter
                        workerRecords={workerRecords}
                        safetyCheckRecords={safetyCheckRecords}
                        onImport={onImport}
                        onRollbackRecords={onRollbackRecords}
                        onRestoreSafetyChecks={onRestoreSafetyChecks}
                        onNavigateToPage={onNavigateToPage}
                    />
                </div>

                {isDeveloperExperience && (
                <div data-psi-settings-panel="true" hidden={isSettingsPanelHidden('policy')} className="bg-white p-5 sm:p-8 rounded-3xl shadow-xl border border-slate-200 lg:col-span-2">
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
                        <h3 className="text-lg sm:text-xl font-bold text-slate-900">가중치 버전 변경 이력</h3>
                        <button onClick={handleClearWeightHistory} className="px-3 py-2 text-xs font-bold rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700">이력 초기화</button>
                    </div>
                    {weightHistory.length === 0 ? (
                        <p className="text-sm text-slate-400">저장된 가중치 버전 변경 이력이 없습니다.</p>
                    ) : (
                        <div className="space-y-2 max-h-72 overflow-y-auto custom-scrollbar pr-1">
                            {weightHistory.slice(0, 10).map((entry, idx) => (
                                <div key={`${entry.timestamp}-${idx}`} className="p-3 rounded-xl border border-slate-200 bg-slate-50 text-xs">
                                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                                        <div className="font-black text-slate-700">{entry.previousVersion || 'N/A'} → {entry.nextVersion}</div>
                                        <button onClick={() => handleApplyWeightHistory(entry)} className="w-full sm:w-auto px-2.5 py-1.5 text-[11px] font-black rounded-md bg-indigo-600 text-white hover:bg-indigo-700">이 버전 복원</button>
                                    </div>
                                    <div className="text-slate-500 mt-1">{new Date(entry.timestamp).toLocaleString()}</div>
                                    <div className="text-slate-600 mt-2">W1:{entry.weights?.psychological ?? '-'} / W2:{entry.weights?.jobUnderstanding ?? '-'} / W3:{entry.weights?.riskAssessmentUnderstanding ?? '-'} / W4:{entry.weights?.proficiency ?? '-'} / W5:{entry.weights?.improvementExecution ?? '-'} / W6 감점배율:{entry.weights?.repeatViolationPenalty ?? '-'}</div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
                )}
            </div>

            <div className="flex flex-col-reverse sm:flex-row justify-between items-stretch sm:items-center gap-3 sm:gap-4 mt-6 sm:mt-8 pt-6 sm:pt-8 border-t border-slate-200">
                <div className="flex flex-wrap items-center gap-2">
                    {isDeveloperExperience && (
                        <button onClick={handleResetData} className="w-full sm:w-auto px-6 py-3 text-red-600 font-bold bg-red-50 hover:bg-red-100 rounded-xl transition-colors">데이터 초기화 (Factory Reset)</button>
                    )}
                    {activeSettingsTab !== 'backup' && (
                        <button
                            type="button"
                            onClick={() => setActiveSettingsTab('backup')}
                            className="w-full sm:w-auto rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-3 text-xs sm:text-sm font-black text-indigo-700 transition-colors hover:bg-indigo-100 dark:border-indigo-500/40 dark:bg-indigo-950/40 dark:text-indigo-200"
                        >
                            백업 · 복구 센터 열기
                        </button>
                    )}
                </div>
                <button onClick={handleSave} className="w-full sm:w-auto px-10 py-4 bg-indigo-600 text-white font-black rounded-2xl shadow-xl hover:bg-indigo-700 transition-all">설정 저장 및 적용</button>
            </div>

            {isDeveloperExperience && (
            <div data-psi-settings-panel="true" hidden={isSettingsPanelHidden('ops')} className="bg-white p-5 sm:p-8 rounded-3xl shadow-xl border border-slate-200">
                <div className="flex items-center gap-2 mb-5">
                    <svg className="w-5 h-5 text-indigo-600" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 3l7 4v5c0 5-3.5 7.5-7 9-3.5-1.5-7-4-7-9V7l7-4z" />
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4" />
                    </svg>
                    <h3 className="text-lg sm:text-xl font-bold text-slate-900">시스템 및 특허 정보 (System & Patent Info)</h3>
                </div>

                <dl className="grid grid-cols-1 sm:grid-cols-[180px_1fr] gap-x-4 gap-y-3 text-sm">
                    <dt className="font-bold text-slate-600">시스템명</dt>
                    <dd className="text-slate-800">{PSI_SYSTEM_NAME}</dd>

                    <dt className="font-bold text-slate-600">발명의 명칭</dt>
                    <dd className="text-slate-800">인공지능(AI) 기반 위험성평가 무결성 검증 및 대규모 근로자 안전 관리 자동화 시스템</dd>

                    <dt className="font-bold text-slate-600">출원번호</dt>
                    <dd className="text-slate-800">10-2026-0039151</dd>

                    <dt className="font-bold text-slate-600">출원일자</dt>
                    <dd className="text-slate-800">2026.03.04</dd>

                    <dt className="font-bold text-slate-600">발명자</dt>
                    <dd className="text-slate-800">박성훈</dd>

                    <dt className="font-bold text-slate-600">법적 상태</dt>
                    <dd className="text-slate-800">대한민국 특허청 심사 대기 및 우선권 주장(선출원) 완료</dd>
                </dl>
            </div>
            )}

            {hasUnsavedChanges && (
                <div
                    role="region"
                    aria-label="저장되지 않은 설정 변경 바"
                    className="fixed bottom-[calc(env(safe-area-inset-bottom)+5.25rem)] sm:bottom-5 left-1/2 z-[115] flex w-[calc(100%-2rem)] max-w-xl -translate-x-1/2 flex-wrap items-center justify-between gap-3 rounded-2xl border border-indigo-200/80 bg-white/92 px-4 py-3 shadow-2xl backdrop-blur-md dark:border-indigo-700/60 dark:bg-slate-900/92"
                >
                    <div className="flex items-center gap-2 text-xs sm:text-sm font-black text-slate-800 dark:text-slate-100">
                        <span className="h-2.5 w-2.5 rounded-full bg-amber-500 animate-pulse" aria-hidden="true" />
                        <span>저장되지 않은 설정 변경사항이 있습니다</span>
                    </div>
                    <div className="flex items-center gap-2">
                        <button
                            type="button"
                            onClick={handleDiscardUnsavedChanges}
                            className="rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-black text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                        >
                            되돌리기
                        </button>
                        <button
                            type="button"
                            onClick={handleSave}
                            className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-black text-white shadow-sm hover:bg-indigo-700"
                        >
                            ✓ 설정 저장 및 적용
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
};

export default Settings;
