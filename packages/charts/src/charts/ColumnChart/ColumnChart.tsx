import { useMemo } from 'react';
import type { AriaAttributes } from 'react';

import { color as parseColor } from 'chart.js/helpers';

import { useReducedMotion } from '@proton/hooks/useReducedMotion';
import clsx from '@proton/utils/clsx';

import type { MixedChartData, MixedChartOptions } from '../../primitives/MixedChart';
import { MixedChart } from '../../primitives/MixedChart';
import type { FillColor } from '../../theme';
import { useChartColors } from '../../theme';
import { FILL_OR_FALL_BACK } from '../fillOrFallBack';

export type { FillColor };

export interface ColumnDataPoint {
    label: string;
    /** The column's reading. A missed reading is `null` and leaves its slot empty. */
    value: number | null;
    /** The line's reading at this label, drawn over the columns. `null` breaks the line. Leave it out for no line. */
    line?: number | null;
}

/** Which series a reading belongs to. */
export type ColumnChartSeries = 'columns' | 'line';

export interface ColumnChartProps {
    /** One column per entry, oldest first. */
    data: ColumnDataPoint[];
    /** What the columns mean. Defaults to primary. */
    fill?: FillColor;
    /** What the line means. Defaults to primary. */
    lineFill?: FillColor;
    /** What the columns are, written beside their reading in the tooltip. */
    columnsName?: string;
    /** What the line is, written beside its reading in the tooltip. */
    lineName?: string;
    /** Whether a dot marks the line's latest reading, saying where the readings stop. Off by default. */
    showLatestPoint?: boolean;
    /**
     * The readings the floor and ceiling of the plot stand for. `max` must be above `min`.
     * @example valueRange={{ min: 0, max: 100 }}
     */
    valueRange?: { min: number; max: number };
    /**
     * The readings the value axis writes and rules a guide across, in place of chart.js's own.
     * Outside `valueRange` are dropped.
     * @example valueTicks={[0, 50, 100]}
     */
    valueTicks?: number[];
    /** Whether the readings are whole numbers, so the axis must not step in fractions of one. */
    wholeValues?: boolean;
    /**
     * Writes a label under its column. Return `''` to leave a column unlabelled: every label is then
     * offered to the callback, rather than chart.js dropping the ones that would collide.
     * @example transformXAxisValue={(label, index) => (index % 5 === 0 ? label : '')}
     */
    transformXAxisValue?: (label: string, index: number) => string;
    /** Writes a reading on the value axis. */
    transformYAxisValue?: (value: number) => string;
    /** Writes a reading in the tooltip, told which series it belongs to. */
    transformTooltipValue?: (value: number, series: ColumnChartSeries) => string;
    /** Whether the tooltip names the label it is hovering. Defaults to true. */
    showTooltipLabel?: boolean;
    /**
     * What the chart is, for assistive tech. A canvas carries no text, so it is hidden from a screen reader
     * unless a caller names it here; a page that needs a text equivalent tabulates the series itself.
     */
    ariaLabel?: string;
    className?: string;
}

const ARRIVAL = { duration: 600, easing: 'easeOutQuart' } as const;

/** How opaque a column is painted at rest. It takes its full colour while hovered. */
const COLUMN_ALPHA = 0.3;

const COLUMN = {
    radius: 4,
    /** The share of each label's slot the column takes, leaving the rest as the gap between columns. */
    categoryPercentage: 0.8,
} as const;

const LINE = {
    borderWidth: 2,
    latestPointRadius: 4,
    hoverPointRadius: 5,
} as const;

const NO_LATEST_POINT = -1;

const tint = (value: string) => parseColor(value)?.alpha(COLUMN_ALPHA)?.rgbString() ?? value;

export const ColumnChart = ({
    data,
    fill = 'primary',
    lineFill = 'primary',
    columnsName,
    lineName,
    showLatestPoint = false,
    valueRange,
    valueTicks,
    wholeValues = false,
    transformXAxisValue,
    transformYAxisValue,
    transformTooltipValue,
    showTooltipLabel = true,
    ariaLabel,
    className,
}: ColumnChartProps) => {
    const colors = useChartColors();
    const reducedMotion = useReducedMotion();

    const hasLine = data.some(({ line }) => line !== undefined);
    const latestIndex = showLatestPoint && hasLine ? data.findLastIndex(({ line }) => line != null) : NO_LATEST_POINT;
    const pinnedMin = valueRange?.min;
    const pinnedMax = valueRange?.max;

    const valueTicksKey = valueTicks?.join();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed on the contents of valueTicks, deliberately
    const tickValues = useMemo(() => valueTicks, [valueTicksKey]);

    const accessibility: Pick<AriaAttributes, 'aria-hidden' | 'aria-label'> & { role?: 'img' } =
        ariaLabel === undefined ? { 'aria-hidden': true } : { role: 'img', 'aria-label': ariaLabel };

    const chartData: MixedChartData = {
        labels: data.map(({ label }) => label),
        datasets: [
            {
                type: 'bar',
                label: columnsName,
                data: data.map(({ value }) => value),
                backgroundColor: tint(colors[fill]),
                hoverBackgroundColor: colors[fill],
                borderRadius: COLUMN.radius,
                categoryPercentage: COLUMN.categoryPercentage,
                barPercentage: 1,
                order: 1,
            },
            ...(hasLine
                ? [
                      {
                          type: 'line' as const,
                          label: lineName,
                          data: data.map(({ line }) => line ?? null),
                          borderColor: colors[lineFill],
                          borderWidth: LINE.borderWidth,
                          fill: false,
                          tension: 0,
                          spanGaps: false,
                          clip: LINE.hoverPointRadius,
                          pointRadius: ({ dataIndex }: { dataIndex: number }) =>
                              dataIndex === latestIndex ? LINE.latestPointRadius : 0,
                          pointHoverRadius: LINE.hoverPointRadius,
                          pointBackgroundColor: colors[lineFill],
                          pointHoverBackgroundColor: colors[lineFill],
                          pointBorderWidth: 0,
                          pointHoverBorderWidth: 0,
                          order: 0,
                      },
                  ]
                : []),
        ],
    };

    const options: MixedChartOptions = useMemo(
        () => ({
            responsive: true,
            maintainAspectRatio: false,
            animation: reducedMotion ? false : ARRIVAL,
            interaction: { mode: 'index', intersect: false },
            plugins: {
                legend: { display: false },
                tooltip: {
                    displayColors: false,
                    itemSort: (one, other) => one.datasetIndex - other.datasetIndex,
                    filter: ({ parsed: { y } }) => y !== null,
                    callbacks: {
                        ...(showTooltipLabel ? {} : { title: () => '' }),
                        label: ({ parsed: { y }, datasetIndex, dataset }) => {
                            if (y === null) {
                                return '';
                            }
                            const series: ColumnChartSeries = datasetIndex === 0 ? 'columns' : 'line';
                            const reading =
                                transformTooltipValue === undefined ? String(y) : transformTooltipValue(y, series);

                            return dataset.label ? `${dataset.label}: ${reading}` : reading;
                        },
                    },
                },
            },
            scales: {
                x: {
                    grid: { display: false },
                    border: { display: false },
                    ticks: {
                        color: colors.textWeak,
                        maxRotation: 0,
                        autoSkip: transformXAxisValue === undefined,
                        callback(value, index) {
                            const label = this.getLabelForValue(Number(value));

                            return transformXAxisValue === undefined ? label : transformXAxisValue(label, index);
                        },
                    },
                },
                y: {
                    ...(pinnedMin === undefined || pinnedMax === undefined ? {} : { min: pinnedMin, max: pinnedMax }),
                    border: { display: false },
                    grid: { color: colors.borderWeak, drawTicks: false },
                    afterBuildTicks:
                        tickValues === undefined
                            ? undefined
                            : (axis) => {
                                  axis.ticks = tickValues
                                      .filter((value) => value >= axis.min && value <= axis.max)
                                      .map((value) => ({ value }));
                              },
                    ticks: {
                        color: colors.textWeak,
                        padding: 8,
                        ...(wholeValues ? { precision: 0 } : {}),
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
            reducedMotion,
            pinnedMin,
            pinnedMax,
            tickValues,
            wholeValues,
            transformXAxisValue,
            transformYAxisValue,
            transformTooltipValue,
            showTooltipLabel,
        ]
    );

    return (
        <div className={clsx('w-full h-full', className)} style={FILL_OR_FALL_BACK} data-testid="column-chart">
            <MixedChart {...accessibility} data={chartData} options={options} />
        </div>
    );
};
