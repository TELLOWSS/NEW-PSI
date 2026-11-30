import React, { useEffect, useState } from 'react';
import {
    ACTIVE_SITE_CHANGED_EVENT,
    applyBackdropSkin,
    BACKDROP_SKIN_CHANGED_EVENT,
    HQ_BACKDROP_CONFIG_STORAGE_KEY,
    BACKDROP_SKIN_STORAGE_KEY,
    ACTIVE_SITE_STORAGE_KEY,
    resolveEffectiveBackdropState,
    type EffectiveBackdropState,
} from '../../utils/backdropSkinUtils';

interface ShellBackgroundProps {
    isDark?: boolean;
}

export const ShellBackground: React.FC<ShellBackgroundProps> = () => {
    const [backdropState, setBackdropState] = useState<EffectiveBackdropState>(() =>
        resolveEffectiveBackdropState(),
    );

    useEffect(() => {
        const syncBackdrop = () => {
            const next = resolveEffectiveBackdropState();
            applyBackdropSkin(next.effectiveSkin);
            setBackdropState(next);
        };

        const handleStorage = (event: StorageEvent) => {
            if (
                !event.key ||
                event.key === BACKDROP_SKIN_STORAGE_KEY ||
                event.key === HQ_BACKDROP_CONFIG_STORAGE_KEY ||
                event.key === ACTIVE_SITE_STORAGE_KEY ||
                event.key === 'psi_nexus_workspace_authority_v1'
            ) {
                syncBackdrop();
            }
        };

        syncBackdrop();
        window.addEventListener(BACKDROP_SKIN_CHANGED_EVENT, syncBackdrop);
        window.addEventListener(ACTIVE_SITE_CHANGED_EVENT, syncBackdrop);
        window.addEventListener('psi-nexus-authority-updated', syncBackdrop);
        window.addEventListener('storage', handleStorage);

        return () => {
            window.removeEventListener(BACKDROP_SKIN_CHANGED_EVENT, syncBackdrop);
            window.removeEventListener(ACTIVE_SITE_CHANGED_EVENT, syncBackdrop);
            window.removeEventListener('psi-nexus-authority-updated', syncBackdrop);
            window.removeEventListener('storage', handleStorage);
        };
    }, []);

    const { effectiveSkin, photoAsset } = backdropState;

    return (
        <>
            {/* Hidden SVG Optical Lens Filter for Apple Liquid Glass Refraction */}
            <svg
                aria-hidden="true"
                className="psi-liquid-filter-defs no-print"
                width="0"
                height="0"
                focusable="false"
            >
                <defs>
                    <filter
                        id="psi-liquid-glass-lens"
                        x="-10%"
                        y="-10%"
                        width="120%"
                        height="120%"
                        colorInterpolationFilters="sRGB"
                    >
                        <feTurbulence
                            type="fractalNoise"
                            baseFrequency="0.008 0.012"
                            numOctaves="2"
                            seed="7"
                            result="noise"
                        />
                        <feGaussianBlur in="noise" stdDeviation="2.5" result="softNoise" />
                        <feDisplacementMap
                            in="SourceGraphic"
                            in2="softNoise"
                            scale="14"
                            xChannelSelector="R"
                            yChannelSelector="G"
                        />
                    </filter>
                </defs>
            </svg>

            {/* Fixed Viewport Architectural Skin & HQ Site Photo Backdrop */}
            <div
                aria-hidden="true"
                data-backdrop-skin={effectiveSkin}
                className="psi-glass-backdrop pointer-events-none fixed inset-0 z-0 no-print"
            >
                {effectiveSkin === 'custom-photo' && photoAsset ? (
                    <>
                        <div
                            className="psi-backdrop-photo-layer"
                            style={{ backgroundImage: `url("${photoAsset.dataUrl}")` }}
                        />
                        <div
                            className="psi-backdrop-photo-veil"
                            data-veil={photoAsset.veilStrength}
                        />
                    </>
                ) : (
                    <svg
                        className="psi-prism-svg h-full w-full"
                        viewBox="0 0 1600 1000"
                        preserveAspectRatio="xMidYMid slice"
                    >
                        <defs>
                            <pattern
                                id="psiCadSubGrid"
                                width="48"
                                height="48"
                                patternUnits="userSpaceOnUse"
                            >
                                <path
                                    d="M 48 0 L 0 0 0 48"
                                    fill="none"
                                    stroke="var(--psi-prism-1)"
                                    strokeWidth="0.65"
                                    strokeOpacity="0.13"
                                />
                            </pattern>
                            <pattern
                                id="psiCadMajorGrid"
                                width="192"
                                height="192"
                                patternUnits="userSpaceOnUse"
                            >
                                <rect width="192" height="192" fill="url(#psiCadSubGrid)" />
                                <path
                                    d="M 192 0 L 0 0 0 192"
                                    fill="none"
                                    stroke="var(--psi-prism-1)"
                                    strokeWidth="1.05"
                                    strokeOpacity="0.22"
                                />
                                <path
                                    d="M 0 -5 L 0 5 M -5 0 L 5 0 M 192 -5 L 192 5 M 187 0 L 197 0 M 0 187 L 0 197 M -5 192 L 5 192"
                                    fill="none"
                                    stroke="var(--psi-prism-2)"
                                    strokeWidth="1.15"
                                    strokeOpacity="0.34"
                                />
                            </pattern>

                            <pattern
                                id="psiFlutedColumns"
                                width="36"
                                height="36"
                                patternUnits="userSpaceOnUse"
                            >
                                <line
                                    x1="0"
                                    y1="0"
                                    x2="0"
                                    y2="36"
                                    stroke="var(--psi-prism-1)"
                                    strokeWidth="1"
                                    strokeOpacity="0.10"
                                />
                                <line
                                    x1="18"
                                    y1="0"
                                    x2="18"
                                    y2="36"
                                    stroke="var(--psi-prism-gold)"
                                    strokeWidth="0.6"
                                    strokeOpacity="0.08"
                                />
                            </pattern>

                            <linearGradient id="psiPorcelainPlane" x1="0%" y1="0%" x2="100%" y2="100%">
                                <stop offset="0%" stopColor="#ffffff" stopOpacity="0.45" />
                                <stop offset="50%" stopColor="var(--psi-prism-2)" stopOpacity="0.12" />
                                <stop offset="100%" stopColor="#ffffff" stopOpacity="0.02" />
                            </linearGradient>

                            <linearGradient id="psiAuroraRibbon" x1="0%" y1="0%" x2="100%" y2="100%">
                                <stop offset="0%" stopColor="var(--psi-prism-1)" stopOpacity="0.18" />
                                <stop offset="55%" stopColor="var(--psi-prism-2)" stopOpacity="0.14" />
                                <stop offset="100%" stopColor="var(--psi-prism-gold)" stopOpacity="0.08" />
                            </linearGradient>
                        </defs>

                        {effectiveSkin === 'blueprint' && (
                            <g className="psi-skin-layer-blueprint">
                                <rect width="1600" height="1000" fill="url(#psiCadMajorGrid)" />
                                <line
                                    x1="-40"
                                    y1="260"
                                    x2="1640"
                                    y2="260"
                                    stroke="var(--psi-prism-1)"
                                    strokeWidth="1"
                                    strokeDasharray="6 6"
                                    strokeOpacity="0.24"
                                />
                                <line
                                    x1="1180"
                                    y1="-40"
                                    x2="1180"
                                    y2="1040"
                                    stroke="var(--psi-prism-2)"
                                    strokeWidth="1"
                                    strokeDasharray="4 8"
                                    strokeOpacity="0.24"
                                />
                                <circle
                                    cx="1180"
                                    cy="260"
                                    r="220"
                                    fill="none"
                                    stroke="var(--psi-prism-1)"
                                    strokeWidth="1.25"
                                    strokeOpacity="0.22"
                                />
                                <circle
                                    cx="1180"
                                    cy="260"
                                    r="330"
                                    fill="none"
                                    stroke="var(--psi-prism-2)"
                                    strokeWidth="0.9"
                                    strokeDasharray="3 7"
                                    strokeOpacity="0.22"
                                />
                                <circle
                                    cx="240"
                                    cy="820"
                                    r="190"
                                    fill="none"
                                    stroke="var(--psi-prism-gold)"
                                    strokeWidth="1"
                                    strokeOpacity="0.22"
                                />
                                <line
                                    x1="940"
                                    y1="500"
                                    x2="1420"
                                    y2="20"
                                    stroke="var(--psi-prism-1)"
                                    strokeWidth="1"
                                    strokeOpacity="0.18"
                                />
                            </g>
                        )}

                        {effectiveSkin === 'porcelain' && (
                            <g className="psi-skin-layer-porcelain">
                                <polygon
                                    points="-80,0 740,0 380,1000 -80,1000"
                                    fill="url(#psiPorcelainPlane)"
                                />
                                <polygon
                                    points="980,0 1680,0 1680,1000 620,1000"
                                    fill="url(#psiPorcelainPlane)"
                                    opacity="0.72"
                                />
                                <line
                                    x1="740"
                                    y1="0"
                                    x2="380"
                                    y2="1000"
                                    stroke="var(--psi-prism-2)"
                                    strokeWidth="1"
                                    strokeOpacity="0.24"
                                />
                                <line
                                    x1="980"
                                    y1="0"
                                    x2="620"
                                    y2="1000"
                                    stroke="#ffffff"
                                    strokeWidth="1.5"
                                    strokeOpacity="0.45"
                                />
                            </g>
                        )}

                        {effectiveSkin === 'champagne' && (
                            <g className="psi-skin-layer-champagne">
                                <rect width="1600" height="1000" fill="url(#psiFlutedColumns)" />
                                <circle
                                    cx="1260"
                                    cy="240"
                                    r="300"
                                    fill="none"
                                    stroke="var(--psi-prism-gold)"
                                    strokeWidth="1.25"
                                    strokeOpacity="0.24"
                                />
                                <line
                                    x1="0"
                                    y1="720"
                                    x2="1600"
                                    y2="460"
                                    stroke="var(--psi-prism-2)"
                                    strokeWidth="1.2"
                                    strokeOpacity="0.22"
                                />
                            </g>
                        )}

                        {effectiveSkin === 'aurora' && (
                            <g className="psi-skin-layer-aurora">
                                <path
                                    d="M -120 340 C 260 220, 620 430, 1040 270 C 1280 180, 1480 240, 1720 140 L 1720 420 C 1450 510, 1220 420, 960 520 C 560 660, 220 460, -120 560 Z"
                                    fill="url(#psiAuroraRibbon)"
                                />
                                <circle
                                    cx="1220"
                                    cy="260"
                                    r="280"
                                    fill="none"
                                    stroke="var(--psi-prism-2)"
                                    strokeWidth="1"
                                    strokeOpacity="0.20"
                                />
                            </g>
                        )}
                    </svg>
                )}
                <span className="psi-glass-grain" />
            </div>
        </>
    );
};
