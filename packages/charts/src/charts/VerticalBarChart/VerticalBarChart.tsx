import { useMemo } from 'react';
import type { AriaAttributes } from 'react';

import { color as parseColor } from 'chart.js/helpers';

import { useReducedMotion } from '@proton/hooks/useReducedMotion';
import clsx from '@proton/utils/clsx';

import { useChartFont } from '../../font';
import { TREND_CHART_PLACEHOLDER_TICKS_PLUGIN_ID } from '../../plugins/trendChartPlaceholderTicks/trendChartPlaceholderTicks';
import type { MixedChartData, MixedChartOptions } from '../../primitives/MixedChart';
import { MixedChart } from '../../primitives/MixedChart';
import { useChartColors } from '../../theme';
import { useHtmlTooltip } from '../../tooltip/HtmlTooltip';
import { FILL_OR_FALL_BACK } from '../fillOrFallBack';
import type { ColumnSeries, VerticalBarChartProps, VerticalBarChartSeries } from './VerticalBarChart.types';
import {
    ALPHA,
    ARRIVAL,
    COLUMN,
    COLUMNS_SCALE_ID,
    HATCH,
    LINE,
    NO_LABEL,
    NO_LATEST_POINT,
    SKELETON_LABELS,
    SKELETON_SERIES,
    VALUE_AXIS_WIDTH,
    VALUE_TICKS,
} from './constants';

import './VerticalBarChart.scss';

const NO_LABELS: string[] = [];

const NO_SERIES: ColumnSeries[] = [];

const NO_HIGHLIGHTS: number[] = [];

const withAlpha = (value: string, alpha: number) => parseColor(value)?.alpha(alpha)?.rgbString() ?? value;

const hatch = (color: string): CanvasPattern | string => {
    const ratio = window.devicePixelRatio || 1;
    const tile = document.createElement('canvas');
    tile.width = HATCH.size * ratio;
    tile.height = HATCH.size * ratio;
    const context = tile.getContext('2d');
    if (!context) {
        return color;
    }

    context.scale(ratio, ratio);
    context.fillStyle = color;
    context.fillRect(0, 0, HATCH.size, HATCH.size);
    context.globalCompositeOperation = 'destination-out';
    context.strokeStyle = `rgba(0, 0, 0, ${HATCH.stripeAlpha})`;
    context.lineWidth = HATCH.stripeWidth;
    context.beginPath();
    // Each stripe overruns the tile by a whole tile, so its line caps fall outside and the corners join seamlessly.
    [-HATCH.size, 0, HATCH.size].forEach((offset) => {
        context.moveTo(offset - HATCH.size, 2 * HATCH.size);
        context.lineTo(offset + 2 * HATCH.size, -HATCH.size);
    });
    context.stroke();

    const pattern = context.createPattern(tile, 'repeat');
    pattern?.setTransform({ a: 1 / ratio, d: 1 / ratio });
    return pattern ?? color;
};

export const VerticalBarChart = ({
    mode = 'view',
    labels,
    series,
    line,
    columnsScale,
    valueRange,
    valueTicks,
    wholeValues = false,
    highlightedIndexes = NO_HIGHLIGHTS,
    highlightFill = 'warning',
    highlightOnHover = false,
    wideColumns = false,
    transformXAxisValue,
    transformYAxisValue,
    transformTooltipValue,
    renderTooltip,
    ariaLabel,
    className,
}: VerticalBarChartProps) => {
    const colors = useChartColors();
    const font = useChartFont();
    const reducedMotion = useReducedMotion();
    const isLoading = mode === 'load';
    const columnLabels = isLoading ? SKELETON_LABELS : (labels ?? NO_LABELS);
    const stack = isLoading ? SKELETON_SERIES : (series ?? NO_SERIES);
    const drawnLine = isLoading ? undefined : line;
    const { tooltipOptions, tooltip } = useHtmlTooltip(isLoading ? undefined : renderTooltip);

    const highlightedKey = highlightedIndexes.join();
    const pinnedMin = valueRange?.min;
    const pinnedMax = valueRange?.max;
    const columnsMax = columnsScale?.max;
    const columnCount = stack.length;

    const valueTicksKey = valueTicks?.join();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on the contents of valueTicks, deliberately
    const tickValues = useMemo(() => valueTicks, [valueTicksKey]);

    const data: MixedChartData = useMemo(() => {
        const highlighted = new Set(highlightedIndexes);
        const topmost = stack.length - 1;

        const columns = stack.map(({ name, values, fill, light, hatched }, stackIndex) => {
            const shade = (index: number) => {
                if (isLoading) {
                    return colors.border;
                }
                const color = colors[highlighted.has(index) ? highlightFill : fill];
                return light ? withAlpha(color, ALPHA.light) : color;
            };
            const paint = (color: string) => (hatched ? hatch(color) : color);
            const hoverColors = values.map((_value, index) => paint(shade(index)));
            const restColors = highlightOnHover
                ? values.map((_value, index) => paint(withAlpha(shade(index), ALPHA.rest)))
                : hoverColors;

            return {
                type: 'bar' as const,
                label: name,
                data: values,
                yAxisID: columnsMax === undefined ? 'y' : COLUMNS_SCALE_ID,
                backgroundColor: restColors,
                hoverBackgroundColor: hoverColors,
                borderRadius: stackIndex === topmost ? COLUMN.radius : 0,
                borderSkipped: 'start' as const,
                ...(wideColumns ? {} : { maxBarThickness: COLUMN.maxThickness }),
                categoryPercentage: COLUMN.categoryPercentage,
                barPercentage: wideColumns ? 1 : COLUMN.barPercentage,
                order: 1,
            };
        });

        if (drawnLine === undefined) {
            return { labels: columnLabels, datasets: columns };
        }

        const lineColor = colors[drawnLine.fill ?? 'primary'];
        const latestIndex = drawnLine.showLatestPoint
            ? drawnLine.values.findLastIndex((value) => value !== null)
            : NO_LATEST_POINT;

        return {
            labels: columnLabels,
            datasets: [
                ...columns,
                {
                    type: 'line' as const,
                    label: drawnLine.name,
                    data: drawnLine.values,
                    yAxisID: 'y',
                    borderColor: lineColor,
                    backgroundColor: withAlpha(lineColor, ALPHA.area),
                    borderWidth: LINE.borderWidth,
                    fill: drawnLine.area ? 'origin' : false,
                    cubicInterpolationMode: drawnLine.smooth ? 'monotone' : 'default',
                    spanGaps: false,
                    clip: LINE.hoverPointRadius,
                    pointRadius: ({ dataIndex }) => (dataIndex === latestIndex ? LINE.latestPointRadius : 0),
                    pointHoverRadius: LINE.hoverPointRadius,
                    pointBackgroundColor: lineColor,
                    pointBorderWidth: 0,
                    pointHoverBorderWidth: 0,
                    order: 0,
                },
            ],
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on the contents of highlightedIndexes, deliberately
    }, [
        stack,
        columnLabels,
        drawnLine,
        columnsMax,
        highlightedKey,
        highlightFill,
        highlightOnHover,
        wideColumns,
        colors,
        isLoading,
    ]);

    const accessibility: Pick<AriaAttributes, 'aria-hidden' | 'aria-label'> & { role?: 'img' } =
        ariaLabel === undefined ? { 'aria-hidden': true } : { role: 'img', 'aria-label': ariaLabel };

    const options: MixedChartOptions = useMemo(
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
                    titleFont: font,
                    bodyFont: font,
                    enabled: !isLoading,
                    filter: ({ parsed: { y } }) => y !== null,
                    callbacks: {
                        label: ({ dataset, datasetIndex, parsed: { y } }) => {
                            if (y === null) {
                                return '';
                            }
                            const kind: VerticalBarChartSeries = datasetIndex < columnCount ? 'columns' : 'line';
                            const value =
                                transformTooltipValue === undefined ? String(y) : transformTooltipValue(y, kind);
                            return dataset.label ? `${dataset.label}: ${value}` : value;
                        },
                    },
                    ...tooltipOptions,
                },
            },
            scales: {
                x: {
                    stacked: true,
                    grid: { display: false },
                    ticks: {
                        font,
                        maxRotation: 0,
                        autoSkip: transformXAxisValue === undefined,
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
                    stacked: columnsMax === undefined,
                    beginAtZero: true,
                    ...(pinnedMin === undefined || pinnedMax === undefined ? {} : { min: pinnedMin, max: pinnedMax }),
                    border: { display: false },
                    grid: { color: colors.borderWeak, drawTicks: false },
                    afterFit: (axis) => {
                        axis.width = Math.max(VALUE_AXIS_WIDTH, axis.width);
                    },
                    afterBuildTicks:
                        tickValues === undefined
                            ? undefined
                            : (axis) => {
                                  axis.ticks = tickValues
                                      .filter((value) => value >= axis.min && value <= axis.max)
                                      .map((value) => ({ value }));
                              },
                    ticks: {
                        font,
                        ...(tickValues === undefined ? { maxTicksLimit: VALUE_TICKS + 1 } : { autoSkip: false }),
                        color: colors.textWeak,
                        ...(wholeValues ? { precision: 0 } : {}),
                        callback(value) {
                            if (isLoading) {
                                return NO_LABEL;
                            }
                            return transformYAxisValue === undefined
                                ? this.getLabelForValue(Number(value))
                                : transformYAxisValue(Number(value));
                        },
                    },
                },
                ...(columnsMax === undefined
                    ? {}
                    : {
                          [COLUMNS_SCALE_ID]: {
                              type: 'linear' as const,
                              display: false,
                              stacked: true,
                              min: 0,
                              max: columnsMax,
                          },
                      }),
            },
        }),
        [
            colors,
            font,
            pinnedMin,
            pinnedMax,
            tickValues,
            wholeValues,
            columnsMax,
            columnCount,
            transformXAxisValue,
            transformYAxisValue,
            transformTooltipValue,
            tooltipOptions,
            isLoading,
            reducedMotion,
        ]
    );

    return (
        <div
            className={clsx('vertical-bar-chart w-full h-full', isLoading && 'vertical-bar-chart--loading', className)}
            style={FILL_OR_FALL_BACK}
            data-testid="vertical-bar-chart"
        >
            <MixedChart {...accessibility} data={data} options={options} />
            {tooltip}
            {isLoading && <div className="vertical-bar-chart-shimmer" data-testid="vertical-bar-chart-shimmer" />}
        </div>
    );
};
