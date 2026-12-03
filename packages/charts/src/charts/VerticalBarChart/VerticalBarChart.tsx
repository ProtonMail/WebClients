import { useMemo } from 'react';
import type { AriaAttributes } from 'react';

import { useReducedMotion } from '@proton/hooks/useReducedMotion';
import clsx from '@proton/utils/clsx';

import { TREND_CHART_PLACEHOLDER_TICKS_PLUGIN_ID } from '../../plugins/trendChartPlaceholderTicks/trendChartPlaceholderTicks';
import type { BarChartOptions } from '../../primitives/BarChart';
import { BarChart } from '../../primitives/BarChart';
import { useChartColors } from '../../theme';
import { FILL_OR_FALL_BACK } from '../fillOrFallBack';
import type { ColumnSeries, VerticalBarChartProps } from './VerticalBarChart.types';
import {
    ARRIVAL,
    COLUMN,
    NO_LABEL,
    SKELETON_LABELS,
    SKELETON_SERIES,
    VALUE_AXIS_WIDTH,
    VALUE_TICKS,
} from './constants';

import './VerticalBarChart.scss';

const NO_LABELS: string[] = [];

const NO_SERIES: ColumnSeries[] = [];

const NO_HIGHLIGHTS: number[] = [];

export const VerticalBarChart = ({
    mode = 'view',
    labels,
    series,
    highlightedIndexes = NO_HIGHLIGHTS,
    highlightFill = 'warning',
    transformXAxisValue,
    transformTooltipValue,
    ariaLabel,
    className,
}: VerticalBarChartProps) => {
    const colors = useChartColors();
    const reducedMotion = useReducedMotion();
    const isLoading = mode === 'load';
    const columnLabels = isLoading ? SKELETON_LABELS : (labels ?? NO_LABELS);
    const stack = isLoading ? SKELETON_SERIES : (series ?? NO_SERIES);

    const highlightedKey = highlightedIndexes.join();

    const datasets = useMemo(() => {
        const highlighted = new Set(highlightedIndexes);
        const topmost = stack.length - 1;

        return stack.map(({ name, values, fill }, stackIndex) => {
            const columnColors = values.map((_value, index) => {
                if (isLoading) {
                    return colors.border;
                }
                return colors[highlighted.has(index) ? highlightFill : fill];
            });

            return {
                label: name,
                data: values,
                backgroundColor: columnColors,
                hoverBackgroundColor: columnColors,
                borderRadius: stackIndex === topmost ? COLUMN.radius : 0,
                borderSkipped: 'start' as const,
                maxBarThickness: COLUMN.maxThickness,
                categoryPercentage: COLUMN.categoryPercentage,
                barPercentage: COLUMN.barPercentage,
            };
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on the contents of highlightedIndexes, deliberately
    }, [stack, highlightedKey, highlightFill, colors, isLoading]);

    const accessibility: Pick<AriaAttributes, 'aria-hidden' | 'aria-label'> & { role?: 'img' } =
        ariaLabel === undefined ? { 'aria-hidden': true } : { role: 'img', 'aria-label': ariaLabel };

    const options: BarChartOptions = useMemo(
        () => ({
            responsive: true,
            maintainAspectRatio: false,
            animation: isLoading || reducedMotion ? false : ARRIVAL,
            interaction: {
                mode: 'index',
                intersect: false,
            },
            plugins: {
                legend: { display: false },
                [TREND_CHART_PLACEHOLDER_TICKS_PLUGIN_ID]: {
                    enabled: isLoading,
                    color: colors.primary,
                },
                tooltip: {
                    enabled: !isLoading,
                    callbacks: {
                        label: ({ dataset, parsed: { y } }) => {
                            if (y === null) {
                                return '';
                            }
                            const value = transformTooltipValue === undefined ? String(y) : transformTooltipValue(y);
                            return dataset.label ? `${dataset.label}: ${value}` : value;
                        },
                    },
                },
            },
            scales: {
                x: {
                    stacked: true,
                    grid: { display: false },
                    ticks: {
                        maxRotation: 0,
                        autoSkip: false,
                        color: colors.textWeak,
                        callback(value, index) {
                            if (isLoading) {
                                return NO_LABEL;
                            }

                            const label = this.getLabelForValue(Number(value));

                            return transformXAxisValue === undefined ? label : transformXAxisValue(label, index);
                        },
                    },
                },
                y: {
                    stacked: true,
                    beginAtZero: true,
                    border: { display: false },
                    grid: { color: colors.borderWeak, drawTicks: false },
                    afterFit: (axis) => {
                        axis.width = Math.max(VALUE_AXIS_WIDTH, axis.width);
                    },
                    ticks: {
                        maxTicksLimit: VALUE_TICKS + 1,
                        color: colors.textWeak,
                        callback(value) {
                            return isLoading ? NO_LABEL : this.getLabelForValue(Number(value));
                        },
                    },
                },
            },
        }),
        [colors, transformXAxisValue, transformTooltipValue, isLoading, reducedMotion]
    );

    return (
        <div
            className={clsx('vertical-bar-chart w-full h-full', isLoading && 'vertical-bar-chart--loading', className)}
            style={FILL_OR_FALL_BACK}
            data-testid="vertical-bar-chart"
        >
            <BarChart {...accessibility} data={{ labels: columnLabels, datasets }} options={options} />
            {isLoading && <div className="vertical-bar-chart-shimmer" data-testid="vertical-bar-chart-shimmer" />}
        </div>
    );
};
