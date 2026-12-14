import type { CSSProperties } from 'react';

import { useIsNgc } from '../../hooks/useIsNgc';

export type ThemeSvgSize = 'small' | 'medium-wide' | 'medium' | 'large';
/** Colors of the NGC uplift thumbnail: the canvas around the app, the sidebar, the main panel and its border */
export type ThemeSvgNgcColors = {
    canvas: string;
    prominent: string;
    standard: string;
    primary: string;
    weak: string;
    border: string;
};
export type ThemeSvgColors = {
    prominent: string;
    standard: string;
    primary: string;
    weak: string;
    /** Only themes with an NGC thumbnail define it, the others keep the classic one */
    ngc?: ThemeSvgNgcColors;
};

interface Props {
    size?: ThemeSvgSize;
    colors: ThemeSvgColors;
    className?: string;
    style?: CSSProperties;
}

const ThemeSvg = ({ size = 'medium-wide', colors, className, style }: Props) => {
    const isNgc = useIsNgc();

    if (isNgc && colors.ngc) {
        const { canvas, prominent, standard, primary, weak, border } = colors.ngc;

        // The selected ring is drawn by the card around the thumbnail, so it is not part of the SVG
        return (
            <svg xmlns="http://www.w3.org/2000/svg" className={className} style={style} fill="none" viewBox="0 0 74 48">
                <rect width="74" height="48" fill={canvas} />
                <rect x="5" y="5" width="22" height="38" rx="4" fill={prominent} />
                <rect x="9" y="9" width="14" height="4" rx="2" fill={primary} />
                <rect x="9" y="18" width="4" height="1" rx="0.5" fill={weak} />
                <rect x="9" y="21" width="14" height="2" rx="1" fill={weak} fillOpacity="0.08" />
                <rect x="9" y="25" width="14" height="2" rx="1" fill={weak} fillOpacity="0.06" />
                <rect x="30.5" y="5.5" width="38" height="37" rx="3.5" fill={standard} stroke={border} />
                <rect x="34" y="9" width="20" height="4" rx="2" fill={canvas} />
            </svg>
        );
    }

    const dimensions = {
        small: { width: 50, height: 32 },
        'medium-wide': { width: 106, height: 44 },
        medium: { width: 106, height: 66 },
        large: { width: 122, height: 57 },
    }[size];

    return (
        <svg
            xmlns="http://www.w3.org/2000/svg"
            className={className}
            style={style}
            fill="none"
            viewBox={`0 0 ${dimensions.width} ${dimensions.height}`}
        >
            <path fill={colors.standard} d={`M0 0h${dimensions.width}v${dimensions.height}H0z`} />
            <path fill={colors.prominent} d={`M0 0h36v${dimensions.height}H0z`} />
            <rect width="20" height="4" x="8" y="8" fill={colors.primary} rx="2" ry="2" />
            <g fill={colors.weak}>
                <rect width="12" height="2" x="8" y="16" rx="1" ry="1" />
                <rect width="16" height="2" x="8" y="20" rx="1" ry="1" opacity="0.75" />
                <rect width="12" height="2" x="8" y="24" rx="1" ry="1" opacity="0.5" />
            </g>
        </svg>
    );
};

export default ThemeSvg;
