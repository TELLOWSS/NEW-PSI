import type { AppSettings, SafetyCheckRecord } from '../types';
import { ACCIDENT_BIGDATA_UPDATED_EVENT } from './accidentBigData';
import { notifyAssessmentCycleChanged, PSI_APP_SETTINGS_STORAGE_KEY } from './assessmentCycle';
import { PSI_MONTHLY_ARCHIVE_UPDATED_EVENT } from './monthlyArchive';
import { SITE_ISSUES_UPDATED_EVENT } from './siteIssueStorage';

export const PSI_WORKSPACE_SNAPSHOT_VERSION = 'psi-workspace-snapshot/v1' as const;

export const BACKUP_WORKSPACE_STORAGE_KEYS = [
    'psi_site_issues',
    'psi_accident_bigdata_v1',
    'psi_tbm_education_studio_v2',
    'psi_tbm_monthly_education_package_v1',
    'psi_risk_check_sessions_v1',
    'psi_site_violations_v1',
    'psi_safety_cases_v1',
    'psi_monthly_archive_registry_v3',
    'psi_survey_manager_risk_baselines_v1',
    'psi_nexus_site_master_v1',
    'psi_nexus_approved_custom_seeds_v1',
    'psi_nexus_ceo_training_campaigns_v1',
    'psi_nexus_hq_visit_plans_v1',
    'psi_nexus_structural_pipeline_v1',
    'psi_predictive_execution_plan_status_v1',
] as const;

const ALLOWED_WORKSPACE_KEY_SET = new Set<string>(BACKUP_WORKSPACE_STORAGE_KEYS);
const SENSITIVE_KEY_PATTERN = /apiKey|token|secret|password/i;

export interface PsiWorkspaceSnapshot {
    version: typeof PSI_WORKSPACE_SNAPSHOT_VERSION;
    capturedAt: string;
    appSettings?: Omit<AppSettings, 'apiKey'>;
    safetyCheckRecords?: SafetyCheckRecord[];
    operationalStorage?: Record<string, string>;
}

export interface WorkspaceSnapshotSummary {
    hasSettings: boolean;
    safetyCheckCount: number;
    operationalKeyCount: number;
    siteName?: string;
}

const stripSensitiveSettings = (raw: unknown): Omit<AppSettings, 'apiKey'> | undefined => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
    const copy: Record<string, unknown> = { ...(raw as Record<string, unknown>) };
    for (const key of Object.keys(copy)) {
        if (SENSITIVE_KEY_PATTERN.test(key)) {
            delete copy[key];
        }
    }
    return copy as Omit<AppSettings, 'apiKey'>;
};

export const collectWorkspaceSnapshot = (
    safetyCheckRecords: SafetyCheckRecord[] = [],
    now: Date = new Date(),
): PsiWorkspaceSnapshot => {
    let appSettings: Omit<AppSettings, 'apiKey'> | undefined;
    const operationalStorage: Record<string, string> = {};

    if (typeof window !== 'undefined' && window.localStorage) {
        try {
            const rawSettings = window.localStorage.getItem(PSI_APP_SETTINGS_STORAGE_KEY);
            if (rawSettings) {
                appSettings = stripSensitiveSettings(JSON.parse(rawSettings));
            }
        } catch {
            // Skip unreadable settings rather than failing backup export.
        }

        for (const key of BACKUP_WORKSPACE_STORAGE_KEYS) {
            if (SENSITIVE_KEY_PATTERN.test(key)) continue;
            try {
                const value = window.localStorage.getItem(key);
                if (typeof value === 'string' && value.length > 0) {
                    operationalStorage[key] = value;
                }
            } catch {
                // Skip unreadable storage entries.
            }
        }
    }

    const safeSafetyChecks = Array.isArray(safetyCheckRecords)
        ? safetyCheckRecords.filter((item): item is SafetyCheckRecord => Boolean(item && typeof item === 'object' && item.id))
        : [];

    return {
        version: PSI_WORKSPACE_SNAPSHOT_VERSION,
        capturedAt: now.toISOString(),
        ...(appSettings ? { appSettings } : {}),
        ...(safeSafetyChecks.length > 0 ? { safetyCheckRecords: safeSafetyChecks } : {}),
        ...(Object.keys(operationalStorage).length > 0 ? { operationalStorage } : {}),
    };
};

export const isWorkspaceSnapshot = (value: unknown): value is PsiWorkspaceSnapshot => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
    const candidate = value as Record<string, unknown>;
    if (candidate.version !== PSI_WORKSPACE_SNAPSHOT_VERSION) return false;
    if (typeof candidate.capturedAt !== 'string' || !Number.isFinite(Date.parse(candidate.capturedAt))) return false;
    if (candidate.appSettings !== undefined && (!candidate.appSettings || typeof candidate.appSettings !== 'object' || Array.isArray(candidate.appSettings))) {
        return false;
    }
    if (candidate.safetyCheckRecords !== undefined && !Array.isArray(candidate.safetyCheckRecords)) {
        return false;
    }
    if (candidate.operationalStorage !== undefined && (!candidate.operationalStorage || typeof candidate.operationalStorage !== 'object' || Array.isArray(candidate.operationalStorage))) {
        return false;
    }
    return true;
};

export const summarizeWorkspaceSnapshot = (snapshot?: PsiWorkspaceSnapshot | null): WorkspaceSnapshotSummary => {
    if (!snapshot) {
        return {
            hasSettings: false,
            safetyCheckCount: 0,
            operationalKeyCount: 0,
        };
    }
    const operationalKeyCount = snapshot.operationalStorage
        ? Object.keys(snapshot.operationalStorage).filter((key) => ALLOWED_WORKSPACE_KEY_SET.has(key) && !SENSITIVE_KEY_PATTERN.test(key)).length
        : 0;
    const safetyCheckCount = Array.isArray(snapshot.safetyCheckRecords)
        ? snapshot.safetyCheckRecords.filter((item) => Boolean(item && typeof item === 'object' && item.id)).length
        : 0;
    const siteName = typeof snapshot.appSettings?.siteName === 'string' && snapshot.appSettings.siteName.trim()
        ? snapshot.appSettings.siteName.trim()
        : undefined;
    return {
        hasSettings: Boolean(snapshot.appSettings),
        safetyCheckCount,
        operationalKeyCount,
        ...(siteName ? { siteName } : {}),
    };
};

export const restoreWorkspaceSnapshot = (
    snapshot: PsiWorkspaceSnapshot,
    options: { restoreSettings: boolean; restoreOperationalData: boolean },
): { restoredSettings: boolean; restoredKeys: string[] } => {
    if (typeof window === 'undefined' || !window.localStorage) {
        return { restoredSettings: false, restoredKeys: [] };
    }

    let restoredSettings = false;
    const restoredKeys: string[] = [];

    if (options.restoreSettings && snapshot.appSettings) {
        try {
            let preservedApiKey = '';
            const currentRaw = window.localStorage.getItem(PSI_APP_SETTINGS_STORAGE_KEY);
            if (currentRaw) {
                const currentParsed = JSON.parse(currentRaw) as Record<string, unknown>;
                if (typeof currentParsed?.apiKey === 'string') {
                    preservedApiKey = currentParsed.apiKey;
                }
            }
            const cleanIncoming = stripSensitiveSettings(snapshot.appSettings) || {};
            const nextSettings = {
                ...cleanIncoming,
                apiKey: preservedApiKey,
            };
            window.localStorage.setItem(PSI_APP_SETTINGS_STORAGE_KEY, JSON.stringify(nextSettings));
            notifyAssessmentCycleChanged();
            restoredSettings = true;
        } catch {
            // Keep existing settings intact on error.
        }
    }

    if (options.restoreOperationalData && snapshot.operationalStorage) {
        let issuesRestored = false;
        let bigDataRestored = false;
        let monthlyRegistryRestored = false;

        for (const [key, value] of Object.entries(snapshot.operationalStorage)) {
            if (!ALLOWED_WORKSPACE_KEY_SET.has(key) || SENSITIVE_KEY_PATTERN.test(key)) continue;
            if (typeof value !== 'string') continue;
            try {
                window.localStorage.setItem(key, value);
                restoredKeys.push(key);
                if (key === 'psi_site_issues') issuesRestored = true;
                if (key === 'psi_accident_bigdata_v1') bigDataRestored = true;
                if (key === 'psi_monthly_archive_registry_v3') monthlyRegistryRestored = true;
            } catch {
                // Skip keys that fail quota or storage write checks.
            }
        }

        if (issuesRestored) {
            window.dispatchEvent(new CustomEvent(SITE_ISSUES_UPDATED_EVENT));
        }
        if (bigDataRestored) {
            window.dispatchEvent(new CustomEvent(ACCIDENT_BIGDATA_UPDATED_EVENT));
        }
        if (monthlyRegistryRestored) {
            window.dispatchEvent(new Event(PSI_MONTHLY_ARCHIVE_UPDATED_EVENT));
        }
    }

    return { restoredSettings, restoredKeys };
};
