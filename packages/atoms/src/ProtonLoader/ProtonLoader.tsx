import type { ComponentPropsWithoutRef } from 'react';

import clsx from '@proton/utils/clsx';

import './ProtonLoader.scss';

export enum ProtonLoaderType {
    Default = 'default',
    Negative = 'negative',
}

export interface ProtonLoaderProps extends ComponentPropsWithoutRef<'svg'> {
    type?: ProtonLoaderType;
}

const logoPath =
    'M5.88 41.353v14.56H16.1V41.985a5.11 5.11 0 015.11-5.11h10.479a18.436 18.436 0 0018.435-18.437A18.434 18.434 0 0031.69 0H5.88v18.2H16.1V9.618h14.897a8.723 8.723 0 110 17.445H20.166A14.281 14.281 0 005.88 41.353z';

const defaultColors = {
    fill: '#6D4AFF',
    stopColor: '#FFFFFF',
    stopColor2: '#6D4BFD',
};

const negativeColors = {
    fill: '#FFFFFF',
    stopColor: '#6D4AFF',
    stopColor2: '#FFFFFF',
};

export const ProtonLoader = ({ className, type = ProtonLoaderType.Default, ...rest }: ProtonLoaderProps) => {
    const colors = type === 'negative' ? negativeColors : defaultColors;
    const logoId = `p-logo-${type}`;
    const logoGradientId = `p-logo-gradient-${type}`;
    const gradientId = `p-gradient-${type}`;
    const lightGradientId = `p-light-gradient-${type}`;
    const lightClipId = `p-light-clip-${type}`;
    return (
        // The P is drawn on a 56-unit square. The viewBox adds 1 unit of empty space around it, and the size and margin
        // make up for it, so the P keeps its size and position.
        <svg
            xmlns="http://www.w3.org/2000/svg"
            width="58"
            height="58"
            fill="none"
            viewBox="-1 -1 58 58"
            aria-hidden="true"
            data-proton-loader
            className={clsx(['w-custom', className])}
            style={{ '--w-custom': 'calc(10em * 58 / 56)', margin: 'calc(-10em / 56)' }}
            {...rest}
        >
            <path id={logoId} fill={colors.fill} d={logoPath} />
            <path
                id={logoGradientId}
                fill={`url(#${gradientId})`}
                d="M21.207 36.873A15.328 15.328 0 005.88 52.2v3.712H16.1V41.983a5.11 5.11 0 015.107-5.11z"
            />
            {/* While the light animates, Chromium draws it as its own layer, which can leave a faint line along the
                SVG's edges at some zoom levels. The clip path, and the empty space around the P, keep the light away from them. */}
            <g clipPath={`url(#${lightClipId})`}>
                <circle className="proton-loader-light" cx="40" cy="-52" r="50" fill={`url(#${lightGradientId})`} />
            </g>
            <defs>
                <clipPath id={lightClipId}>
                    <path d={logoPath} />
                </clipPath>
                <radialGradient id={lightGradientId}>
                    <stop stopColor={colors.stopColor} stopOpacity=".5" />
                    <stop stopColor={colors.stopColor} stopOpacity="0" offset="1" />
                </radialGradient>
                <linearGradient id={gradientId} x1="13" x2="13" y1="53" y2="32" gradientUnits="userSpaceOnUse">
                    <stop stopColor={colors.stopColor2} />
                    <stop stopColor="#1C0554" offset="1" />
                </linearGradient>
            </defs>
        </svg>
    );
};
