import type { ReactNode } from 'react';

import clsx from '@proton/utils/clsx';

import './ProgressRing.scss';

/** A radius of 15.915 gives a circumference of 100, so `progress` is the dash length as is. */
const BOX = 35.83098862;
const CENTRE = BOX / 2;
const RADIUS = 15.91549431;

export type ProgressRingTone = 'success' | 'warning' | 'danger' | 'current';

export interface ProgressRingProps {
    /** Percentage of the ring to fill, from 0 to 100. */
    progress: number;
    /** Width and height in pixels. */
    size?: number;
    /**
     * Ring thickness in pixels. Without it the ring is 3 viewbox units thick, a twelfth of `size`.
     */
    strokeWidth?: number;
    /** Rounds the ends of the filled arc. */
    rounded?: boolean;
    /** `current` draws the ring in the text colour, over a faint track of the same colour. */
    tone?: ProgressRingTone;
    className?: string;
    /** Drawn over the ring, in its `0 0 35.83 35.83` viewbox. */
    children?: ReactNode;
}

export const ProgressRing = ({
    progress,
    size = 32,
    strokeWidth,
    rounded = false,
    tone = 'success',
    className,
    children,
}: ProgressRingProps) => {
    const stroke = strokeWidth === undefined ? undefined : (strokeWidth * BOX) / size;
    const radius = stroke === undefined ? RADIUS : (BOX - stroke) / 2;
    const style = stroke === undefined ? undefined : { strokeWidth: stroke };

    return (
        <svg
            viewBox={`0 0 ${BOX} ${BOX}`}
            className={clsx('progress-ring', tone !== 'success' && `progress-ring--${tone}`, className)}
            width={size}
            height={size}
            xmlns="http://www.w3.org/2000/svg"
        >
            <circle className="progress-ring-track" pathLength={100} cx={CENTRE} cy={CENTRE} r={radius} style={style} />
            <circle
                className="progress-ring-arc"
                pathLength={100}
                strokeDasharray={`${progress}, 100`}
                strokeLinecap={rounded ? 'round' : 'butt'}
                cx={CENTRE}
                cy={CENTRE}
                r={radius}
                style={style}
            />
            {children}
        </svg>
    );
};
