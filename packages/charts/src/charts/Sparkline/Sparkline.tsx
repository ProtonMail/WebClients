import { useMemo } from 'react';
import type { AriaAttributes } from 'react';

import { color as parseColor } from 'chart.js/helpers';

import { useReducedMotion } from '@proton/hooks/useReducedMotion';
import clsx from '@proton/utils/clsx';

import type { LineChartOptions } from '../../primitives/LineChart';
import { LineChart } from '../../primitives/LineChart';
import type { FillColor } from '../../theme';
import { useChartColors } from '../../theme';
import { FILL_OR_FALL_BACK } from '../fillOrFallBack';

export type { FillColor };

export interface SparklineProps {
    /** The readings, oldest first. A missed reading is `null`, and the line carries across it. */
    data: (number | null)[];
    /** What the line means. Defaults to primary. */
    fill?: FillColor;
    /** Whether the area beneath the line is shaded in a faint tint of its colour. Off by default. */
    area?: boolean;
    /** How thick the line is drawn, in pixels. Defaults to 2. */
    borderWidth?: number;
    /** How much the line is smoothed between points, 0 for straight segments. Defaults to 0. */
    tension?: number;
    /**
     * What the line is, for assistive tech. A canvas carries no text, so it is hidden from a screen reader
     * unless a caller names it here.
     */
    ariaLabel?: string;
    className?: string;
}

const AREA_ALPHA = 0.15;

export const Sparkline = ({
    data,
    fill = 'primary',
    area = false,
    borderWidth = 2,
    tension = 0,
    ariaLabel,
    className,
}: SparklineProps) => {
    const colors = useChartColors();
    const reducedMotion = useReducedMotion();
    const color = colors[fill];

    const accessibility: Pick<AriaAttributes, 'aria-hidden' | 'aria-label'> & { role?: 'img' } =
        ariaLabel === undefined ? { 'aria-hidden': true } : { role: 'img', 'aria-label': ariaLabel };

    const options: LineChartOptions = useMemo(
        () => ({
            responsive: true,
            maintainAspectRatio: false,
            events: [],
            ...(reducedMotion ? { animation: false } : {}),
            plugins: {
                tooltip: { enabled: false },
            },
            scales: {
                x: { display: false },
                y: { display: false },
            },
        }),
        [reducedMotion]
    );

    return (
        <div className={clsx('w-full h-full', className)} style={FILL_OR_FALL_BACK} data-testid="sparkline">
            <LineChart
                {...accessibility}
                data={{
                    labels: data.map((_, index) => String(index)),
                    datasets: [
                        {
                            data,
                            spanGaps: true,
                            borderColor: color,
                            backgroundColor: parseColor(color)?.alpha(AREA_ALPHA)?.rgbString() ?? color,
                            borderWidth,
                            fill: area,
                            tension,
                            pointRadius: 0,
                        },
                    ],
                }}
                options={options}
            />
        </div>
    );
};
