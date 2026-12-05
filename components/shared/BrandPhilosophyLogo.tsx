import React from 'react';
import { PSI_BRAND, PSI_RIDGE_PATH, PSI_WORDMARK_PATH } from '../../lib/brand/ridgeline.mjs';

export type PsiBrandMarkVariant = 'primary' | 'reverse' | 'monochrome' | 'app';

interface BrandPhilosophyLogoProps {
    className?: string;
    variant?: PsiBrandMarkVariant;
    decorative?: boolean;
    lockup?: boolean;
}

export const BrandPhilosophyLogo: React.FC<BrandPhilosophyLogoProps> = ({
    className = 'w-10 h-10',
    variant = 'app',
    decorative = false,
    lockup = false,
}) => {
    const plate = variant === 'app' && !lockup;
    const reversed = variant === 'reverse' || plate;
    const markColor = variant === 'monochrome' ? 'currentColor' : reversed ? PSI_BRAND.paper : PSI_BRAND.forest;
    const letters = variant === 'monochrome' ? 'currentColor' : reversed ? PSI_BRAND.paper : PSI_BRAND.ink;

    return (
        <svg
            className={className}
            viewBox={lockup ? '0 0 182 64' : '0 0 64 64'}
            xmlns="http://www.w3.org/2000/svg"
            role={decorative ? undefined : 'img'}
            aria-hidden={decorative || undefined}
            aria-label={decorative ? undefined : PSI_BRAND.name}
        >
            {plate && <rect width="64" height="64" rx="13" fill={PSI_BRAND.dark} />}
            <path fill={markColor} fillRule="evenodd" d={PSI_RIDGE_PATH} transform={plate ? 'translate(7.04 7.04) scale(.78)' : undefined} />
            {lockup && <path transform="translate(73.5 10.7) scale(.69)" fill={letters} fillRule="evenodd" d={PSI_WORDMARK_PATH} />}
        </svg>
    );
};

export const PsiBrandMark = BrandPhilosophyLogo;
