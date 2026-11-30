import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    BACKDROP_SKINS,
    BACKDROP_SKIN_STORAGE_KEY,
    COMPANY_DEFAULT_BACKDROP_SCOPE,
    DEFAULT_BACKDROP_SKIN,
    HQ_BACKDROP_CONFIG_STORAGE_KEY,
    canManageSiteBackdrops,
    getStoredBackdropSkin,
    readHqBackdropConfig,
    removeHqBackdropAsset,
    resolveEffectiveBackdropState,
    saveHqBackdropAsset,
    setBackdropSkin,
    setHqFieldBackdropLock,
    updateHqBackdropVeil,
} from '../utils/backdropSkinUtils';

const createMockStorage = (options?: { throwOnSet?: boolean }) => {
    const store = new Map<string, string>();
    return {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => {
            if (options?.throwOnSet) {
                throw new DOMException('QuotaExceededError');
            }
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

describe('PSI Backdrop Skin System & HQ Per-Site Governance', () => {
    let storage: ReturnType<typeof createMockStorage>;

    beforeEach(() => {
        storage = createMockStorage();
        vi.stubGlobal('localStorage', storage);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('defaults to blueprint skin when unset or corrupted and exposes 5 ordered architectural skins', () => {
        expect(DEFAULT_BACKDROP_SKIN).toBe('blueprint');
        expect(getStoredBackdropSkin()).toBe('blueprint');

        storage.setItem(BACKDROP_SKIN_STORAGE_KEY, 'unknown-skin');
        expect(getStoredBackdropSkin()).toBe('blueprint');

        expect(BACKDROP_SKINS.map((s) => s.id)).toEqual([
            'blueprint',
            'porcelain',
            'champagne',
            'aurora',
            'minimal',
        ]);
        expect(BACKDROP_SKINS[0].badge).toBe('기본');
    });

    it('restricts building/site backdrop mutations strictly to HQ authority', () => {
        expect(canManageSiteBackdrops('hq')).toBe(true);
        expect(canManageSiteBackdrops('field')).toBe(false);

        const fieldUpload = saveHqBackdropAsset({
            authority: 'field',
            scopeId: COMPANY_DEFAULT_BACKDROP_SCOPE,
            scopeLabel: '전사 기본 사옥',
            dataUrl: 'data:image/jpeg;base64,AAAA',
            fileName: 'hq.jpg',
        });
        expect(fieldUpload.ok).toBe(false);
        expect(fieldUpload.error).toContain('본사 권한');
        expect(readHqBackdropConfig().companyDefault).toBeNull();

        const hqUpload = saveHqBackdropAsset({
            authority: 'hq',
            scopeId: COMPANY_DEFAULT_BACKDROP_SCOPE,
            scopeLabel: '전사 기본 사옥',
            dataUrl: 'data:image/jpeg;base64,HQDATA',
            fileName: 'hq.jpg',
            veilStrength: 'medium',
        });
        expect(hqUpload.ok).toBe(true);
        expect(hqUpload.config.companyDefault?.fileName).toBe('hq.jpg');

        const fieldVeil = updateHqBackdropVeil({
            authority: 'field',
            scopeId: COMPANY_DEFAULT_BACKDROP_SCOPE,
            veilStrength: 'strong',
        });
        expect(fieldVeil.ok).toBe(false);

        const fieldDelete = removeHqBackdropAsset({
            authority: 'field',
            scopeId: COMPANY_DEFAULT_BACKDROP_SCOPE,
        });
        expect(fieldDelete.ok).toBe(false);

        const fieldLock = setHqFieldBackdropLock({
            authority: 'field',
            locked: true,
        });
        expect(fieldLock.ok).toBe(false);
    });

    it('resolves site override first, then company default, and falls back to blueprint when no photo exists', () => {
        const missingCustom = resolveEffectiveBackdropState({
            storedSkin: 'custom-photo',
            authority: 'hq',
            activeSiteId: 'SITE-01-SUBRC',
        });
        expect(missingCustom.effectiveSkin).toBe('blueprint');
        expect(missingCustom.photoSource).toBe('none');

        saveHqBackdropAsset({
            authority: 'hq',
            scopeId: COMPANY_DEFAULT_BACKDROP_SCOPE,
            scopeLabel: '전사 기본 사옥',
            dataUrl: 'data:image/jpeg;base64,COMPANY',
            fileName: 'company.jpg',
        });
        saveHqBackdropAsset({
            authority: 'hq',
            scopeId: 'SITE-01-SUBRC',
            scopeLabel: '제1현장 · 지하2층',
            dataUrl: 'data:image/jpeg;base64,SITE01',
            fileName: 'site01.jpg',
            veilStrength: 'strong',
        });

        const site01 = resolveEffectiveBackdropState({
            storedSkin: 'custom-photo',
            authority: 'hq',
            activeSiteId: 'SITE-01-SUBRC',
        });
        expect(site01.effectiveSkin).toBe('custom-photo');
        expect(site01.photoSource).toBe('site');
        expect(site01.photoAsset?.fileName).toBe('site01.jpg');
        expect(site01.photoAsset?.veilStrength).toBe('strong');

        const site02Fallback = resolveEffectiveBackdropState({
            storedSkin: 'custom-photo',
            authority: 'hq',
            activeSiteId: 'SITE-02-GANGFORM',
        });
        expect(site02Fallback.effectiveSkin).toBe('custom-photo');
        expect(site02Fallback.photoSource).toBe('company');
        expect(site02Fallback.photoAsset?.fileName).toBe('company.jpg');

        removeHqBackdropAsset({ authority: 'hq', scopeId: COMPANY_DEFAULT_BACKDROP_SCOPE });
        const companyViewLatestSite = resolveEffectiveBackdropState({
            storedSkin: 'custom-photo',
            authority: 'hq',
            activeSiteId: '',
        });
        expect(companyViewLatestSite.effectiveSkin).toBe('custom-photo');
        expect(companyViewLatestSite.photoSource).toBe('site');
        expect(companyViewLatestSite.photoAsset?.fileName).toBe('site01.jpg');
    });

    it('enforces HQ field backdrop lock when enabled and allows local skins once unlocked', () => {
        saveHqBackdropAsset({
            authority: 'hq',
            scopeId: 'SITE-01-SUBRC',
            scopeLabel: '제1현장',
            dataUrl: 'data:image/jpeg;base64,SITE01',
            fileName: 'site01.jpg',
        });
        setHqFieldBackdropLock({ authority: 'hq', locked: true });

        const lockedState = resolveEffectiveBackdropState({
            storedSkin: 'minimal',
            authority: 'field',
            activeSiteId: 'SITE-01-SUBRC',
        });
        expect(lockedState.effectiveSkin).toBe('custom-photo');
        expect(lockedState.lockedByHq).toBe(true);

        const rejectedChange = setBackdropSkin('aurora', {
            authority: 'field',
            activeSiteId: 'SITE-01-SUBRC',
        });
        expect(rejectedChange.ok).toBe(false);
        expect(rejectedChange.skin).toBe('custom-photo');

        setHqFieldBackdropLock({ authority: 'hq', locked: false });
        const allowedChange = setBackdropSkin('champagne', {
            authority: 'field',
            activeSiteId: 'SITE-01-SUBRC',
        });
        expect(allowedChange.ok).toBe(true);
        expect(allowedChange.skin).toBe('champagne');
        expect(storage.getItem(BACKDROP_SKIN_STORAGE_KEY)).toBe('champagne');
    });

    it('returns a friendly error without throwing when localStorage quota is exceeded', () => {
        vi.stubGlobal('localStorage', createMockStorage({ throwOnSet: true }));
        const result = saveHqBackdropAsset({
            authority: 'hq',
            scopeId: COMPANY_DEFAULT_BACKDROP_SCOPE,
            scopeLabel: '전사 기본 사옥',
            dataUrl: 'data:image/jpeg;base64,HUGE',
            fileName: 'huge.jpg',
        });
        expect(result.ok).toBe(false);
        expect(result.error).toContain('저장 용량');
        expect(storage.getItem(HQ_BACKDROP_CONFIG_STORAGE_KEY)).toBeNull();
    });
});
