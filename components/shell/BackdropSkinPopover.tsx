import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
    ACTIVE_SITE_CHANGED_EVENT,
    ACTIVE_SITE_STORAGE_KEY,
    BACKDROP_SKINS,
    BACKDROP_SKIN_CHANGED_EVENT,
    BACKDROP_SKIN_STORAGE_KEY,
    HQ_BACKDROP_CONFIG_STORAGE_KEY,
    getBackdropSkinMeta,
    resolveEffectiveBackdropState,
    setBackdropSkin,
    type BackdropAuthority,
    type BackdropSkinId,
    type EffectiveBackdropState,
} from '../../utils/backdropSkinUtils';

interface BackdropSkinPopoverProps {
    isDark: boolean;
    authority: BackdropAuthority;
    onOpenSkinSettings: () => void;
}

export const BackdropSkinPopover: React.FC<BackdropSkinPopoverProps> = ({
    authority,
    onOpenSkinSettings,
}) => {
    const [open, setOpen] = useState(false);
    const [backdropState, setBackdropState] = useState<EffectiveBackdropState>(() =>
        resolveEffectiveBackdropState({ authority }),
    );
    const [feedbackMessage, setFeedbackMessage] = useState<string>('');
    const [popoverCoords, setPopoverCoords] = useState<{ top: number; left: number; width: number }>({
        top: 72,
        left: 12,
        width: 292,
    });
    const containerRef = useRef<HTMLDivElement>(null);
    const popoverRef = useRef<HTMLDivElement>(null);

    const updatePopoverPosition = useCallback(() => {
        if (typeof window === 'undefined' || !containerRef.current) return;
        const rect = containerRef.current.getBoundingClientRect();
        const maxWidth = Math.min(296, Math.max(240, window.innerWidth - 24));
        const clampedLeft = Math.max(
            12,
            Math.min(rect.right - maxWidth, window.innerWidth - maxWidth - 12),
        );
        const clampedTop = Math.min(rect.bottom + 8, Math.max(12, window.innerHeight - 420));
        setPopoverCoords({ top: clampedTop, left: clampedLeft, width: maxWidth });
    }, []);

    useEffect(() => {
        const sync = () => {
            setBackdropState(resolveEffectiveBackdropState({ authority }));
        };
        const handleStorage = (event: StorageEvent) => {
            if (
                !event.key ||
                event.key === BACKDROP_SKIN_STORAGE_KEY ||
                event.key === HQ_BACKDROP_CONFIG_STORAGE_KEY ||
                event.key === ACTIVE_SITE_STORAGE_KEY ||
                event.key === 'psi_nexus_workspace_authority_v1'
            ) {
                sync();
            }
        };

        sync();
        window.addEventListener(BACKDROP_SKIN_CHANGED_EVENT, sync);
        window.addEventListener(ACTIVE_SITE_CHANGED_EVENT, sync);
        window.addEventListener('psi-nexus-authority-updated', sync);
        window.addEventListener('storage', handleStorage);
        return () => {
            window.removeEventListener(BACKDROP_SKIN_CHANGED_EVENT, sync);
            window.removeEventListener(ACTIVE_SITE_CHANGED_EVENT, sync);
            window.removeEventListener('psi-nexus-authority-updated', sync);
            window.removeEventListener('storage', handleStorage);
        };
    }, [authority]);

    useEffect(() => {
        if (!open) return;
        updatePopoverPosition();
        const onPointerDown = (event: PointerEvent) => {
            const target = event.target as Node;
            const insideTrigger = containerRef.current?.contains(target);
            const insidePopover = popoverRef.current?.contains(target);
            if (!insideTrigger && !insidePopover) {
                setOpen(false);
            }
        };
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') {
                setOpen(false);
            }
        };
        const onResize = () => updatePopoverPosition();
        document.addEventListener('pointerdown', onPointerDown);
        document.addEventListener('keydown', onKeyDown);
        window.addEventListener('resize', onResize);
        return () => {
            document.removeEventListener('pointerdown', onPointerDown);
            document.removeEventListener('keydown', onKeyDown);
            window.removeEventListener('resize', onResize);
        };
    }, [open, updatePopoverPosition]);

    const activeMeta = getBackdropSkinMeta(backdropState.effectiveSkin);
    const activeLabel =
        backdropState.effectiveSkin === 'custom-photo'
            ? backdropState.photoSource === 'site'
                ? '현장 사옥'
                : '본사 사옥'
            : activeMeta?.name || '아키텍처 블루프린트';

    const handleSelectSkin = (skinId: BackdropSkinId) => {
        const result = setBackdropSkin(skinId, { authority });
        if (!result.ok && result.reason) {
            setFeedbackMessage(result.reason);
            return;
        }
        setFeedbackMessage('');
        setOpen(false);
    };

    return (
        <div ref={containerRef} className="relative">
            <button
                type="button"
                onClick={() => setOpen((prev) => !prev)}
                aria-expanded={open}
                aria-haspopup="dialog"
                aria-label={`배경 스킨 변경 (현재: ${activeLabel})`}
                title={`배경 스킨: ${activeLabel}`}
                data-psi-skin-trigger="true"
                className="flex min-h-11 w-11 min-w-11 shrink-0 whitespace-nowrap items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-0 text-xs font-bold text-slate-700 transition-colors hover:border-blue-300 hover:bg-blue-50 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100 dark:hover:border-blue-500/60 dark:hover:bg-blue-500/10 sm:min-h-10 sm:w-auto sm:min-w-10 sm:px-2.5"
            >
                {backdropState.effectiveSkin === 'custom-photo' && backdropState.photoAsset ? (
                    <span
                        className="h-4 w-4 shrink-0 rounded-full border border-white/80 bg-cover bg-center shadow-sm"
                        style={{ backgroundImage: `url("${backdropState.photoAsset.dataUrl}")` }}
                        aria-hidden="true"
                    />
                ) : (
                    <span
                        className="psi-skin-swatch h-4 w-4 shrink-0 rounded-full border border-slate-400/50 shadow-sm dark:border-white/30"
                        data-swatch={
                            backdropState.effectiveSkin === 'custom-photo'
                                ? 'blueprint'
                                : backdropState.effectiveSkin
                        }
                        aria-hidden="true"
                    />
                )}
                <span className="hidden md:inline">스킨</span>
            </button>

            {open && typeof document !== 'undefined' && createPortal(
                <div
                    ref={popoverRef}
                    role="dialog"
                    aria-label="배경 스킨 빠른 전환"
                    style={{
                        position: 'fixed',
                        top: `${popoverCoords.top}px`,
                        left: `${popoverCoords.left}px`,
                        width: `${popoverCoords.width}px`,
                    }}
                    className="psi-skin-popover z-[90] rounded-2xl p-3 text-slate-900 shadow-2xl dark:text-slate-100"
                >
                    <div className="mb-2 flex items-center justify-between gap-2 px-1">
                        <div>
                            <p className="text-xs font-black tracking-tight text-slate-900 dark:text-white">
                                글래스 배경 스킨
                            </p>
                            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                                {backdropState.lockedByHq
                                    ? '본사 주관 사옥·현장 배경 고정 적용 중'
                                    : `현재: ${activeLabel}`}
                            </p>
                        </div>
                        <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-black ${
                                authority === 'hq'
                                    ? 'bg-blue-100 text-blue-800 dark:bg-blue-500/20 dark:text-blue-200'
                                    : 'bg-slate-200/80 text-slate-700 dark:bg-slate-700 dark:text-slate-200'
                            }`}
                        >
                            {authority === 'hq' ? '본사 주관' : '현장 보기'}
                        </span>
                    </div>

                    {feedbackMessage && (
                        <p className="mb-2 rounded-xl border border-amber-300/70 bg-amber-50/90 px-2.5 py-1.5 text-[11px] font-semibold text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-200">
                            {feedbackMessage}
                        </p>
                    )}

                    <div className="space-y-1">
                        {BACKDROP_SKINS.map((skin) => {
                            const isActive = backdropState.effectiveSkin === skin.id;
                            const isDisabled = backdropState.lockedByHq;
                            return (
                                <button
                                    key={skin.id}
                                    type="button"
                                    disabled={isDisabled}
                                    onClick={() => handleSelectSkin(skin.id)}
                                    aria-pressed={isActive}
                                    className={`flex w-full items-center gap-2.5 rounded-xl border px-2.5 py-2 text-left transition-all ${
                                        isActive
                                            ? 'border-blue-500/60 bg-blue-50/85 text-blue-950 dark:border-sky-400/60 dark:bg-sky-500/20 dark:text-white'
                                            : isDisabled
                                                ? 'cursor-not-allowed border-transparent opacity-55'
                                                : 'border-transparent hover:border-slate-300/70 hover:bg-white/70 dark:hover:border-slate-600/70 dark:hover:bg-slate-800/60'
                                    }`}
                                >
                                    <span
                                        className="psi-skin-swatch h-7 w-9 shrink-0 rounded-lg border border-slate-300/80 shadow-inner dark:border-white/20"
                                        data-swatch={skin.id}
                                        aria-hidden="true"
                                    />
                                    <span className="min-w-0 flex-1">
                                        <span className="flex items-center gap-1.5 text-xs font-extrabold leading-tight">
                                            <span className="truncate">{skin.name}</span>
                                            {skin.badge && (
                                                <span className="rounded bg-blue-600/15 px-1.5 py-0.5 text-[10px] font-black text-blue-700 dark:bg-sky-400/20 dark:text-sky-200">
                                                    {skin.badge}
                                                </span>
                                            )}
                                        </span>
                                        <span className="mt-0.5 block truncate text-[10.5px] font-medium text-slate-500 dark:text-slate-400">
                                            {skin.moodTag} · {skin.englishName}
                                        </span>
                                    </span>
                                    {isActive && (
                                        <span className="text-xs font-black text-blue-700 dark:text-sky-300" aria-hidden="true">
                                            ✓
                                        </span>
                                    )}
                                </button>
                            );
                        })}

                        {backdropState.photoAsset && (
                            <button
                                type="button"
                                onClick={() => handleSelectSkin('custom-photo')}
                                aria-pressed={backdropState.effectiveSkin === 'custom-photo'}
                                className={`flex w-full items-center gap-2.5 rounded-xl border px-2.5 py-2 text-left transition-all ${
                                    backdropState.effectiveSkin === 'custom-photo'
                                        ? 'border-blue-500/60 bg-blue-50/85 text-blue-950 dark:border-sky-400/60 dark:bg-sky-500/20 dark:text-white'
                                        : 'border-slate-200/80 bg-white/55 hover:border-blue-300 dark:border-slate-700 dark:bg-slate-800/45'
                                }`}
                            >
                                <span
                                    className="h-7 w-9 shrink-0 rounded-lg border border-slate-300/80 bg-cover bg-center shadow-inner dark:border-white/20"
                                    style={{ backgroundImage: `url("${backdropState.photoAsset.dataUrl}")` }}
                                    aria-hidden="true"
                                />
                                <span className="min-w-0 flex-1">
                                    <span className="flex items-center gap-1.5 text-xs font-extrabold leading-tight">
                                        <span className="truncate">{backdropState.photoAsset.scopeLabel}</span>
                                        <span className="rounded bg-emerald-600/15 px-1.5 py-0.5 text-[10px] font-black text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200">
                                            본사 등록
                                        </span>
                                    </span>
                                    <span className="mt-0.5 block truncate text-[10.5px] font-medium text-slate-500 dark:text-slate-400">
                                        사옥 · 현장 커스텀 이미지
                                    </span>
                                </span>
                                {backdropState.effectiveSkin === 'custom-photo' && (
                                    <span className="text-xs font-black text-blue-700 dark:text-sky-300" aria-hidden="true">
                                        ✓
                                    </span>
                                )}
                            </button>
                        )}
                    </div>

                    <div className="mt-2.5 border-t border-slate-200/80 pt-2 dark:border-slate-700/80">
                        <button
                            type="button"
                            onClick={() => {
                                setOpen(false);
                                onOpenSkinSettings();
                            }}
                            className="flex w-full items-center justify-between rounded-xl px-2.5 py-2 text-xs font-extrabold text-blue-800 transition-colors hover:bg-blue-50 dark:text-sky-300 dark:hover:bg-sky-500/15"
                        >
                            <span>사옥·현장 배경 관리</span>
                            <span className="flex items-center gap-1.5">
                                {authority === 'field' && (
                                    <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-bold text-slate-700 dark:bg-slate-700 dark:text-slate-200">
                                        본사 전용
                                    </span>
                                )}
                                <span aria-hidden="true">→</span>
                            </span>
                        </button>
                    </div>
                </div>,
                document.body,
            )}
        </div>
    );
};
