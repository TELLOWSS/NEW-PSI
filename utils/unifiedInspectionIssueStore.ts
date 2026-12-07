import { persistSiteIssueList, readSiteIssueList, SITE_ISSUES_STORAGE_KEY, SITE_ISSUES_UPDATED_EVENT } from './siteIssueStorage';
import { LOCAL_RECORDS_CHANGED } from './checkedLocalPersistence';
import type { SiteWeatherSnapshot } from './siteWeatherService';

export type UnifiedIssueSource = 'photo-inspector' | 'general-contractor' | 'external' | 'self';
export type UnifiedIssueStatus = '검토 필요' | '조치 중' | '조치 완료';

export interface UnifiedInspectionIssue {
    id: string;
    date: string;
    time: string;
    location: string;
    type: string;
    description: string;
    actionRequired: string;
    status: UnifiedIssueStatus;
    image?: string;
    afterImage?: string;
    responsiblePerson: string;
    riskLevel?: 'High' | 'Medium' | 'Low';
    source?: UnifiedIssueSource;
    externalAuthority?: string;
    dueDate?: string;
    resolutionNote?: string;
    linkedInspectionId?: string;
    siteRegionLabel?: string;
    weatherSnapshot?: SiteWeatherSnapshot;
    createdAt?: string;
    updatedAt?: string;
}

export interface LegacySiteViolationRecord {
    id: string;
    issueDate?: string;
    source?: string;
    externalAuthority?: string;
    category?: string;
    description?: string;
    severity?: '경미' | '보통' | '중대';
    dueDate?: string;
    responsibleTeam?: string;
    status?: 'open' | 'in-progress' | 'resolved';
    resolutionNote?: string;
    photo?: string;
    createdAt?: string;
}

export const LEGACY_SITE_VIOLATIONS_KEY = 'psi_site_violations_v1';

export const UNIFIED_ISSUE_SOURCE_LABELS: Record<UnifiedIssueSource, { label: string; shortLabel: string; badgeClass: string }> = {
    'photo-inspector': {
        label: '사진점검 연계',
        shortLabel: '사진점검',
        badgeClass: 'bg-sky-100 text-sky-800 border border-sky-200 dark:bg-sky-500/20 dark:text-sky-200 dark:border-sky-400/30',
    },
    'general-contractor': {
        label: '원청·발주처 지적',
        shortLabel: '원청·발주처',
        badgeClass: 'bg-amber-100 text-amber-800 border border-amber-200 dark:bg-amber-500/20 dark:text-amber-200 dark:border-amber-400/30',
    },
    external: {
        label: '외부감찰(감독)',
        shortLabel: '외부감찰',
        badgeClass: 'bg-rose-100 text-rose-800 border border-rose-200 dark:bg-rose-500/20 dark:text-rose-200 dark:border-rose-400/30',
    },
    self: {
        label: '자체 순회점검',
        shortLabel: '자체점검',
        badgeClass: 'bg-slate-100 text-slate-700 border border-slate-200 dark:bg-slate-700/60 dark:text-slate-200 dark:border-slate-600',
    },
};

export const normalizeIssueImageSrc = (raw?: string): string | undefined => {
    const trimmed = String(raw || '').trim();
    if (!trimmed) return undefined;
    if (trimmed.startsWith('data:image/') || trimmed.startsWith('blob:') || trimmed.startsWith('http')) {
        return trimmed;
    }
    return `data:image/jpeg;base64,${trimmed}`;
};

const normalizeSource = (raw?: string): UnifiedIssueSource => {
    if (raw === 'photo-inspector' || raw === 'general-contractor' || raw === 'external' || raw === 'self') {
        return raw;
    }
    return 'self';
};

const mapLegacyStatus = (status?: LegacySiteViolationRecord['status']): UnifiedIssueStatus => {
    if (status === 'resolved') return '조치 완료';
    if (status === 'in-progress') return '조치 중';
    return '검토 필요';
};

const mapLegacySeverity = (severity?: LegacySiteViolationRecord['severity']): 'High' | 'Medium' | 'Low' => {
    if (severity === '중대') return 'High';
    if (severity === '경미') return 'Low';
    return 'Medium';
};

export function mergeLegacyViolationsIntoIssues(
    primaryIssues: readonly UnifiedInspectionIssue[],
    legacyViolations: readonly LegacySiteViolationRecord[],
): { items: UnifiedInspectionIssue[]; migratedCount: number } {
    const seenIds = new Set<string>();
    const normalizedPrimary: UnifiedInspectionIssue[] = primaryIssues.map((item) => {
        seenIds.add(item.id);
        return {
            ...item,
            source: normalizeSource(item.source),
            riskLevel: item.riskLevel || 'Medium',
        };
    });

    let migratedCount = 0;
    const migrated: UnifiedInspectionIssue[] = [];
    for (const v of legacyViolations) {
        if (!v || typeof v.id !== 'string' || seenIds.has(v.id)) continue;
        seenIds.add(v.id);
        migratedCount += 1;
        const source = normalizeSource(v.source);
        migrated.push({
            id: v.id,
            date: v.issueDate || (v.createdAt ? v.createdAt.slice(0, 10) : new Date().toISOString().slice(0, 10)),
            time: v.createdAt && v.createdAt.length >= 16 ? v.createdAt.slice(11, 16) : '09:00',
            location: v.externalAuthority ? `${v.externalAuthority} · ${v.category || '현장 구간'}` : v.category || '현장 전반',
            type: v.category || '현장 지적',
            description: v.description || '',
            actionRequired: v.resolutionNote || (v.dueDate ? `기한 ${v.dueDate} 내 시정 조치` : '현장 시정 및 사진 증빙 필요'),
            status: mapLegacyStatus(v.status),
            image: v.photo || undefined,
            responsiblePerson: v.responsibleTeam || '현장 안전담당',
            riskLevel: mapLegacySeverity(v.severity),
            source,
            externalAuthority: v.externalAuthority || '',
            dueDate: v.dueDate || '',
            resolutionNote: v.resolutionNote || '',
            createdAt: v.createdAt || new Date().toISOString(),
        });
    }

    return {
        items: [...normalizedPrimary, ...migrated],
        migratedCount,
    };
}

export function readUnifiedInspectionIssues(): {
    items: UnifiedInspectionIssue[];
    safe: boolean;
    warning: string;
    migratedLegacyCount: number;
} {
    if (typeof window === 'undefined' || !window.localStorage) {
        return { items: [], safe: true, warning: '', migratedLegacyCount: 0 };
    }

    const primary = readSiteIssueList<UnifiedInspectionIssue>(() =>
        window.localStorage.getItem(SITE_ISSUES_STORAGE_KEY),
    );
    let legacyList: LegacySiteViolationRecord[] = [];
    try {
        const rawLegacy = window.localStorage.getItem(LEGACY_SITE_VIOLATIONS_KEY);
        if (rawLegacy) {
            const parsed = JSON.parse(rawLegacy);
            if (Array.isArray(parsed)) {
                legacyList = parsed;
            }
        }
    } catch {
        // Ignore corrupted legacy store
    }

    const merged = mergeLegacyViolationsIntoIssues(primary.items, legacyList);
    return {
        items: merged.items,
        safe: primary.safe,
        warning: primary.warning,
        migratedLegacyCount: merged.migratedCount,
    };
}

export function persistUnifiedInspectionIssues(
    items: readonly UnifiedInspectionIssue[],
): { ok: boolean; warning: string } {
    if (typeof window === 'undefined' || !window.localStorage) {
        return { ok: false, warning: '브라우저 저장소를 사용할 수 없습니다.' };
    }

    const saved = persistSiteIssueList(items, (text) =>
        window.localStorage.setItem(SITE_ISSUES_STORAGE_KEY, text),
    );

    if (saved.ok) {
        try {
            if (window.localStorage.getItem(LEGACY_SITE_VIOLATIONS_KEY) !== null) {
                window.localStorage.removeItem(LEGACY_SITE_VIOLATIONS_KEY);
            }
        } catch {
            // Ignore cleanup errors
        }
        window.dispatchEvent(new Event(LOCAL_RECORDS_CHANGED));
    }
    return saved;
}

export function publishPhotoInspectionToUnifiedIssues(draft: {
    location?: string;
    type?: string;
    description: string;
    actionRequired?: string;
    riskLevel?: 'High' | 'Medium' | 'Low';
    responsiblePerson?: string;
    imageBase64?: string;
    inspectionId?: string;
    now?: Date;
}): { ok: boolean; issue?: UnifiedInspectionIssue; warning?: string } {
    if (draft.riskLevel !== 'High' && draft.riskLevel !== 'Medium' && draft.riskLevel !== 'Low') {
        return { ok: false, warning: '관리자가 확인한 위험등급을 선택해 주세요.' };
    }
    const store = readUnifiedInspectionIssues();
    if (!store.safe) {
        return { ok: false, warning: store.warning || '기존 대장 데이터를 확인할 수 없어 저장을 중단했습니다.' };
    }

    const now = draft.now || new Date();
    const issue: UnifiedInspectionIssue = {
        id: typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
            ? crypto.randomUUID()
            : `photo-${Date.now().toString(36)}`,
        date: now.toISOString().slice(0, 10),
        time: now.toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' }),
        location: String(draft.location || '').trim() || '사진점검 현장 구간',
        type: String(draft.type || '').trim() || '사진점검 지적',
        description: String(draft.description || '').trim() || '사진점검 결과 시정 요청',
        actionRequired: String(draft.actionRequired || '').trim() || '현장 시정 조치 및 완료 사진 등록 필요',
        status: '검토 필요',
        responsiblePerson: String(draft.responsiblePerson || '').trim() || '현장 안전담당',
        riskLevel: draft.riskLevel,
        source: 'photo-inspector',
        image: draft.imageBase64 || undefined,
        linkedInspectionId: draft.inspectionId,
        createdAt: now.toISOString(),
        updatedAt: now.toISOString(),
    };

    const next = [issue, ...store.items];
    const res = persistUnifiedInspectionIssues(next);
    if (!res.ok) {
        return { ok: false, warning: res.warning };
    }
    window.dispatchEvent(new Event(SITE_ISSUES_UPDATED_EVENT));
    return { ok: true, issue };
}

export function summarizeUnifiedInspectionIssues(items: readonly UnifiedInspectionIssue[]): {
    total: number;
    openCount: number;
    inProgressCount: number;
    resolvedCount: number;
    pendingTotal: number;
    criticalOpenCount: number;
    bySource: Record<UnifiedIssueSource, number>;
} {
    const bySource: Record<UnifiedIssueSource, number> = {
        'photo-inspector': 0,
        'general-contractor': 0,
        external: 0,
        self: 0,
    };

    let openCount = 0;
    let inProgressCount = 0;
    let resolvedCount = 0;
    let criticalOpenCount = 0;

    for (const item of items) {
        const src = normalizeSource(item.source);
        bySource[src] += 1;
        if (item.status === '조치 완료') {
            resolvedCount += 1;
        } else if (item.status === '조치 중') {
            inProgressCount += 1;
            if (item.riskLevel === 'High') criticalOpenCount += 1;
        } else {
            openCount += 1;
            if (item.riskLevel === 'High') criticalOpenCount += 1;
        }
    }

    return {
        total: items.length,
        openCount,
        inProgressCount,
        resolvedCount,
        pendingTotal: openCount + inProgressCount,
        criticalOpenCount,
        bySource,
    };
}
