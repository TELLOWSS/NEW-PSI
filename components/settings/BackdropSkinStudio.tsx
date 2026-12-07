import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
    ACTIVE_SITE_CHANGED_EVENT,
    ACTIVE_SITE_STORAGE_KEY,
    BACKDROP_SKINS,
    BACKDROP_SKIN_CHANGED_EVENT,
    BACKDROP_SKIN_STORAGE_KEY,
    COMPANY_DEFAULT_BACKDROP_SCOPE,
    HQ_BACKDROP_CONFIG_STORAGE_KEY,
    canManageSiteBackdrops,
    compressBackdropPhoto,
    getActiveBackdropSiteId,
    readHqBackdropConfig,
    removeHqBackdropAsset,
    resolveActivePhotoAsset,
    resolveEffectiveBackdropState,
    saveHqBackdropAsset,
    setActiveBackdropSiteId,
    setBackdropSkin,
    setHqFieldBackdropLock,
    updateHqBackdropVeil,
    type BackdropAuthority,
    type BackdropSkinId,
    type BackdropVeilStrength,
    type EffectiveBackdropState,
    type HqBackdropGovernanceConfig,
} from '../../utils/backdropSkinUtils';
import {
    NEXUS_SITE_MASTER_STORAGE_KEY,
    NEXUS_SITE_MASTER_UPDATED_EVENT,
    readManagedNexusSites,
    type NexusManagedSite,
} from '../../utils/nexusSiteRegistry';
import { readActiveNexusAuthority } from '../../utils/psiPageDecisionBrief';
import { THEME_CHANGED_EVENT, getResolvedTheme } from '../../utils/themeUtils';

const VEIL_OPTIONS: readonly { id: BackdropVeilStrength; label: string; hint: string }[] = [
    { id: 'light', label: '은은함', hint: '사옥·현장 전경을 선명하게 강조' },
    { id: 'medium', label: '표준 · 권장', hint: '전경 감성과 본문 가독성 균형' },
    { id: 'strong', label: '진함', hint: '데이터 표·텍스트 판독 최우선' },
];

const formatKb = (bytes: number): string => {
    if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
};

export const BackdropSkinStudio: React.FC = () => {
    const [authority, setAuthority] = useState<BackdropAuthority>(() => readActiveNexusAuthority());
    const [isDark, setIsDark] = useState<boolean>(() => getResolvedTheme() === 'dark');
    const [managedSites, setManagedSites] = useState<NexusManagedSite[]>(() => readManagedNexusSites(false));
    const [hqConfig, setHqConfig] = useState<HqBackdropGovernanceConfig>(() => readHqBackdropConfig());
    const [activeSiteId, setActiveSiteId] = useState<string>(() => getActiveBackdropSiteId());
    const [selectedScopeId, setSelectedScopeId] = useState<string>(() => {
        const currentSite = getActiveBackdropSiteId();
        return currentSite || COMPANY_DEFAULT_BACKDROP_SCOPE;
    });
    const [backdropState, setBackdropState] = useState<EffectiveBackdropState>(() =>
        resolveEffectiveBackdropState(),
    );
    const [isUploading, setIsUploading] = useState<boolean>(false);
    const [isDragOver, setIsDragOver] = useState<boolean>(false);
    const [statusNotice, setStatusNotice] = useState<{ tone: 'info' | 'success' | 'error'; text: string } | null>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);

    const isHqAuthority = canManageSiteBackdrops(authority);

    useEffect(() => {
        const syncAll = () => {
            const nextAuthority = readActiveNexusAuthority();
            const nextSiteId = getActiveBackdropSiteId();
            const nextConfig = readHqBackdropConfig();
            setAuthority(nextAuthority);
            setIsDark(getResolvedTheme() === 'dark');
            setManagedSites(readManagedNexusSites(false));
            setHqConfig(nextConfig);
            setActiveSiteId(nextSiteId);
            setBackdropState(
                resolveEffectiveBackdropState({
                    authority: nextAuthority,
                    activeSiteId: nextSiteId,
                    config: nextConfig,
                }),
            );
        };

        const handleStorage = (event: StorageEvent) => {
            if (
                !event.key ||
                event.key === BACKDROP_SKIN_STORAGE_KEY ||
                event.key === HQ_BACKDROP_CONFIG_STORAGE_KEY ||
                event.key === ACTIVE_SITE_STORAGE_KEY ||
                event.key === NEXUS_SITE_MASTER_STORAGE_KEY ||
                event.key === 'psi_nexus_workspace_authority_v1'
            ) {
                syncAll();
            }
        };

        syncAll();
        window.addEventListener(BACKDROP_SKIN_CHANGED_EVENT, syncAll);
        window.addEventListener(ACTIVE_SITE_CHANGED_EVENT, syncAll);
        window.addEventListener(NEXUS_SITE_MASTER_UPDATED_EVENT, syncAll);
        window.addEventListener(THEME_CHANGED_EVENT, syncAll);
        window.addEventListener('psi-nexus-authority-updated', syncAll);
        window.addEventListener('storage', handleStorage);

        return () => {
            window.removeEventListener(BACKDROP_SKIN_CHANGED_EVENT, syncAll);
            window.removeEventListener(ACTIVE_SITE_CHANGED_EVENT, syncAll);
            window.removeEventListener(NEXUS_SITE_MASTER_UPDATED_EVENT, syncAll);
            window.removeEventListener(THEME_CHANGED_EVENT, syncAll);
            window.removeEventListener('psi-nexus-authority-updated', syncAll);
            window.removeEventListener('storage', handleStorage);
        };
    }, []);

    const scopeOptions = useMemo(
        () => [
            {
                scopeId: COMPANY_DEFAULT_BACKDROP_SCOPE,
                label: '전사 기본 사옥',
                shortLabel: '전사 사옥',
                hasOwnAsset: Boolean(hqConfig.companyDefault),
                isCurrentActive: false,
            },
            ...managedSites.map((site) => ({
                scopeId: site.siteId,
                label: site.siteName,
                shortLabel: site.shortLabel || site.siteName,
                hasOwnAsset: Boolean(hqConfig.siteOverrides[site.siteId]),
                isCurrentActive: activeSiteId === site.siteId,
            })),
        ],
        [hqConfig.companyDefault, hqConfig.siteOverrides, managedSites, activeSiteId],
    );

    const effectiveActiveSiteId =
        activeSiteId || (authority === 'field' ? managedSites[0]?.siteId || '' : '');

    const effectiveSelectedScope = useMemo(() => {
        if (!isHqAuthority && selectedScopeId === COMPANY_DEFAULT_BACKDROP_SCOPE && managedSites[0]) {
            return effectiveActiveSiteId || managedSites[0].siteId;
        }
        if (scopeOptions.some((opt) => opt.scopeId === selectedScopeId)) {
            return selectedScopeId;
        }
        return COMPANY_DEFAULT_BACKDROP_SCOPE;
    }, [effectiveActiveSiteId, isHqAuthority, managedSites, scopeOptions, selectedScopeId]);

    const selectedScopeMeta =
        scopeOptions.find((opt) => opt.scopeId === effectiveSelectedScope) ?? scopeOptions[0];

    const selectedOwnAsset =
        effectiveSelectedScope === COMPANY_DEFAULT_BACKDROP_SCOPE
            ? hqConfig.companyDefault
            : hqConfig.siteOverrides[effectiveSelectedScope] ?? null;

    const resolvedPreviewAsset = useMemo(() => {
        if (selectedOwnAsset) {
            return { asset: selectedOwnAsset, inheritedCompanyDefault: false };
        }
        if (
            effectiveSelectedScope !== COMPANY_DEFAULT_BACKDROP_SCOPE &&
            hqConfig.companyDefault
        ) {
            return { asset: hqConfig.companyDefault, inheritedCompanyDefault: true };
        }
        return { asset: null, inheritedCompanyDefault: false };
    }, [effectiveSelectedScope, hqConfig.companyDefault, selectedOwnAsset]);

    const registeredSiteCount = Object.keys(hqConfig.siteOverrides).length;
    const activePhotoForCurrentSite = useMemo(
        () => resolveActivePhotoAsset(hqConfig, effectiveActiveSiteId),
        [hqConfig, effectiveActiveSiteId],
    );

    const handleSkinCardSelect = (skinId: BackdropSkinId) => {
        const result = setBackdropSkin(skinId, {
            authority,
            activeSiteId,
            config: hqConfig,
        });
        if (!result.ok && result.reason) {
            setStatusNotice({ tone: 'error', text: result.reason });
            return;
        }
        setStatusNotice(null);
    };

    const handleUploadFile = async (file: File | undefined | null) => {
        if (!file) return;
        if (!isHqAuthority) {
            setStatusNotice({
                tone: 'error',
                text: '본사 권한(본사 · 대표이사)에서만 사옥·현장 배경 이미지를 업로드할 수 있습니다.',
            });
            return;
        }

        setIsUploading(true);
        setStatusNotice(null);
        try {
            const compressed = await compressBackdropPhoto(file);
            const saveResult = saveHqBackdropAsset({
                authority,
                scopeId: effectiveSelectedScope,
                scopeLabel: selectedScopeMeta.shortLabel,
                dataUrl: compressed.dataUrl,
                fileName: file.name,
                veilStrength: selectedOwnAsset?.veilStrength ?? 'medium',
                updatedBy: '본사 안전총괄',
            });

            if (!saveResult.ok) {
                setStatusNotice({
                    tone: 'error',
                    text: saveResult.error || '이미지 저장에 실패했습니다.',
                });
                return;
            }

            if (effectiveSelectedScope !== COMPANY_DEFAULT_BACKDROP_SCOPE) {
                setActiveBackdropSiteId(effectiveSelectedScope);
                setActiveSiteId(effectiveSelectedScope);
            }

            const applyResult = setBackdropSkin('custom-photo', {
                authority,
                activeSiteId:
                    effectiveSelectedScope === COMPANY_DEFAULT_BACKDROP_SCOPE
                        ? activeSiteId
                        : effectiveSelectedScope,
                config: saveResult.config,
            });

            setStatusNotice({
                tone: applyResult.ok ? 'success' : 'info',
                text: `${selectedScopeMeta.shortLabel} 배경 이미지를 최적화(${compressed.width}×${compressed.height}px, ${formatKb(compressed.byteSize)})해 등록·적용했습니다.`,
            });
        } catch (error) {
            setStatusNotice({
                tone: 'error',
                text: error instanceof Error ? error.message : '이미지 처리 중 오류가 발생했습니다.',
            });
        } finally {
            setIsUploading(false);
            if (fileInputRef.current) {
                fileInputRef.current.value = '';
            }
        }
    };

    const handleVeilChange = (veil: BackdropVeilStrength) => {
        const res = updateHqBackdropVeil({
            authority,
            scopeId: effectiveSelectedScope,
            veilStrength: veil,
        });
        if (!res.ok && res.error) {
            setStatusNotice({ tone: 'error', text: res.error });
            return;
        }
        setStatusNotice({
            tone: 'success',
            text: `${selectedScopeMeta.shortLabel} 가독성 베일 강도를 변경했습니다.`,
        });
    };

    const handleRemoveAsset = () => {
        const res = removeHqBackdropAsset({
            authority,
            scopeId: effectiveSelectedScope,
        });
        if (!res.ok && res.error) {
            setStatusNotice({ tone: 'error', text: res.error });
            return;
        }
        setStatusNotice({
            tone: 'info',
            text: `${selectedScopeMeta.shortLabel} 등록 이미지를 삭제했습니다.`,
        });
    };

    const handleApplyCustomPhotoForScope = () => {
        if (effectiveSelectedScope !== COMPANY_DEFAULT_BACKDROP_SCOPE) {
            setActiveBackdropSiteId(effectiveSelectedScope);
            setActiveSiteId(effectiveSelectedScope);
        }
        const res = setBackdropSkin('custom-photo', {
            authority,
            activeSiteId:
                effectiveSelectedScope === COMPANY_DEFAULT_BACKDROP_SCOPE
                    ? activeSiteId
                    : effectiveSelectedScope,
            config: hqConfig,
        });
        if (!res.ok && res.reason) {
            setStatusNotice({ tone: 'error', text: res.reason });
            return;
        }
        setStatusNotice({
            tone: 'success',
            text: `${selectedScopeMeta.shortLabel} 사옥·현장 배경 이미지를 현재 화면에 적용했습니다.`,
        });
    };

    const handleToggleFieldLock = (locked: boolean) => {
        const res = setHqFieldBackdropLock({ authority, locked });
        if (!res.ok && res.error) {
            setStatusNotice({ tone: 'error', text: res.error });
            return;
        }
        setStatusNotice({
            tone: 'info',
            text: locked
                ? '현장 권한 계정의 배경 스킨을 본사 등록 사옥·현장 이미지로 고정했습니다.'
                : '현장 권한 계정도 5종 아키텍처 스킨을 자유롭게 선택할 수 있도록 허용했습니다.',
        });
    };

    return (
        <div
            id="settings-backdrop-skin"
            data-psi-backdrop-studio="true"
            className="mt-5 space-y-5 scroll-mt-24 border-t border-slate-200/80 pt-5 dark:border-slate-700/80"
        >
            {/* 1. 5종 아키텍처 배경 스킨 프리셋 갤러리 */}
            <div>
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                        <h4 className="text-base font-black text-slate-900 dark:text-white">
                            글래스모피즘 배경 스킨 (5종 아키텍처 프리셋)
                        </h4>
                        <p className="mt-0.5 text-xs font-medium text-slate-500 dark:text-slate-400">
                            첫 진입 기본 스킨은 <strong className="font-extrabold text-blue-700 dark:text-sky-300">아키텍처 블루프린트</strong>이며, 라이트·다크 모드와 독립적으로 즉시 전환됩니다.
                        </p>
                    </div>
                    <span className="inline-flex items-center self-start rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-[11px] font-black text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                        적용 스킨:{' '}
                        {backdropState.effectiveSkin === 'custom-photo'
                            ? `${backdropState.photoAsset?.scopeLabel || '본사·현장 사옥 이미지'}`
                            : BACKDROP_SKINS.find((s) => s.id === backdropState.effectiveSkin)?.name || '아키텍처 블루프린트'}
                    </span>
                </div>

                {backdropState.lockedByHq && (
                    <div className="mt-3 rounded-2xl border border-amber-300/70 bg-amber-50/90 px-4 py-3 text-xs font-bold text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-100">
                        본사에서 현장 배경 이미지를 고정 적용 중이므로 현장 모드에서는 5종 스킨 전환이 잠겨 있습니다.
                    </div>
                )}

                <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
                    {BACKDROP_SKINS.map((skin) => {
                        const isSelected = backdropState.effectiveSkin === skin.id;
                        const isDisabled = backdropState.lockedByHq;
                        return (
                            <button
                                key={skin.id}
                                type="button"
                                disabled={isDisabled}
                                onClick={() => handleSkinCardSelect(skin.id)}
                                aria-pressed={isSelected}
                                data-psi-skin-option={skin.id}
                                className={`group flex flex-col overflow-hidden rounded-2xl border text-left transition-all ${
                                    isSelected
                                        ? 'border-blue-600 ring-2 ring-blue-500/25 shadow-md dark:border-sky-400 dark:ring-sky-400/25'
                                        : isDisabled
                                            ? 'cursor-not-allowed border-slate-200 opacity-60 dark:border-slate-700'
                                            : 'border-slate-200 hover:border-blue-300 hover:shadow-sm dark:border-slate-700 dark:hover:border-sky-500/50'
                                }`}
                            >
                                {/* Mini Frosted Glass Preview Canvas */}
                                <div
                                    className="psi-skin-swatch relative h-24 w-full p-2.5"
                                    data-swatch={skin.id}
                                >
                                    <div
                                        className={`flex h-full flex-col justify-between rounded-xl border p-2 backdrop-blur-md ${
                                            isDark
                                                ? 'border-white/20 bg-slate-900/45 text-white'
                                                : 'border-white/90 bg-white/45 text-slate-900'
                                        }`}
                                    >
                                        <div className="flex items-center justify-between gap-1">
                                            <span
                                                className="inline-block h-2 w-10 rounded-full"
                                                style={{
                                                    backgroundColor: isDark
                                                        ? skin.darkSwatch[2]
                                                        : skin.lightSwatch[2],
                                                }}
                                            />
                                            {isSelected ? (
                                                <span className="rounded-full bg-blue-700 px-1.5 py-0.5 text-[9px] font-black text-white dark:bg-sky-400 dark:text-slate-950">
                                                    적용 중
                                                </span>
                                            ) : skin.badge ? (
                                                <span className="rounded-full bg-slate-900/80 px-1.5 py-0.5 text-[9px] font-black text-white dark:bg-white/20">
                                                    {skin.badge}
                                                </span>
                                            ) : null}
                                        </div>
                                        <div className="space-y-1">
                                            <div className="h-2 w-3/4 rounded bg-current opacity-20" />
                                            <div className="h-1.5 w-1/2 rounded bg-current opacity-15" />
                                        </div>
                                    </div>
                                </div>

                                <div className="flex flex-1 flex-col justify-between bg-white/85 p-3 dark:bg-slate-900/85">
                                    <div>
                                        <div className="flex items-center justify-between gap-1.5">
                                            <span className="text-xs font-black text-slate-900 dark:text-white">
                                                {skin.name}
                                            </span>
                                        </div>
                                        <p className="mt-1 text-[11px] font-medium leading-snug text-slate-500 dark:text-slate-400">
                                            {skin.description}
                                        </p>
                                    </div>
                                    <span className="mt-2 inline-block text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                                        {skin.moodTag} · {skin.englishName}
                                    </span>
                                </div>
                            </button>
                        );
                    })}
                </div>
            </div>

            {/* 2. 본사 주관 사옥 · 현장별 배경 이미지 관리 */}
            <div
                data-psi-hq-backdrop-panel="true"
                className="rounded-2xl border border-slate-200/90 bg-slate-50/75 p-4 sm:p-5 dark:border-slate-700/80 dark:bg-slate-900/55"
            >
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                        <div className="flex flex-wrap items-center gap-2">
                            <h4 className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
                                본사 주관 사옥 · 현장별 배경 이미지 관리
                            </h4>
                            <span
                                data-psi-hq-authority-badge={authority}
                                className={`rounded-full px-2.5 py-0.5 text-[11px] font-black ${
                                    isHqAuthority
                                        ? 'bg-blue-100 text-blue-800 dark:bg-blue-500/20 dark:text-blue-200'
                                        : 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200'
                                }`}
                            >
                                {isHqAuthority ? '본사(HQ) 주관 관리 권한' : '현장 읽기 전용 (본사 주관)'}
                            </span>
                        </div>
                        <p className="mt-1 text-xs font-medium text-slate-500 dark:text-slate-400">
                            {isHqAuthority
                                ? '전사 기본 사옥 또는 현장별 조감도·현장 전경 이미지를 본사에서 일괄 등록·배치합니다. 현장 전용 이미지가 없으면 전사 기본 사옥 이미지가 자동 적용됩니다.'
                                : '현장별 사옥·전경 이미지는 본사 권한에서만 등록·수정·삭제할 수 있으며, 현재 화면에는 본사에서 배정한 배경이 표시됩니다.'}
                        </p>
                    </div>
                    <span className="text-[11px] font-bold text-slate-500 dark:text-slate-400">
                        등록 현황: 전사 {hqConfig.companyDefault ? '1' : '0'} · 현장 {registeredSiteCount}건
                    </span>
                </div>

                {/* Scope Selector */}
                <div className="mt-3 flex flex-wrap gap-1.5" role="tablist" aria-label="배경 이미지 적용 범위 선택">
                    {scopeOptions.map((opt) => {
                        const isSelected = effectiveSelectedScope === opt.scopeId;
                        return (
                            <button
                                key={opt.scopeId}
                                type="button"
                                role="tab"
                                aria-selected={isSelected}
                                onClick={() => setSelectedScopeId(opt.scopeId)}
                                className={`inline-flex min-h-9 items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-extrabold transition-colors ${
                                    isSelected
                                        ? 'border-blue-600 bg-blue-600 text-white dark:border-sky-400 dark:bg-sky-500 dark:text-slate-950'
                                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                                }`}
                            >
                                <span
                                    className={`h-2 w-2 rounded-full ${
                                        opt.hasOwnAsset
                                            ? isSelected
                                                ? 'bg-emerald-300 dark:bg-emerald-900'
                                                : 'bg-emerald-500'
                                            : isSelected
                                                ? 'bg-white/50'
                                                : 'bg-slate-300 dark:bg-slate-600'
                                    }`}
                                    aria-hidden="true"
                                />
                                <span>{opt.shortLabel}</span>
                                {opt.isCurrentActive && (
                                    <span className="rounded bg-black/15 px-1.5 py-0.5 text-[10px]">
                                        선택 현장
                                    </span>
                                )}
                            </button>
                        );
                    })}
                </div>

                {statusNotice && (
                    <div
                        role="status"
                        className={`mt-3 rounded-xl border px-3.5 py-2.5 text-xs font-bold ${
                            statusNotice.tone === 'error'
                                ? 'border-rose-300 bg-rose-50 text-rose-800 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-200'
                                : statusNotice.tone === 'success'
                                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-200'
                                    : 'border-blue-200 bg-blue-50 text-blue-800 dark:border-sky-500/40 dark:bg-sky-500/15 dark:text-sky-200'
                        }`}
                    >
                        {statusNotice.text}
                    </div>
                )}

                <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-12">
                    {/* Live Glass Legibility Preview Stage */}
                    <div className="lg:col-span-6">
                        <div className="relative h-56 overflow-hidden rounded-2xl border border-slate-300/80 bg-slate-200 shadow-inner dark:border-slate-700 dark:bg-slate-900">
                            {resolvedPreviewAsset.asset ? (
                                <>
                                    <div
                                        className="psi-backdrop-photo-layer"
                                        style={{
                                            backgroundImage: `url("${resolvedPreviewAsset.asset.dataUrl}")`,
                                        }}
                                    />
                                    <div
                                        className="psi-backdrop-photo-veil"
                                        data-veil={resolvedPreviewAsset.asset.veilStrength}
                                    />
                                </>
                            ) : (
                                <div className="psi-skin-swatch absolute inset-0" data-swatch="blueprint" />
                            )}

                            {/* Floating Glass Preview Card */}
                            <div className="relative z-10 flex h-full flex-col justify-between p-4">
                                <div className="flex items-center justify-between gap-2">
                                    <span className="rounded-full border border-white/60 bg-white/80 px-2.5 py-1 text-[11px] font-black text-slate-900 backdrop-blur-md dark:border-white/20 dark:bg-slate-900/75 dark:text-white">
                                        {resolvedPreviewAsset.asset
                                            ? resolvedPreviewAsset.inheritedCompanyDefault
                                                ? `${selectedScopeMeta.shortLabel} (전사 기본 이미지 승계)`
                                                : `${selectedScopeMeta.shortLabel} 전용 배경`
                                            : `${selectedScopeMeta.shortLabel} · 미등록 (블루프린트 기본)`}
                                    </span>
                                    {resolvedPreviewAsset.asset && (
                                        <span className="rounded-full bg-slate-900/75 px-2 py-0.5 text-[10px] font-bold text-white backdrop-blur-md">
                                            {formatKb(resolvedPreviewAsset.asset.byteSize)}
                                        </span>
                                    )}
                                </div>

                                <div className="rounded-2xl border border-white/80 bg-white/45 p-3.5 shadow-lg backdrop-blur-xl dark:border-white/20 dark:bg-slate-900/55">
                                    <p className="text-[11px] font-black uppercase tracking-wider text-blue-800 dark:text-sky-300">
                                        PSI GLASS CONTRAST PREVIEW
                                    </p>
                                    <p className="mt-1 text-sm font-black text-slate-950 dark:text-white">
                                        {selectedScopeMeta.label} 안전지표 · 안전보건 이행 현황
                                    </p>
                                    <p className="mt-0.5 text-xs font-semibold text-slate-700 dark:text-slate-200">
                                        유리 반투명 카드 위 본문 대비와 베일 가독성을 실시간으로 확인합니다.
                                    </p>
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* HQ Governance Controls OR Field Read-only Lock Notice */}
                    <div className="flex flex-col justify-between gap-3 lg:col-span-6">
                        {isHqAuthority ? (
                            <>
                                <div
                                    onDragOver={(event) => {
                                        event.preventDefault();
                                        setIsDragOver(true);
                                    }}
                                    onDragLeave={() => setIsDragOver(false)}
                                    onDrop={(event) => {
                                        event.preventDefault();
                                        setIsDragOver(false);
                                        const droppedFile = event.dataTransfer?.files?.[0];
                                        void handleUploadFile(droppedFile);
                                    }}
                                    className={`flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-4 py-4 text-center transition-colors ${
                                        isDragOver
                                            ? 'border-blue-500 bg-blue-50/80 dark:border-sky-400 dark:bg-sky-500/15'
                                            : 'border-slate-300 bg-white/80 dark:border-slate-600 dark:bg-slate-800/60'
                                    }`}
                                >
                                    <input
                                        ref={fileInputRef}
                                        type="file"
                                        accept="image/jpeg,image/png,image/webp"
                                        className="hidden"
                                        aria-label={`${selectedScopeMeta.shortLabel} 배경 이미지 파일 선택`}
                                        onChange={(event) => void handleUploadFile(event.target.files?.[0])}
                                    />
                                    <p className="text-xs font-black text-slate-900 dark:text-white">
                                        {selectedScopeMeta.shortLabel} 사옥·현장 사진 업로드
                                    </p>
                                    <p className="mt-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                                        JPEG · PNG · WebP 지원 (최대 15MB, 자동 1440px 웹 최적화 압축 저장)
                                    </p>
                                    <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                                        <button
                                            type="button"
                                            disabled={isUploading}
                                            onClick={() => fileInputRef.current?.click()}
                                            className="min-h-9 rounded-xl bg-blue-700 px-3.5 py-1.5 text-xs font-black text-white transition-colors hover:bg-blue-800 disabled:opacity-60 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400"
                                        >
                                            {isUploading ? '이미지 최적화 중...' : '사옥·현장 이미지 선택'}
                                        </button>
                                        {resolvedPreviewAsset.asset && (
                                            <button
                                                type="button"
                                                onClick={handleApplyCustomPhotoForScope}
                                                className="min-h-9 rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-extrabold text-slate-800 hover:bg-slate-100 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
                                            >
                                                이 배경 즉시 적용
                                            </button>
                                        )}
                                        {selectedOwnAsset && (
                                            <button
                                                type="button"
                                                onClick={handleRemoveAsset}
                                                className="min-h-9 rounded-xl border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-extrabold text-rose-700 hover:bg-rose-100 dark:border-rose-500/40 dark:bg-rose-500/15 dark:text-rose-200"
                                            >
                                                이미지 삭제
                                            </button>
                                        )}
                                    </div>
                                </div>

                                <div className="space-y-3 rounded-2xl border border-slate-200 bg-white/85 p-3.5 dark:border-slate-700 dark:bg-slate-800/70">
                                    <div>
                                        <p className="text-xs font-black text-slate-900 dark:text-white">
                                            가독성 보호 베일 강도
                                        </p>
                                        <div className="mt-2 grid grid-cols-3 gap-1.5">
                                            {VEIL_OPTIONS.map((veil) => {
                                                const activeVeil =
                                                    selectedOwnAsset?.veilStrength === veil.id;
                                                return (
                                                    <button
                                                        key={veil.id}
                                                        type="button"
                                                        disabled={!selectedOwnAsset}
                                                        onClick={() => handleVeilChange(veil.id)}
                                                        title={veil.hint}
                                                        aria-pressed={activeVeil}
                                                        className={`min-h-9 rounded-xl border px-2 py-1.5 text-xs font-extrabold transition-colors ${
                                                            activeVeil
                                                                ? 'border-blue-600 bg-blue-50 text-blue-800 dark:border-sky-400 dark:bg-sky-500/20 dark:text-sky-200'
                                                                : !selectedOwnAsset
                                                                    ? 'cursor-not-allowed border-slate-200 bg-slate-100 text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400'
                                                                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-200'
                                                        }`}
                                                    >
                                                        {veil.label}
                                                    </button>
                                                );
                                            })}
                                        </div>
                                    </div>

                                    <label className="flex cursor-pointer items-start gap-2.5 border-t border-slate-200/80 pt-2.5 dark:border-slate-700/80">
                                        <input
                                            type="checkbox"
                                            checked={hqConfig.lockFieldToHqPhoto}
                                            onChange={(event) => handleToggleFieldLock(event.target.checked)}
                                            className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                                        />
                                        <span className="text-xs leading-snug">
                                            <strong className="block font-extrabold text-slate-900 dark:text-white">
                                                현장 권한 배경 본사 고정
                                            </strong>
                                            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                                                현장 관리자 모드에서 5종 스킨으로 임의 변경하지 못하고 본사가 배정한 사옥·현장 이미지를 유지합니다.
                                            </span>
                                        </span>
                                    </label>
                                </div>
                            </>
                        ) : (
                            <div
                                data-psi-field-backdrop-readonly="true"
                                className="flex h-full flex-col justify-between rounded-2xl border border-slate-200 bg-white/90 p-4 dark:border-slate-700 dark:bg-slate-800/80"
                            >
                                <div>
                                    <div className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-black text-slate-700 dark:bg-slate-700 dark:text-slate-200">
                                        <span aria-hidden="true">🔒</span>
                                        <span>본사 주관 설정 · 읽기 전용</span>
                                    </div>
                                    <h5 className="mt-3 text-sm font-black text-slate-900 dark:text-white">
                                        사옥 · 현장별 배경 이미지는 본사에서만 등록·변경할 수 있습니다.
                                    </h5>
                                    <p className="mt-1.5 text-xs font-medium leading-relaxed text-slate-600 dark:text-slate-300">
                                        좌측 사이드바 또는 안전지능 허브 권한을 <strong className="font-extrabold">본사 · 대표이사</strong>로 전환한 본사 담당자만 현장별 조감도·사옥 이미지를 등록하거나 베일 강도를 조정할 수 있습니다.
                                    </p>
                                </div>

                                <div className="mt-4 rounded-xl border border-slate-200/80 bg-slate-50 px-3 py-2.5 text-xs dark:border-slate-700 dark:bg-slate-900/70">
                                    <p className="font-extrabold text-slate-800 dark:text-slate-100">
                                        현재 현장 배정 상태:{' '}
                                        {activePhotoForCurrentSite.asset
                                            ? `${activePhotoForCurrentSite.asset.scopeLabel} (${activePhotoForCurrentSite.source === 'site' ? '현장 전용' : '전사 기본 승계'})`
                                            : '미등록 (아키텍처 블루프린트 기본)'}
                                    </p>
                                    <p className="mt-1 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                                        {hqConfig.lockFieldToHqPhoto && activePhotoForCurrentSite.asset
                                            ? '본사 정책에 의해 현재 배정된 사옥·현장 배경이 고정 적용 중입니다.'
                                            : '본사 등록 이미지 외에 위 5종 아키텍처 스킨도 자유롭게 선택할 수 있습니다.'}
                                    </p>
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
};
