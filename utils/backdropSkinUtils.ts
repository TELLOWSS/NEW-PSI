export type BuiltInBackdropSkinId =
    | 'blueprint'
    | 'porcelain'
    | 'champagne'
    | 'aurora'
    | 'minimal';

export type BackdropSkinId = BuiltInBackdropSkinId | 'custom-photo';
export type BackdropVeilStrength = 'light' | 'medium' | 'strong';
export type BackdropAuthority = 'hq' | 'field';

export interface SiteBackdropAsset {
    scopeId: string;
    scopeLabel: string;
    dataUrl: string;
    fileName: string;
    veilStrength: BackdropVeilStrength;
    byteSize: number;
    updatedAt: string;
    updatedBy: string;
}

export interface HqBackdropGovernanceConfig {
    companyDefault: SiteBackdropAsset | null;
    siteOverrides: Record<string, SiteBackdropAsset>;
    lockFieldToHqPhoto: boolean;
    updatedAt: string;
}

export interface BackdropSkinMeta {
    id: BuiltInBackdropSkinId;
    name: string;
    englishName: string;
    badge?: string;
    description: string;
    moodTag: string;
    lightSwatch: [string, string, string];
    darkSwatch: [string, string, string];
}

export interface EffectiveBackdropState {
    effectiveSkin: BackdropSkinId;
    selectedSkin: BackdropSkinId;
    photoAsset: SiteBackdropAsset | null;
    photoSource: 'site' | 'company' | 'none';
    lockedByHq: boolean;
}

export const DEFAULT_BACKDROP_SKIN: BuiltInBackdropSkinId = 'blueprint';
export const COMPANY_DEFAULT_BACKDROP_SCOPE = '__COMPANY_DEFAULT__';
export const BACKDROP_SKIN_STORAGE_KEY = 'psi_backdrop_skin_v1';
export const HQ_BACKDROP_CONFIG_STORAGE_KEY = 'psi_hq_site_backdrops_v1';
export const ACTIVE_SITE_STORAGE_KEY = 'psi_nexus_active_site_v1';
export const BACKDROP_SKIN_CHANGED_EVENT = 'psi-backdrop-skin-changed';
export const ACTIVE_SITE_CHANGED_EVENT = 'psi-nexus-active-site-updated';

const MAX_RAW_IMAGE_BYTES = 15 * 1024 * 1024;
const PRIMARY_MAX_DIM = 1440;
const PRIMARY_QUALITY = 0.72;
const COMPACT_MAX_DIM = 1080;
const COMPACT_QUALITY = 0.62;
const COMPACT_REENCODE_THRESHOLD_BYTES = 320 * 1024;

export const BACKDROP_SKINS: readonly BackdropSkinMeta[] = [
    {
        id: 'blueprint',
        name: '아키텍처 블루프린트',
        englishName: 'Architectural Blueprint',
        badge: '기본',
        description: '48px 정밀 CAD 제도 그리드와 딥 블루프린트 음영이 유리 질감을 가장 또렷하게 살립니다.',
        moodTag: '정밀 안전설계',
        lightSwatch: ['#f2f6fb', '#dbe5f1', '#1d4ed8'],
        darkSwatch: ['#071222', '#0d1d35', '#60a5fa'],
    },
    {
        id: 'porcelain',
        name: '포슬린 실크',
        englishName: 'Porcelain Silk',
        description: '사선 실버 실크 면광과 순백 도자기 톤의 애플 쇼룸형 미니멀 캔버스입니다.',
        moodTag: '실크 세라믹',
        lightSwatch: ['#f7f9fc', '#e9eff7', '#64748b'],
        darkSwatch: ['#09101c', '#131f33', '#94a3b8'],
    },
    {
        id: 'champagne',
        name: '샴페인 스톤',
        englishName: 'Champagne Architectural Stone',
        description: '따뜻한 트라버틴 스톤과 플루티드 글라스 기둥이 경영진·방어카드 화면과 조화를 이룹니다.',
        moodTag: '이그제큐티브',
        lightSwatch: ['#f7f3ec', '#ebe3d5', '#b45309'],
        darkSwatch: ['#110f0c', '#1e1913', '#f59e0b'],
    },
    {
        id: 'aurora',
        name: '노르딕 오로라',
        englishName: 'Nordic Aura',
        description: '저채도 슬레이트 블루·세이지·엠버가 은은하게 스며드는 차분한 대기 질감입니다.',
        moodTag: '소프트 엠비언트',
        lightSwatch: ['#eef4f7', '#e5efe9', '#0f766e'],
        darkSwatch: ['#06131c', '#0b1e24', '#2dd4bf'],
    },
    {
        id: 'minimal',
        name: '퓨어 스튜디오',
        englishName: 'Pure Studio',
        description: '장식 패턴 없이 순수 중립 톤만 남겨 데이터·도면·사진 판독 집중도를 극대화합니다.',
        moodTag: '고집중 무지',
        lightSwatch: ['#edf1f6', '#e4e9f0', '#334155'],
        darkSwatch: ['#070d16', '#0f172a', '#64748b'],
    },
] as const;

const BUILT_IN_SKIN_SET = new Set<string>(BACKDROP_SKINS.map((skin) => skin.id));

export function isBuiltInBackdropSkin(value: unknown): value is BuiltInBackdropSkinId {
    return typeof value === 'string' && BUILT_IN_SKIN_SET.has(value);
}

export function isValidBackdropSkin(value: unknown): value is BackdropSkinId {
    return isBuiltInBackdropSkin(value) || value === 'custom-photo';
}

export function canManageSiteBackdrops(authority: BackdropAuthority): boolean {
    return authority === 'hq';
}

export function getBackdropSkinMeta(skinId: BackdropSkinId): BackdropSkinMeta | null {
    return BACKDROP_SKINS.find((item) => item.id === skinId) ?? null;
}

export function getStoredBackdropSkin(): BackdropSkinId {
    try {
        if (typeof localStorage === 'undefined') return DEFAULT_BACKDROP_SKIN;
        const saved = localStorage.getItem(BACKDROP_SKIN_STORAGE_KEY);
        if (isValidBackdropSkin(saved)) return saved;
    } catch {
        // Ignore restricted storage access
    }
    return DEFAULT_BACKDROP_SKIN;
}

export function applyBackdropSkin(skin: BackdropSkinId): void {
    if (typeof document === 'undefined') return;
    document.documentElement.dataset.psiBackdropSkin = isValidBackdropSkin(skin)
        ? skin
        : DEFAULT_BACKDROP_SKIN;
}

function dispatchBackdropSkinChanged(): void {
    if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event(BACKDROP_SKIN_CHANGED_EVENT));
    }
}

export function getActiveBackdropSiteId(): string {
    try {
        if (typeof localStorage === 'undefined') return '';
        return String(localStorage.getItem(ACTIVE_SITE_STORAGE_KEY) || '').trim();
    } catch {
        return '';
    }
}

export function setActiveBackdropSiteId(siteId: string): void {
    const normalized = String(siteId || '').trim();
    const prev = getActiveBackdropSiteId();
    if (prev === normalized) return;
    try {
        if (typeof localStorage !== 'undefined') {
            if (normalized) {
                localStorage.setItem(ACTIVE_SITE_STORAGE_KEY, normalized);
            } else {
                localStorage.removeItem(ACTIVE_SITE_STORAGE_KEY);
            }
        }
    } catch {
        // Ignore storage errors
    }
    if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event(ACTIVE_SITE_CHANGED_EVENT));
    }
}

const createEmptyGovernanceConfig = (): HqBackdropGovernanceConfig => ({
    companyDefault: null,
    siteOverrides: {},
    lockFieldToHqPhoto: false,
    updatedAt: '',
});

const sanitizeAsset = (raw: unknown): SiteBackdropAsset | null => {
    if (!raw || typeof raw !== 'object') return null;
    const item = raw as Partial<SiteBackdropAsset>;
    const dataUrl = typeof item.dataUrl === 'string' ? item.dataUrl.trim() : '';
    if (!dataUrl.startsWith('data:image/')) return null;
    const veilStrength: BackdropVeilStrength =
        item.veilStrength === 'light' || item.veilStrength === 'strong' ? item.veilStrength : 'medium';
    return {
        scopeId: typeof item.scopeId === 'string' && item.scopeId.trim()
            ? item.scopeId.trim()
            : COMPANY_DEFAULT_BACKDROP_SCOPE,
        scopeLabel: typeof item.scopeLabel === 'string' && item.scopeLabel.trim()
            ? item.scopeLabel.trim()
            : '전사 기본 사옥',
        dataUrl,
        fileName: typeof item.fileName === 'string' && item.fileName.trim()
            ? item.fileName.trim()
            : 'backdrop-photo.jpg',
        veilStrength,
        byteSize: typeof item.byteSize === 'number' && Number.isFinite(item.byteSize)
            ? item.byteSize
            : dataUrl.length,
        updatedAt: typeof item.updatedAt === 'string' ? item.updatedAt : '',
        updatedBy: typeof item.updatedBy === 'string' && item.updatedBy.trim()
            ? item.updatedBy.trim()
            : '본사 안전총괄',
    };
};

export function readHqBackdropConfig(): HqBackdropGovernanceConfig {
    try {
        if (typeof localStorage === 'undefined') return createEmptyGovernanceConfig();
        const raw = localStorage.getItem(HQ_BACKDROP_CONFIG_STORAGE_KEY);
        if (!raw) return createEmptyGovernanceConfig();
        const parsed = JSON.parse(raw) as Partial<HqBackdropGovernanceConfig>;
        if (!parsed || typeof parsed !== 'object') return createEmptyGovernanceConfig();

        const companyDefault = sanitizeAsset(parsed.companyDefault);
        const siteOverrides: Record<string, SiteBackdropAsset> = {};
        if (parsed.siteOverrides && typeof parsed.siteOverrides === 'object') {
            for (const [siteId, rawAsset] of Object.entries(parsed.siteOverrides)) {
                const sanitized = sanitizeAsset(rawAsset);
                if (sanitized && siteId.trim()) {
                    siteOverrides[siteId.trim()] = { ...sanitized, scopeId: siteId.trim() };
                }
            }
        }

        return {
            companyDefault,
            siteOverrides,
            lockFieldToHqPhoto: Boolean(parsed.lockFieldToHqPhoto),
            updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : '',
        };
    } catch {
        return createEmptyGovernanceConfig();
    }
}

function persistHqBackdropConfig(config: HqBackdropGovernanceConfig): { ok: boolean; error?: string } {
    try {
        if (typeof localStorage === 'undefined') {
            return { ok: false, error: '브라우저 저장소를 사용할 수 없는 환경입니다.' };
        }
        localStorage.setItem(HQ_BACKDROP_CONFIG_STORAGE_KEY, JSON.stringify(config));
        dispatchBackdropSkinChanged();
        return { ok: true };
    } catch {
        return {
            ok: false,
            error: '브라우저 저장 용량이 부족합니다. 다른 현장 이미지를 정리하거나 더 작은 이미지를 사용해 주세요.',
        };
    }
}

export function resolveActivePhotoAsset(
    config: HqBackdropGovernanceConfig,
    activeSiteId?: string,
): { asset: SiteBackdropAsset | null; source: 'site' | 'company' | 'none' } {
    const siteKey = String(activeSiteId || '').trim();
    if (siteKey && config.siteOverrides[siteKey]) {
        return { asset: config.siteOverrides[siteKey], source: 'site' };
    }
    if (config.companyDefault) {
        return { asset: config.companyDefault, source: 'company' };
    }
    if (!siteKey) {
        const siteAssets = Object.values(config.siteOverrides);
        if (siteAssets.length > 0) {
            const latest = [...siteAssets].sort((a, b) =>
                String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')),
            )[0];
            return { asset: latest, source: 'site' };
        }
    }
    return { asset: null, source: 'none' };
}

function readStoredAuthority(): BackdropAuthority {
    try {
        if (typeof localStorage === 'undefined') return 'hq';
        return localStorage.getItem('psi_nexus_workspace_authority_v1') === 'field' ? 'field' : 'hq';
    } catch {
        return 'hq';
    }
}

export function resolveEffectiveBackdropState(options?: {
    storedSkin?: BackdropSkinId;
    authority?: BackdropAuthority;
    activeSiteId?: string;
    config?: HqBackdropGovernanceConfig;
}): EffectiveBackdropState {
    const selectedSkin = options?.storedSkin ?? getStoredBackdropSkin();
    const authority = options?.authority ?? readStoredAuthority();
    const activeSiteId = options?.activeSiteId !== undefined ? options.activeSiteId : getActiveBackdropSiteId();
    const config = options?.config ?? readHqBackdropConfig();

    const { asset: photoAsset, source: photoSource } = resolveActivePhotoAsset(config, activeSiteId);

    if (authority === 'field' && config.lockFieldToHqPhoto && photoAsset) {
        return {
            effectiveSkin: 'custom-photo',
            selectedSkin,
            photoAsset,
            photoSource,
            lockedByHq: true,
        };
    }

    if (selectedSkin === 'custom-photo' && !photoAsset) {
        return {
            effectiveSkin: DEFAULT_BACKDROP_SKIN,
            selectedSkin,
            photoAsset: null,
            photoSource: 'none',
            lockedByHq: false,
        };
    }

    return {
        effectiveSkin: selectedSkin,
        selectedSkin,
        photoAsset,
        photoSource,
        lockedByHq: false,
    };
}

export function setBackdropSkin(
    skin: BackdropSkinId,
    options?: { authority?: BackdropAuthority; activeSiteId?: string; config?: HqBackdropGovernanceConfig },
): { ok: boolean; skin: BackdropSkinId; reason?: string } {
    const authority = options?.authority ?? readStoredAuthority();
    const activeSiteId = options?.activeSiteId !== undefined ? options.activeSiteId : getActiveBackdropSiteId();
    const config = options?.config ?? readHqBackdropConfig();
    const { asset: photoAsset } = resolveActivePhotoAsset(config, activeSiteId);

    if (authority === 'field' && config.lockFieldToHqPhoto && photoAsset && skin !== 'custom-photo') {
        applyBackdropSkin('custom-photo');
        return {
            ok: false,
            skin: 'custom-photo',
            reason: '본사에서 현장 배경 이미지를 고정 적용 중입니다.',
        };
    }

    const nextSkin: BackdropSkinId = isValidBackdropSkin(skin) ? skin : DEFAULT_BACKDROP_SKIN;
    if (nextSkin === 'custom-photo' && !photoAsset) {
        applyBackdropSkin(DEFAULT_BACKDROP_SKIN);
        return {
            ok: false,
            skin: DEFAULT_BACKDROP_SKIN,
            reason: '등록된 본사 사옥·현장 배경 이미지가 없어 기본 아키텍처 블루프린트로 유지합니다.',
        };
    }

    try {
        if (typeof localStorage !== 'undefined') {
            localStorage.setItem(BACKDROP_SKIN_STORAGE_KEY, nextSkin);
        }
    } catch {
        // Ignore storage errors
    }

    applyBackdropSkin(nextSkin);
    dispatchBackdropSkinChanged();
    return { ok: true, skin: nextSkin };
}

export function initBackdropSkinEarly(): void {
    const state = resolveEffectiveBackdropState();
    applyBackdropSkin(state.effectiveSkin);
}

const HQ_ONLY_PERMISSION_ERROR = '본사 권한에서만 사옥·현장 배경 이미지를 관리할 수 있습니다.';

export function saveHqBackdropAsset(input: {
    authority: BackdropAuthority;
    scopeId: string;
    scopeLabel: string;
    dataUrl: string;
    fileName: string;
    veilStrength?: BackdropVeilStrength;
    updatedBy?: string;
    nowIso?: string;
}): { ok: boolean; config: HqBackdropGovernanceConfig; error?: string } {
    const current = readHqBackdropConfig();
    if (!canManageSiteBackdrops(input.authority)) {
        return { ok: false, config: current, error: HQ_ONLY_PERMISSION_ERROR };
    }

    const dataUrl = String(input.dataUrl || '').trim();
    if (!dataUrl.startsWith('data:image/')) {
        return { ok: false, config: current, error: '유효한 이미지 데이터(JPEG/PNG/WebP)만 등록할 수 있습니다.' };
    }

    const scopeId = String(input.scopeId || '').trim() || COMPANY_DEFAULT_BACKDROP_SCOPE;
    const isCompanyScope = scopeId === COMPANY_DEFAULT_BACKDROP_SCOPE;
    const timestamp = input.nowIso || new Date().toISOString();
    const asset: SiteBackdropAsset = {
        scopeId,
        scopeLabel: String(input.scopeLabel || '').trim() || (isCompanyScope ? '전사 기본 사옥' : scopeId),
        dataUrl,
        fileName: String(input.fileName || '').trim() || 'site-backdrop.jpg',
        veilStrength: input.veilStrength ?? 'medium',
        byteSize: dataUrl.length,
        updatedAt: timestamp,
        updatedBy: String(input.updatedBy || '').trim() || '본사 안전총괄',
    };

    const nextConfig: HqBackdropGovernanceConfig = {
        companyDefault: isCompanyScope ? asset : current.companyDefault,
        siteOverrides: isCompanyScope
            ? current.siteOverrides
            : { ...current.siteOverrides, [scopeId]: asset },
        lockFieldToHqPhoto: current.lockFieldToHqPhoto,
        updatedAt: timestamp,
    };

    const saved = persistHqBackdropConfig(nextConfig);
    if (!saved.ok) {
        return { ok: false, config: current, error: saved.error };
    }
    return { ok: true, config: nextConfig };
}

export function updateHqBackdropVeil(input: {
    authority: BackdropAuthority;
    scopeId: string;
    veilStrength: BackdropVeilStrength;
    nowIso?: string;
}): { ok: boolean; config: HqBackdropGovernanceConfig; error?: string } {
    const current = readHqBackdropConfig();
    if (!canManageSiteBackdrops(input.authority)) {
        return { ok: false, config: current, error: HQ_ONLY_PERMISSION_ERROR };
    }

    const scopeId = String(input.scopeId || '').trim() || COMPANY_DEFAULT_BACKDROP_SCOPE;
    const isCompanyScope = scopeId === COMPANY_DEFAULT_BACKDROP_SCOPE;
    const targetAsset = isCompanyScope ? current.companyDefault : current.siteOverrides[scopeId];
    if (!targetAsset) {
        return { ok: false, config: current, error: '선택한 범위의 등록된 이미지가 없습니다.' };
    }

    const timestamp = input.nowIso || new Date().toISOString();
    const updatedAsset: SiteBackdropAsset = {
        ...targetAsset,
        veilStrength: input.veilStrength,
        updatedAt: timestamp,
    };

    const nextConfig: HqBackdropGovernanceConfig = {
        companyDefault: isCompanyScope ? updatedAsset : current.companyDefault,
        siteOverrides: isCompanyScope
            ? current.siteOverrides
            : { ...current.siteOverrides, [scopeId]: updatedAsset },
        lockFieldToHqPhoto: current.lockFieldToHqPhoto,
        updatedAt: timestamp,
    };

    const saved = persistHqBackdropConfig(nextConfig);
    if (!saved.ok) {
        return { ok: false, config: current, error: saved.error };
    }
    return { ok: true, config: nextConfig };
}

export function removeHqBackdropAsset(input: {
    authority: BackdropAuthority;
    scopeId: string;
    nowIso?: string;
}): { ok: boolean; config: HqBackdropGovernanceConfig; error?: string } {
    const current = readHqBackdropConfig();
    if (!canManageSiteBackdrops(input.authority)) {
        return { ok: false, config: current, error: HQ_ONLY_PERMISSION_ERROR };
    }

    const scopeId = String(input.scopeId || '').trim() || COMPANY_DEFAULT_BACKDROP_SCOPE;
    const isCompanyScope = scopeId === COMPANY_DEFAULT_BACKDROP_SCOPE;
    const timestamp = input.nowIso || new Date().toISOString();

    const nextOverrides = { ...current.siteOverrides };
    if (!isCompanyScope) {
        delete nextOverrides[scopeId];
    }

    const nextConfig: HqBackdropGovernanceConfig = {
        companyDefault: isCompanyScope ? null : current.companyDefault,
        siteOverrides: nextOverrides,
        lockFieldToHqPhoto: current.lockFieldToHqPhoto,
        updatedAt: timestamp,
    };

    const saved = persistHqBackdropConfig(nextConfig);
    if (!saved.ok) {
        return { ok: false, config: current, error: saved.error };
    }

    const resolvedState = resolveEffectiveBackdropState({ config: nextConfig });
    applyBackdropSkin(resolvedState.effectiveSkin);
    return { ok: true, config: nextConfig };
}

export function setHqFieldBackdropLock(input: {
    authority: BackdropAuthority;
    locked: boolean;
    nowIso?: string;
}): { ok: boolean; config: HqBackdropGovernanceConfig; error?: string } {
    const current = readHqBackdropConfig();
    if (!canManageSiteBackdrops(input.authority)) {
        return { ok: false, config: current, error: HQ_ONLY_PERMISSION_ERROR };
    }

    const nextConfig: HqBackdropGovernanceConfig = {
        ...current,
        lockFieldToHqPhoto: Boolean(input.locked),
        updatedAt: input.nowIso || new Date().toISOString(),
    };

    const saved = persistHqBackdropConfig(nextConfig);
    if (!saved.ok) {
        return { ok: false, config: current, error: saved.error };
    }
    return { ok: true, config: nextConfig };
}

const loadBackdropImageElement = (file: File): Promise<HTMLImageElement> =>
    new Promise((resolve, reject) => {
        const objectUrl = URL.createObjectURL(file);
        const image = new Image();
        image.onload = () => {
            URL.revokeObjectURL(objectUrl);
            resolve(image);
        };
        image.onerror = () => {
            URL.revokeObjectURL(objectUrl);
            reject(new Error('이미지 파일을 읽을 수 없습니다.'));
        };
        image.src = objectUrl;
    });

const encodeResizedJpeg = (
    image: HTMLImageElement,
    maxDimension: number,
    quality: number,
): { dataUrl: string; width: number; height: number } => {
    const ratio = Math.min(1, maxDimension / Math.max(image.width, image.height));
    const width = Math.max(1, Math.round(image.width * ratio));
    const height = Math.max(1, Math.round(image.height * ratio));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    if (!context) {
        throw new Error('브라우저 이미지 압축 컨텍스트를 초기화하지 못했습니다.');
    }
    context.drawImage(image, 0, 0, width, height);
    return {
        dataUrl: canvas.toDataURL('image/jpeg', quality),
        width,
        height,
    };
};

export async function compressBackdropPhoto(
    file: File,
): Promise<{ dataUrl: string; byteSize: number; width: number; height: number }> {
    if (!file.type.startsWith('image/')) {
        throw new Error('JPEG, PNG, WebP 등 이미지 파일만 업로드할 수 있습니다.');
    }
    if (file.size > MAX_RAW_IMAGE_BYTES) {
        throw new Error('원본 파일이 15MB를 초과합니다. 15MB 이하의 이미지를 선택해 주세요.');
    }

    const image = await loadBackdropImageElement(file);
    let result = encodeResizedJpeg(image, PRIMARY_MAX_DIM, PRIMARY_QUALITY);
    if (result.dataUrl.length > COMPACT_REENCODE_THRESHOLD_BYTES) {
        result = encodeResizedJpeg(image, COMPACT_MAX_DIM, COMPACT_QUALITY);
    }

    return {
        dataUrl: result.dataUrl,
        byteSize: result.dataUrl.length,
        width: result.width,
        height: result.height,
    };
}
