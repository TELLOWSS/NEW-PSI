import React, { useId } from 'react';

export type PsiBrandMarkVariant = 'sapphire' | 'gold' | 'monochrome';

interface BrandPhilosophyLogoProps {
    className?: string;
    variant?: PsiBrandMarkVariant;
}

export const BrandPhilosophyLogo: React.FC<BrandPhilosophyLogoProps> = ({
    className = 'w-10 h-10',
    variant = 'sapphire',
}) => {
    const uid = useId().replace(/:/g, '');
    const plateGradId = `psi-plate-${uid}`;
    const rimGradId = `psi-rim-${uid}`;
    const accentGradId = `psi-accent-${uid}`;

    const isMonochrome = variant === 'monochrome';
    const isGold = variant === 'gold';

    return (
        <svg
            className={className}
            viewBox="0 0 48 48"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-label="PSI 안전지능 통합 마크"
        >
            <defs>
                <linearGradient id={plateGradId} x1="6" y1="4" x2="42" y2="44" gradientUnits="userSpaceOnUse">
                    {isGold ? (
                        <>
                            <stop offset="0%" stopColor="#162233" />
                            <stop offset="52%" stopColor="#0f1a29" />
                            <stop offset="100%" stopColor="#08101c" />
                        </>
                    ) : (
                        <>
                            <stop offset="0%" stopColor="#154785" />
                            <stop offset="55%" stopColor="#0e305f" />
                            <stop offset="100%" stopColor="#081d3d" />
                        </>
                    )}
                </linearGradient>
                <linearGradient id={rimGradId} x1="8" y1="4" x2="40" y2="44" gradientUnits="userSpaceOnUse">
                    <stop offset="0%" stopColor={isGold ? '#fde6b1' : '#ffffff'} stopOpacity={isGold ? '0.88' : '0.78'} />
                    <stop offset="55%" stopColor={isGold ? '#d9973b' : '#7dd3fc'} stopOpacity="0.45" />
                    <stop offset="100%" stopColor={isGold ? '#926023' : '#1d4ed8'} stopOpacity="0.65" />
                </linearGradient>
                <linearGradient id={accentGradId} x1="14" y1="12" x2="34" y2="36" gradientUnits="userSpaceOnUse">
                    {isGold ? (
                        <>
                            <stop offset="0%" stopColor="#fff3d6" />
                            <stop offset="50%" stopColor="#f3c169" />
                            <stop offset="100%" stopColor="#d48c32" />
                        </>
                    ) : (
                        <>
                            <stop offset="0%" stopColor="#ffffff" />
                            <stop offset="100%" stopColor="#dbeafe" />
                        </>
                    )}
                </linearGradient>
            </defs>

            {/* Architectural Chamfered Shield Base */}
            <path
                d="M24 3L41 10.5L42.5 25.5C42.5 34.8 34.6 42.1 24 45C13.4 42.1 5.5 34.8 5.5 25.5L7 10.5L24 3Z"
                fill={isMonochrome ? 'none' : `url(#${plateGradId})`}
                stroke={isMonochrome ? '#0f172a' : `url(#${rimGradId})`}
                strokeWidth={isMonochrome ? '2' : '1.4'}
                strokeLinejoin="round"
            />

            {/* Inner Architectural Facet Bevel */}
            <path
                d="M24 6.4L37.8 12.6L39 25.1C39 32.5 32.5 38.4 24 41C15.5 38.4 9 32.5 9 25.1L10.2 12.6L24 6.4Z"
                stroke={isMonochrome ? '#64748b' : isGold ? '#f3c169' : '#bae6fd'}
                strokeOpacity={isMonochrome ? '0.45' : '0.26'}
                strokeWidth="0.9"
                strokeLinejoin="round"
            />

            {/* Precision Geometric PSI Trident (Ψ) */}
            <path
                d="M24 14.5V35.5"
                stroke={isMonochrome ? '#0f172a' : `url(#${accentGradId})`}
                strokeWidth="2.8"
                strokeLinecap="round"
            />
            <path
                d="M14.5 18C14.5 25.8 18.7 29.4 24 29.4C29.3 29.4 33.5 25.8 33.5 18"
                stroke={isMonochrome ? '#0f172a' : `url(#${accentGradId})`}
                strokeWidth="2.7"
                strokeLinecap="round"
            />
            <path
                d="M20.5 35.5H27.5"
                stroke={isMonochrome ? '#0f172a' : `url(#${accentGradId})`}
                strokeWidth="2.2"
                strokeLinecap="round"
            />

            {/* Intelligence Core Spark */}
            <path
                d="M24 9.6L26.5 12.3L24 15L21.5 12.3L24 9.6Z"
                fill={isMonochrome ? '#0f172a' : isGold ? '#fff6e0' : '#f4c572'}
            />
        </svg>
    );
};

export const PsiBrandMark = BrandPhilosophyLogo;
