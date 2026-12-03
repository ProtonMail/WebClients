import { useCallback, useEffect, useMemo } from 'react';

import { c } from 'ttag';

import { VerticalBarChart } from '@proton/charts/VerticalBarChart';
import type { ColumnSeries, LineSeries, TooltipHover } from '@proton/charts/VerticalBarChart.types';

import {
    type FinanceData,
    formatCurrency,
    formatLastUpdated,
    formatPercent,
    formatPrice,
    formatShortDate,
    formatVolume,
} from './financeUtils';

import './FinanceToolResult.scss';

interface PriceTooltipProps {
    label: string;
    price: number;
    volume: number;
}

const PriceTooltip = ({ label, price, volume }: PriceTooltipProps) => (
    <div className="finance-chart-tooltip lumo-label-small py-2 px-3 border radius-8 lumo-bg-panel-elevated lumo-elevation-1">
        <p className="finance-chart-tooltip__date mx-0 lumo-label-small lumo-color-glyph-mid">{label}</p>
        <p className="finance-chart-tooltip__price mt-0 mb-0.5 mx-0 lumo-title-small lumo-color-glyph">
            {formatPrice(price)}
        </p>
        <p className="finance-chart-tooltip__volume m-0 lumo-label-small lumo-color-glyph-mid">
            {
                // translator: Chart-tooltip label. Vol means trading volume: the number of shares traded.
                c('collider_2025:Label').t`Vol: `
            }
            {formatVolume(volume)}
        </p>
    </div>
);

const formatDollars = (value: number) => `$${value.toFixed(0)}`;

interface StatCardProps {
    label: string;
    value: string;
}

const StatCard = ({ label, value }: StatCardProps) => (
    <div className="finance-card__stat py-2 px-4">
        <p className="finance-card__stat-label m-0 lumo-color-glyph-mid">{label}</p>
        <p className="finance-card__stat-value m-0 lumo-title-small lumo-color-glyph">{value}</p>
    </div>
);

interface FinanceToolResultProps {
    data: FinanceData;
    onReady?: () => void;
}

export const FinanceToolResult = ({ data, onReady }: FinanceToolResultProps) => {
    useEffect(() => {
        if (!onReady) return;

        let paintFrame = 0;
        const layoutFrame = requestAnimationFrame(() => {
            paintFrame = requestAnimationFrame(onReady);
        });

        return () => {
            cancelAnimationFrame(layoutFrame);
            cancelAnimationFrame(paintFrame);
        };
    }, [onReady]);

    const chartData = useMemo(
        () =>
            [...data.monthly_trend].reverse().map((point) => ({
                dateLabel: formatShortDate(point.date),
                price: point.price,
                volume: point.volume,
            })),
        [data.monthly_trend]
    );

    // Day-over-day change drives the price badge colour
    const previousClose = data.monthly_trend[1]?.price ?? data.monthly_trend[0]?.price;
    const priceChange = data.current_price - previousClose;
    const priceChangePct = (priceChange / previousClose) * 100;
    const isUp = priceChange >= 0;

    // 30-day trend drives the chart line/gradient colour
    const oldestPrice = chartData[0]?.price ?? data.current_price;
    const isTrendUp = data.current_price >= oldestPrice;

    const chart = useMemo(() => {
        const prices = chartData.map((d) => d.price);
        const volumes = chartData.map((d) => d.volume);
        const priceMin = Math.min(...prices);
        const priceMax = Math.max(...prices);
        const pricePadding = (priceMax - priceMin) * 0.1 || Math.abs(priceMax) * 0.01 || 1;
        const series: ColumnSeries[] = [{ name: '', values: volumes, fill: 'neutral' }];
        const line: LineSeries = { values: prices, fill: isTrendUp ? 'success' : 'danger', area: true, smooth: true };

        return {
            labels: chartData.map((d) => d.dateLabel),
            series,
            line,
            columnsScale: { max: Math.max(...volumes) * 5 },
            valueRange: { min: priceMin - pricePadding, max: priceMax + pricePadding },
        };
    }, [chartData, isTrendUp]);

    const renderTooltip = useCallback(
        ({ index, label }: TooltipHover) => {
            const point = chartData[index];
            return point ? <PriceTooltip label={label} price={point.price} volume={point.volume} /> : null;
        },
        [chartData]
    );

    const lastDate = data.monthly_trend[0]?.date;
    const info = data.company_info;

    const stats: { label: string; value: string }[] = [];
    if (info?.market_cap) {
        stats.push({ label: c('collider_2025:Finance').t`Market Cap`, value: formatCurrency(info.market_cap) });
    }
    if (info?.pe_ratio) {
        stats.push({ label: c('collider_2025:Finance').t`P/E Ratio`, value: info.pe_ratio.toFixed(2) });
    }
    if (info?.revenue_ttm) {
        stats.push({ label: c('collider_2025:Finance').t`Revenue (TTM)`, value: formatCurrency(info.revenue_ttm) });
    }
    if (info?.profit_margin) {
        stats.push({ label: c('collider_2025:Finance').t`Profit Margin`, value: formatPercent(info.profit_margin) });
    }
    if (info?.dividend_yield) {
        stats.push({ label: c('collider_2025:Finance').t`Dividend Yield`, value: formatPercent(info.dividend_yield) });
    }
    if (info?.exchange) {
        stats.push({ label: c('collider_2025:Finance').t`Exchange`, value: info.exchange });
    }

    return (
        <div className="finance-card mb-2 border radius-12 lumo-bg-panel">
            <div className="flex items-center justify-space-between gap-2 py-3 px-4">
                <div className="flex items-center gap-1.5 flex-wrap">
                    <span
                        className={`finance-card__trend-icon finance-card__trend-icon--${isUp ? 'up' : 'down'}`}
                        aria-hidden="true"
                    >
                        {isUp ? '↗' : '↘'}
                    </span>
                    <span className="finance-card__company-name lumo-title-small lumo-color-glyph">
                        {info?.name ?? data.type}
                    </span>
                    {info?.exchange && (
                        <span className="finance-card__type-badge px-1.5 py-0.5 radius-4 lumo-label-small lumo-color-glyph-mid lumo-bg-control-fill">
                            {info.exchange}
                        </span>
                    )}
                </div>
                {lastDate && (
                    <span className="finance-card__last-updated shrink-0 lumo-label-small lumo-color-glyph-mid">
                        {c('collider_2025:Reasoning').t`Last updated: ` + formatLastUpdated(lastDate)}
                    </span>
                )}
            </div>

            <div className="flex items-baseline gap-2 flex-wrap pt-1 pb-3 px-4">
                <span className="finance-card__price lumo-headline-small lumo-color-glyph">
                    {formatPrice(data.current_price)}
                </span>
                <span className={`finance-card__change finance-card__change--${isUp ? 'up' : 'down'} lumo-title-small`}>
                    {isUp ? '+' : ''}
                    {priceChange.toFixed(2)} ({isUp ? '+' : ''}
                    {priceChangePct.toFixed(2)}%)
                </span>
            </div>

            <div className="finance-card__chart px-1 pb-2">
                <VerticalBarChart
                    labels={chart.labels}
                    series={chart.series}
                    line={chart.line}
                    columnsScale={chart.columnsScale}
                    valueRange={chart.valueRange}
                    highlightOnHover
                    wideColumns
                    transformYAxisValue={formatDollars}
                    renderTooltip={renderTooltip}
                />
            </div>

            {stats.length > 0 && (
                <div className="finance-card__stats">
                    {stats.map((stat) => (
                        <StatCard key={stat.label} label={stat.label} value={stat.value} />
                    ))}
                </div>
            )}
        </div>
    );
};
