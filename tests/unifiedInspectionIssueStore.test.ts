import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SITE_ISSUES_STORAGE_KEY } from '../utils/siteIssueStorage';
import {
    LEGACY_SITE_VIOLATIONS_KEY,
    mergeLegacyViolationsIntoIssues,
    normalizeIssueImageSrc,
    persistUnifiedInspectionIssues,
    publishPhotoInspectionToUnifiedIssues,
    readUnifiedInspectionIssues,
    summarizeUnifiedInspectionIssues,
} from '../utils/unifiedInspectionIssueStore';

const createMemoryStorage = () => {
    const store = new Map<string, string>();
    return {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => {
            store.set(key, String(value));
        },
        removeItem: (key: string) => {
            store.delete(key);
        },
        clear: () => {
            store.clear();
        },
    };
};

describe('Unified Inspection Issue Register & Photo Bridge', () => {
    let storage: ReturnType<typeof createMemoryStorage>;

    beforeEach(() => {
        storage = createMemoryStorage();
        vi.stubGlobal('window', {
            localStorage: storage,
            dispatchEvent: vi.fn(),
        });
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('merges legacy psi_site_violations_v1 into canonical issues without duplicates', () => {
        const result = mergeLegacyViolationsIntoIssues(
            [
                {
                    id: 'issue-1',
                    date: '2026-12-01',
                    time: '09:00',
                    location: '103동 5층',
                    type: '추락 위험',
                    description: '난간 보강 필요',
                    actionRequired: '즉시 설치',
                    status: '검토 필요',
                    responsiblePerson: '안전팀',
                    riskLevel: 'High',
                    source: 'general-contractor',
                },
            ],
            [
                {
                    id: 'issue-1',
                    source: 'external',
                    description: 'duplicate should be skipped',
                    status: 'open',
                },
                {
                    id: 'legacy-2',
                    issueDate: '2026-11-30',
                    source: 'external',
                    externalAuthority: '고용노동부',
                    category: '개구부 덮개',
                    description: '덮개 고정 볼트 미체결',
                    severity: '중대',
                    dueDate: '2026-12-02',
                    responsibleTeam: '형틀팀',
                    status: 'in-progress',
                    createdAt: '2026-11-30T10:20:00Z',
                },
            ],
        );

        expect(result.migratedCount).toBe(1);
        expect(result.items).toHaveLength(2);
        const migrated = result.items[1];
        expect(migrated.source).toBe('external');
        expect(migrated.status).toBe('조치 중');
        expect(migrated.riskLevel).toBe('High');
        expect(migrated.dueDate).toBe('2026-12-02');
    });

    it('persists unified issues and clears absorbed legacy violations key safely', () => {
        storage.setItem(
            LEGACY_SITE_VIOLATIONS_KEY,
            JSON.stringify([
                {
                    id: 'legacy-v1',
                    source: 'self',
                    category: '자재 적재',
                    description: '통로 확보 필요',
                    severity: '보통',
                    status: 'open',
                },
            ]),
        );

        const loaded = readUnifiedInspectionIssues();
        expect(loaded.safe).toBe(true);
        expect(loaded.migratedLegacyCount).toBe(1);
        expect(loaded.items).toHaveLength(1);

        const persisted = persistUnifiedInspectionIssues(loaded.items);
        expect(persisted.ok).toBe(true);
        expect(storage.getItem(SITE_ISSUES_STORAGE_KEY)).not.toBeNull();
        expect(storage.getItem(LEGACY_SITE_VIOLATIONS_KEY)).toBeNull();
    });

    it('refuses a photo handoff without a manager grade, without creating a local entry', () => {
        expect(publishPhotoInspectionToUnifiedIssues({description:'합성 현장 확인'}).ok).toBe(false);
        expect(readUnifiedInspectionIssues().items).toHaveLength(0);
    });
    it('publishes photo inspection findings directly to unified register and summarizes by source/risk', () => {
        const res = publishPhotoInspectionToUnifiedIssues({
            location: '지하 2층 합벽 구간',
            type: '동바리 가새 미설치',
            description: '시스템동바리 수평연결재 및 가새 체결 누락',
            actionRequired: '타설 전 가새 보강 완료',
            riskLevel: 'High',
            imageBase64: 'QUJDRA==',
            inspectionId: 'insp-01',
            now: new Date('2026-12-01T08:40:00Z'),
        });

        expect(res.ok).toBe(true);
        expect(res.issue?.source).toBe('photo-inspector');
        expect(normalizeIssueImageSrc(res.issue?.image)).toBe('data:image/jpeg;base64,QUJDRA==');
        expect(normalizeIssueImageSrc('data:image/png;base64,XYZ')).toBe('data:image/png;base64,XYZ');

        const reloaded = readUnifiedInspectionIssues().items;
        const summary = summarizeUnifiedInspectionIssues(reloaded);
        expect(summary.total).toBe(1);
        expect(summary.pendingTotal).toBe(1);
        expect(summary.criticalOpenCount).toBe(1);
        expect(summary.bySource['photo-inspector']).toBe(1);
    });
});
