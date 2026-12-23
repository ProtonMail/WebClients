import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { c } from 'ttag';

import { VerticalBarChart } from '@proton/charts/VerticalBarChart';
import type { ColumnSeries, TooltipHover } from '@proton/charts/VerticalBarChart.types';

import { getUsageSourceLabel } from './apiUsage';
import { type TokenSeries, type TokenSeriesDay, groupTokenSeriesBySource } from './tokenSeries';
import { formatTokenCount, shortDayLabel } from './usageFormat';

export type ApiTokenUsageChartDay = TokenSeriesDay & {
    date: string;
    cost?: number | null;
};

const getDayTokens = (day: ApiTokenUsageChartDay, series: TokenSeries[]) =>
    series.reduce((sum, { key }) => sum + (day[key] ?? 0), 0);

/** Past this many days, a column per day gets too thin to read, so the chart draws a column per week */
const MAX_DAILY_COLUMNS = 31;

const WEEK = 7;

/** How many steps the value axis is split into, at most */
const MAX_VALUE_STEPS = 4;

/** The value axis' width, left of the plot, as the chart reserves it */
const VALUE_AXIS_WIDTH = 46;

/** Room kept between two date labels */
const LABEL_GAP = 16;

/** A column of the chart: a day, or a week of them from `date` to `endDate` */
type ChartColumn = ApiTokenUsageChartDay & { endDate?: string };

const sumCosts = (costs: (number | null | undefined)[]) => {
    if (costs.every((cost) => cost === undefined)) {
        return undefined;
    }
    const priced = costs.filter((cost): cost is number => typeof cost === 'number');
    return priced.length ? priced.reduce((sum, cost) => sum + cost, 0) : null;
};

/**
 * Weeks counted back from the last day, so the latest column is always a whole week: only the oldest can be shorter
 */
export const getWeeklyColumns = (days: ApiTokenUsageChartDay[], series: TokenSeries[]): ChartColumn[] => {
    const weeks: ApiTokenUsageChartDay[][] = [];
    for (let end = days.length; end > 0; end -= WEEK) {
        weeks.unshift(days.slice(Math.max(0, end - WEEK), end));
    }
    return weeks.map((week) => ({
        ...Object.fromEntries(series.map(({ key }) => [key, week.reduce((sum, day) => sum + (day[key] ?? 0), 0)])),
        date: week[0].date,
        endDate: week[week.length - 1].date,
        cost: sumCosts(week.map(({ cost }) => cost)),
    }));
};

/**
 * A round step for the value axis (1, 2, 2.5 or 5 times a power of ten), so its labels are evenly spaced. Never
 * below 1: token and estimated character counts are whole numbers, so a smaller step would only write fractions.
 */
const getValueStep = (peak: number) => {
    const rough = peak / MAX_VALUE_STEPS;
    const magnitude = 10 ** Math.floor(Math.log10(rough));
    const factor = [1, 2, 2.5, 5, 10].find((candidate) => candidate * magnitude >= rough) ?? 10;
    return Math.max(1, factor * magnitude);
};

/** The value axis' ticks, from 0 to the first one at or above the busiest column */
export const getValueTicks = (columns: ApiTokenUsageChartDay[], series: TokenSeries[]) => {
    const peak = Math.max(0, ...columns.map((column) => getDayTokens(column, series)));
    if (peak === 0) {
        return [0, 1];
    }
    const step = getValueStep(peak);
    const steps = Math.ceil(peak / step - 1e-9);
    return Array.from({ length: steps + 1 }, (_, index) => index * step);
};

/** Every how many columns a date is written, so that no two labels touch at this width */
export const getLabelStep = (labels: string[], plotWidth: number, labelWidth: number) => {
    if (!labels.length || plotWidth <= 0) {
        return 1;
    }
    const fitting = Math.max(1, Math.floor(plotWidth / (labelWidth + LABEL_GAP)));
    return Math.ceil(labels.length / fitting);
};

const measureLabels = (labels: string[], element: HTMLElement) => {
    const context = document.createElement('canvas').getContext('2d');
    if (!context) {
        return 0;
    }
    // The chart writes its labels at 12px, scaled with the root font size like the rest of the text
    const rootSize = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    context.font = `${(12 * rootSize) / 16}px ${getComputedStyle(element).fontFamily}`;
    return Math.max(0, ...labels.map((label) => context.measureText(label).width));
};

/** The chart's width, kept up to date as it resizes */
const useWidth = () => {
    const ref = useRef<HTMLDivElement>(null);
    const [width, setWidth] = useState(0);
    useEffect(() => {
        const element = ref.current;
        if (!element || typeof ResizeObserver === 'undefined') {
            return;
        }
        const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
        observer.observe(element);
        return () => observer.disconnect();
    }, []);
    return { ref, width };
};

export const ApiTokenUsageChart = ({
    days,
    series,
    height = 260,
    formatBalance,
    tooltipClassName = 'text-sm color-weak bg-norm shadow-norm',
}: {
    days: ApiTokenUsageChartDay[];
    series: TokenSeries[];
    height?: number;
    formatBalance?: (value: number | null) => string;
    /** Text and surface classes of the tooltip, so each app can use its own design system */
    tooltipClassName?: string;
}) => {
    const chartColumns: ChartColumn[] = useMemo(
        () => (days.length > MAX_DAILY_COLUMNS ? getWeeklyColumns(days, series) : days),
        [days, series]
    );
    const labels = useMemo(() => chartColumns.map((column) => shortDayLabel(column.date)), [chartColumns]);

    const columns: ColumnSeries[] = useMemo(
        () =>
            series.map(({ key, fill, light, hatched, getLabel }) => ({
                name: getLabel(),
                values: chartColumns.map((column) => column[key] ?? 0),
                fill,
                light,
                hatched,
            })),
        [chartColumns, series]
    );

    const valueTicks = useMemo(() => getValueTicks(chartColumns, series), [chartColumns, series]);
    const valueRange = useMemo(() => ({ min: 0, max: valueTicks[valueTicks.length - 1] }), [valueTicks]);

    const { ref, width } = useWidth();
    const labelWidth = useMemo(
        () => (ref.current && width ? measureLabels(labels, ref.current) : 0),
        // eslint-disable-next-line react-hooks/exhaustive-deps -- measured again once the chart has a width
        [labels, width > 0]
    );
    const labelStep = getLabelStep(labels, width - VALUE_AXIS_WIDTH, labelWidth);
    // The latest column always keeps its date, and the others are counted back from it
    const transformXAxisValue = useCallback(
        (label: string, index: number) => ((labels.length - 1 - index) % labelStep === 0 ? label : ''),
        [labels, labelStep]
    );

    const renderTooltip = useCallback(
        ({ index }: TooltipHover) => {
            const day = chartColumns[index];
            if (!day) {
                return null;
            }
            const start = shortDayLabel(day.date);
            const end = day.endDate && shortDayLabel(day.endDate);
            // translator: a week of usage, from its first day to its last, such as "17 Dec – 23 Dec"
            const weekTitle = c('collider_2025: Label').t`${start} – ${end}`;

            return (
                <div
                    className={`api-usage-chart-tooltip flex flex-column gap-1 px-3 py-2.5 border radius-8 ${tooltipClassName}`}
                >
                    <strong>{end ? weekTitle : start}</strong>
                    {groupTokenSeriesBySource(series.filter(({ key }) => day[key])).map(
                        ({ source, series: sourceSeries }) => (
                            <Fragment key={source}>
                                <strong>{getUsageSourceLabel(source)}</strong>
                                {sourceSeries.map(({ key, getLabel }) => (
                                    <span key={key}>
                                        {getLabel()}: {formatTokenCount(day[key] ?? 0)}
                                    </span>
                                ))}
                            </Fragment>
                        )
                    )}
                    {day.cost !== undefined && formatBalance && (
                        <span>
                            {c('collider_2025: Label').t`Balance used`}: {formatBalance(day.cost)}
                        </span>
                    )}
                </div>
            );
        },
        [chartColumns, series, formatBalance, tooltipClassName]
    );

    return (
        <div ref={ref} className="w-full h-custom" style={{ '--h-custom': `${height}px` }}>
            <VerticalBarChart
                labels={labels}
                series={columns}
                valueRange={valueRange}
                valueTicks={valueTicks}
                wideColumns
                transformXAxisValue={transformXAxisValue}
                transformYAxisValue={formatTokenCount}
                renderTooltip={renderTooltip}
            />
        </div>
    );
};
