import React from 'react';

interface ShellBackgroundProps {
    isDark?: boolean;
}

export const ShellBackground: React.FC<ShellBackgroundProps> = () => {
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

            {/* Fixed Viewport Sharp Prism Ribbons & Architectural Light Beams */}
            <div
                aria-hidden="true"
                className="psi-glass-backdrop pointer-events-none fixed inset-0 z-0 no-print"
            >
                <svg
                    className="psi-prism-svg h-full w-full"
                    viewBox="0 0 1600 1000"
                    preserveAspectRatio="xMidYMid slice"
                >
                    <defs>
                        <linearGradient id="psiPrismSapphire" x1="0%" y1="0%" x2="100%" y2="100%">
                            <stop offset="0%" stopColor="var(--psi-prism-1)" stopOpacity="0.88" />
                            <stop offset="50%" stopColor="var(--psi-prism-2)" stopOpacity="0.62" />
                            <stop offset="100%" stopColor="var(--psi-prism-3)" stopOpacity="0.18" />
                        </linearGradient>
                        <linearGradient id="psiPrismEmerald" x1="100%" y1="0%" x2="0%" y2="100%">
                            <stop offset="0%" stopColor="var(--psi-prism-2)" stopOpacity="0.80" />
                            <stop offset="55%" stopColor="var(--psi-prism-1)" stopOpacity="0.34" />
                            <stop offset="100%" stopColor="var(--psi-prism-4)" stopOpacity="0.08" />
                        </linearGradient>
                        <linearGradient id="psiPrismGold" x1="0%" y1="100%" x2="100%" y2="0%">
                            <stop offset="0%" stopColor="var(--psi-prism-gold)" stopOpacity="0.72" />
                            <stop offset="60%" stopColor="var(--psi-prism-gold)" stopOpacity="0.28" />
                            <stop offset="100%" stopColor="#ffffff" stopOpacity="0.05" />
                        </linearGradient>
                        <linearGradient id="psiPrismBeam" x1="0%" y1="0%" x2="100%" y2="0%">
                            <stop offset="0%" stopColor="#ffffff" stopOpacity="0" />
                            <stop offset="45%" stopColor="#ffffff" stopOpacity="0.72" />
                            <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
                        </linearGradient>
                    </defs>

                    {/* Architectural Crystal Ring Arcs */}
                    <circle
                        cx="1260"
                        cy="220"
                        r="310"
                        fill="none"
                        stroke="url(#psiPrismSapphire)"
                        strokeWidth="2.4"
                        opacity="0.75"
                    />
                    <circle
                        cx="1260"
                        cy="220"
                        r="210"
                        fill="none"
                        stroke="url(#psiPrismGold)"
                        strokeWidth="1.8"
                        opacity="0.78"
                    />
                    <circle
                        cx="220"
                        cy="840"
                        r="290"
                        fill="none"
                        stroke="url(#psiPrismEmerald)"
                        strokeWidth="2.2"
                        opacity="0.72"
                    />

                    {/* Crisp Diagonal Sapphire & Mint Silk Ribbons */}
                    <path
                        d="M -120 260 C 260 60, 560 440, 1020 190 C 1300 40, 1480 120, 1720 20 L 1720 140 C 1450 240, 1260 155, 980 305 C 530 545, 250 185, -120 385 Z"
                        fill="url(#psiPrismSapphire)"
                    />
                    <path
                        d="M -100 760 C 280 510, 660 890, 1140 570 C 1360 420, 1520 460, 1720 350 L 1720 455 C 1490 560, 1340 520, 1105 675 C 635 985, 275 615, -100 865 Z"
                        fill="url(#psiPrismEmerald)"
                    />
                    <path
                        d="M 140 1040 C 480 680, 920 790, 1290 420 C 1460 250, 1580 280, 1700 220"
                        fill="none"
                        stroke="url(#psiPrismGold)"
                        strokeWidth="26"
                        strokeLinecap="round"
                        opacity="0.68"
                    />

                    {/* Razor-Sharp Prism Light Rays for High-Contrast Blur Edge Recognition */}
                    <line
                        x1="-80"
                        y1="140"
                        x2="1680"
                        y2="520"
                        stroke="url(#psiPrismBeam)"
                        strokeWidth="3.5"
                    />
                    <line
                        x1="-40"
                        y1="560"
                        x2="1660"
                        y2="140"
                        stroke="url(#psiPrismSapphire)"
                        strokeWidth="2.5"
                    />
                    <line
                        x1="280"
                        y1="-40"
                        x2="1320"
                        y2="1040"
                        stroke="url(#psiPrismGold)"
                        strokeWidth="2"
                        opacity="0.72"
                    />
                </svg>
                <span className="psi-glass-grain" />
            </div>
        </>
    );
};
