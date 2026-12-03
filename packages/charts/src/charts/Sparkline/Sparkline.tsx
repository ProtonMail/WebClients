import { useMemo } from 'react';
import type { AriaAttributes } from 'react';

import { color as parseColor } from 'chart.js/helpers';

import { useReducedMotion } from '@proton/hooks/useReducedMotion';
import clsx from '@proton/utils/clsx';

import type { LineChartOptions } from '../../primitives/LineChart';
import { LineChart } from '../../primitives/LineChart';
import type { FillColor } from '../../theme';
import { useChartColors } from '../../theme';
import type { RenderTooltip } from '../../tooltip/HtmlTooltip';
import { useHtmlTooltip } from '../../tooltip/HtmlTooltip';
import { FILL_OR_FALL_BACK } from '../fillOrFallBack';

export type { FillColor, RenderTooltip };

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
     * Renders a tooltip for the reading under the pointer, which the line then marks with a dot. The line
     * ignores the pointer without it. The label handed over is the reading's position, as a string.
     */
    renderTooltip?: RenderTooltip;
    /**
     * What the line is, for assistive tech. A canvas carries no text, so it is hidden from a screen reader
     * unless a caller names it here.
     */
    ariaLabel?: string;
    className?: string;
}

const AREA_ALPHA = 0.15;

const HOVER_POINT_RADIUS = 3;

export const Sparkline = ({
    data,
    fill = 'primary',
    area = false,
    borderWidth = 2,
    tension = 0,
    renderTooltip,
    ariaLabel,
    className,
}: SparklineProps) => {
    const colors = useChartColors();
    const reducedMotion = useReducedMotion();
    const color = colors[fill];
    const { tooltipOptions, tooltip } = useHtmlTooltip(renderTooltip);
    const hoverable = renderTooltip !== undefined;

    const accessibility: Pick<AriaAttributes, 'aria-hidden' | 'aria-label'> & { role?: 'img' } =
        ariaLabel === undefined ? { 'aria-hidden': true } : { role: 'img', 'aria-label': ariaLabel };

    const options: LineChartOptions = useMemo(
        () => ({
            responsive: true,
            maintainAspectRatio: false,
            ...(hoverable ? { interaction: { mode: 'index', intersect: false } } : { events: [] }),
            ...(reducedMotion ? { animation: false } : {}),
            plugins: {
                tooltip: { enabled: false, ...tooltipOptions },
            },
            scales: {
                x: { display: false },
                y: { display: false },
            },
        }),
        [hoverable, tooltipOptions, reducedMotion]
    );

    return (
        <div className={clsx('relative w-full h-full', className)} style={FILL_OR_FALL_BACK} data-testid="sparkline">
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
                            pointHoverRadius: hoverable ? HOVER_POINT_RADIUS : 0,
                            pointBackgroundColor: color,
                            pointHoverBorderWidth: 0,
                        },
                    ],
                }}
                options={options}
            />
            {tooltip}
        </div>
    );
};
