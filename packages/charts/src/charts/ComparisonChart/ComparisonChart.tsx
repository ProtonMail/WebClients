import { useMemo } from 'react';
import type { AriaAttributes } from 'react';

import type { ChartData } from 'chart.js';

import { useReducedMotion } from '@proton/hooks/useReducedMotion';
import clsx from '@proton/utils/clsx';

import { useChartFont } from '../../font';
import { seriesFill } from '../../palette';
import { TREND_CHART_THRESHOLD_PLUGIN_ID } from '../../plugins/trendChartThreshold/trendChartThreshold';
import type { LineChartOptions } from '../../primitives/LineChart';
import { LineChart } from '../../primitives/LineChart';
import { useChartColors } from '../../theme';
import { useHtmlTooltip } from '../../tooltip/HtmlTooltip';
import { FILL_OR_FALL_BACK } from '../fillOrFallBack';
import type { ComparisonChartProps } from './ComparisonChart.types';

const ARRIVAL = { duration: 600, easing: 'easeOutQuart' } as const;

const LINE = {
    borderWidth: 2,
    hoverPointRadius: 4,
} as const;

const SOLID: number[] = [];

/** Room for the value axis, left of the plot, so it does not shift as the readings change. */
const VALUE_AXIS_WIDTH = 48;

export const ComparisonChart = ({
    labels,
    series,
    baseline,
    smooth = false,
    transformXAxisValue,
    transformYAxisValue,
    transformTooltipValue,
    renderTooltip,
    ariaLabel,
    className,
}: ComparisonChartProps) => {
    const colors = useChartColors();
    const font = useChartFont();
    const reducedMotion = useReducedMotion();
    const { tooltipOptions, tooltip } = useHtmlTooltip(renderTooltip);

    const data: ChartData<'line', (number | null)[], string> = useMemo(
        () => ({
            labels,
            datasets: series.map(({ name, values, fill }, index) => {
                const color = colors[fill ?? seriesFill(index)];

                return {
                    label: name,
                    data: values,
                    borderColor: color,
                    borderWidth: LINE.borderWidth,
                    cubicInterpolationMode: smooth ? 'monotone' : 'default',
                    spanGaps: false,
                    pointRadius: 0,
                    pointHoverRadius: LINE.hoverPointRadius,
                    pointBackgroundColor: color,
                    pointHoverBorderWidth: 0,
                };
            }),
        }),
        [labels, series, smooth, colors]
    );

    const accessibility: Pick<AriaAttributes, 'aria-hidden' | 'aria-label'> & { role?: 'img' } =
        ariaLabel === undefined ? { 'aria-hidden': true } : { role: 'img', 'aria-label': ariaLabel };

    const options: LineChartOptions = useMemo(
        () => ({
            responsive: true,
            maintainAspectRatio: false,
            animation: reducedMotion ? false : ARRIVAL,
            interaction: {
                mode: 'index',
                intersect: false,
            },
            plugins: {
                legend: { display: false },
                [TREND_CHART_THRESHOLD_PLUGIN_ID]: {
                    value: baseline,
                    color: colors.border,
                    dash: SOLID,
                },
                tooltip: {
                    titleFont: font,
                    bodyFont: font,
                    callbacks: {
                        label: ({ dataset, parsed: { y } }) => {
                            if (y === null) {
                                return '';
                            }
                            const value = transformTooltipValue === undefined ? String(y) : transformTooltipValue(y);
                            return `${dataset.label}: ${value}`;
                        },
                    },
                    filter: ({ parsed: { y } }) => y !== null,
                    ...tooltipOptions,
                },
            },
            scales: {
                x: {
                    grid: { display: false },
                    ticks: {
                        font,
                        maxRotation: 0,
                        autoSkip: transformXAxisValue === undefined,
                        color: colors.textWeak,
                        callback(value, index) {
                            const label = this.getLabelForValue(Number(value));

                            return transformXAxisValue === undefined ? label : transformXAxisValue(label, index);
                        },
                    },
                },
                y: {
                    border: { display: false },
                    grid: { color: colors.borderWeak, drawTicks: false },
                    afterFit: (axis) => {
                        axis.width = Math.max(VALUE_AXIS_WIDTH, axis.width);
                    },
                    ticks: {
                        font,
                        color: colors.textWeak,
                        callback(value) {
                            return transformYAxisValue === undefined
                                ? this.getLabelForValue(Number(value))
                                : transformYAxisValue(Number(value));
                        },
                    },
                },
            },
        }),
        [
            colors,
            font,
            baseline,
            transformXAxisValue,
            transformYAxisValue,
            transformTooltipValue,
            tooltipOptions,
            reducedMotion,
        ]
    );

    return (
        <div
            className={clsx('relative w-full h-full', className)}
            style={FILL_OR_FALL_BACK}
            data-testid="comparison-chart"
        >
            <LineChart {...accessibility} data={data} options={options} />
            {tooltip}
        </div>
    );
};
