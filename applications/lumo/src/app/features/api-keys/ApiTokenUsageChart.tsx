import { useCallback, useMemo } from 'react';

import { c } from 'ttag';

import { VerticalBarChart } from '@proton/charts/VerticalBarChart';
import type { ColumnSeries, TooltipHover } from '@proton/charts/VerticalBarChart.types';

import { TOKEN_SERIES } from './ApiTokenUsageLegend';
import { formatTokenCount, shortDayLabel } from './apiKeysHelpers';

export interface ApiTokenUsageChartDay {
    date: string;
    apiInputTokens: number;
    apiOutputTokens: number;
    chatInputTokens?: number;
    chatOutputTokens?: number;
    cost?: number | null;
}

const getDayTokens = (day: ApiTokenUsageChartDay) => TOKEN_SERIES.reduce((sum, { key }) => sum + (day[key] ?? 0), 0);

const getYAxisMaximum = (days: ApiTokenUsageChartDay[]) => {
    const peak = Math.max(0, ...days.map(getDayTokens));
    if (peak === 0) {
        return 1;
    }

    const magnitude = 10 ** Math.floor(Math.log10(peak));
    const step = magnitude / 2;
    return Math.ceil(peak / step) * step;
};

export const ApiTokenUsageChart = ({
    days,
    height = 260,
    formatBalance,
}: {
    days: ApiTokenUsageChartDay[];
    height?: number;
    formatBalance?: (value: number | null) => string;
}) => {
    const labels = useMemo(() => days.map((day) => shortDayLabel(day.date)), [days]);

    const series: ColumnSeries[] = useMemo(
        () =>
            TOKEN_SERIES.map(({ key, fill, light, getLabel }) => ({
                name: getLabel(),
                values: days.map((day) => day[key] ?? 0),
                fill,
                light,
            })),
        [days]
    );

    const valueRange = useMemo(() => ({ min: 0, max: getYAxisMaximum(days) }), [days]);

    const renderTooltip = useCallback(
        ({ index }: TooltipHover) => {
            const day = days[index];
            if (!day) {
                return null;
            }

            return (
                <div className="api-usage-chart-tooltip flex flex-column gap-1 px-3 py-2.5 border radius-8 lumo-body-small lumo-color-glyph-mid lumo-bg-panel-elevated lumo-elevation-3">
                    <strong>{shortDayLabel(day.date)}</strong>
                    {TOKEN_SERIES.filter(({ key }) => day[key]).map(({ key, getLabel }) => (
                        <span key={key}>
                            {getLabel()}: {formatTokenCount(day[key] ?? 0)}
                        </span>
                    ))}
                    {day.cost !== undefined && formatBalance && (
                        <span>
                            {c('collider_2025: Label').t`Balance used`}: {formatBalance(day.cost)}
                        </span>
                    )}
                </div>
            );
        },
        [days, formatBalance]
    );

    return (
        <div className="w-full h-custom" style={{ '--h-custom': `${height}px` }}>
            <VerticalBarChart
                labels={labels}
                series={series}
                valueRange={valueRange}
                wideColumns
                transformYAxisValue={formatTokenCount}
                renderTooltip={renderTooltip}
            />
        </div>
    );
};
