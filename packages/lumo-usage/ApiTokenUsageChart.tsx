import { Fragment, useCallback, useMemo } from 'react';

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

const getYAxisMaximum = (days: ApiTokenUsageChartDay[], series: TokenSeries[]) => {
    const peak = Math.max(0, ...days.map((day) => getDayTokens(day, series)));
    if (peak === 0) {
        return 1;
    }

    const magnitude = 10 ** Math.floor(Math.log10(peak));
    const step = magnitude / 2;
    return Math.ceil(peak / step) * step;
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
    const labels = useMemo(() => days.map((day) => shortDayLabel(day.date)), [days]);

    const columns: ColumnSeries[] = useMemo(
        () =>
            series.map(({ key, fill, light, hatched, getLabel }) => ({
                name: getLabel(),
                values: days.map((day) => day[key] ?? 0),
                fill,
                light,
                hatched,
            })),
        [days, series]
    );

    const valueRange = useMemo(() => ({ min: 0, max: getYAxisMaximum(days, series) }), [days, series]);

    const renderTooltip = useCallback(
        ({ index }: TooltipHover) => {
            const day = days[index];
            if (!day) {
                return null;
            }

            return (
                <div
                    className={`api-usage-chart-tooltip flex flex-column gap-1 px-3 py-2.5 border radius-8 ${tooltipClassName}`}
                >
                    <strong>{shortDayLabel(day.date)}</strong>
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
        [days, series, formatBalance, tooltipClassName]
    );

    return (
        <div className="w-full h-custom" style={{ '--h-custom': `${height}px` }}>
            <VerticalBarChart
                labels={labels}
                series={columns}
                valueRange={valueRange}
                wideColumns
                transformYAxisValue={formatTokenCount}
                renderTooltip={renderTooltip}
            />
        </div>
    );
};
