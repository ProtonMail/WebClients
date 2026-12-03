import { useCallback, useEffect, useMemo } from 'react';

import { c } from 'ttag';

import { ComparisonChart } from '@proton/charts/ComparisonChart';
import type { ComparisonSeries, TooltipHover } from '@proton/charts/ComparisonChart.types';
import { fillColorVariable, seriesFill } from '@proton/charts/palette';

import {
    type FinanceComparisonItem,
    type FinanceData,
    formatCurrency,
    formatPercent,
    formatPrice,
    formatShortDate,
} from './financeUtils';

import './FinanceComparisonResult.scss';

/** The colour the chart draws a stock's line in, for the legend, cards and table that sit beside it. */
const lineColor = (index: number) => fillColorVariable(seriesFill(index));

const formatChange = (value: number) => `${value > 0 ? '+' : ''}${value.toFixed(1)}%`;

const getStatRows = (): { label: string; getValue: (d: FinanceData) => string }[] => [
    {
        // translator: Technical stock-comparison table header. Current trading price per share.
        label: c('collider_2025:Reasoning').t`Price`,
        getValue: (d) => formatPrice(d.current_price),
    },
    {
        // translator: Technical stock-comparison table header. Market capitalization (total market value of outstanding shares).
        label: c('collider_2025:Reasoning').t`Market Cap`,
        getValue: (d) => (d.company_info?.market_cap ? formatCurrency(d.company_info.market_cap) : '—'),
    },
    {
        // translator: Technical stock-comparison table header. Price-to-earnings ratio.
        label: c('collider_2025:Reasoning').t`P/E Ratio`,
        getValue: (d) => (d.company_info?.pe_ratio != null ? d.company_info.pe_ratio.toFixed(2) : '—'),
    },
    {
        // translator: Technical stock-comparison table header. Net profit as a percentage of revenue.
        label: c('collider_2025:Reasoning').t`Profit Margin`,
        getValue: (d) => (d.company_info?.profit_margin != null ? formatPercent(d.company_info.profit_margin) : '—'),
    },
    {
        // translator: Technical stock-comparison table header. Revenue for the trailing twelve months; "TTM" is a standard finance abbreviation.
        label: c('collider_2025:Reasoning').t`Revenue TTM`,
        getValue: (d) => (d.company_info?.revenue_ttm ? formatCurrency(d.company_info.revenue_ttm) : '—'),
    },
    {
        // translator: Technical stock-comparison table header. Annual dividend as a percentage of the share price.
        label: c('collider_2025:Reasoning').t`Dividend Yield`,
        getValue: (d) => (d.company_info?.dividend_yield != null ? formatPercent(d.company_info.dividend_yield) : '—'),
    },
];

interface TooltipProps {
    label: string;
    index: number;
    series: ComparisonSeries[];
}

const ComparisonTooltip = ({ label, index, series }: TooltipProps) => (
    <div className="finance-comparison__tooltip px-3 py-2 border radius-8 lumo-bg-panel-elevated lumo-elevation-1">
        <p className="finance-comparison__tooltip-date m-0 mb-1 lumo-label-small lumo-color-glyph-mid">{label}</p>
        {series.map(({ name, values }, i) => {
            const value = values[index];
            if (value === null || value === undefined) {
                return null;
            }
            const sign = value >= 0 ? '+' : '';
            return (
                <p
                    key={i}
                    className="finance-comparison__tooltip-row m-0 lumo-title-small"
                    style={{ color: lineColor(i) }}
                >
                    {name}: {sign}
                    {value.toFixed(2)}%
                </p>
            );
        })}
    </div>
);

interface FinanceComparisonResultProps {
    items: FinanceComparisonItem[];
    onReady?: () => void;
}

export const FinanceComparisonResult = ({ items, onReady }: FinanceComparisonResultProps) => {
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

    const { labels, series } = useMemo(() => {
        const trends = items.map((item) => [...item.data.monthly_trend].reverse());
        const length = trends.length === 0 ? 0 : Math.min(...trends.map((trend) => trend.length));

        return {
            labels: (trends[0] ?? []).slice(0, length).map((point) => formatShortDate(point.date)),
            series: items.map((item, i): ComparisonSeries => {
                const trend = trends[i].slice(0, length);
                const firstPrice = trend[0]?.price ?? 1;
                return {
                    name: item.symbol,
                    values: trend.map((point) =>
                        parseFloat((((point.price - firstPrice) / firstPrice) * 100).toFixed(3))
                    ),
                };
            }),
        };
    }, [items]);

    const renderTooltip = useCallback(
        ({ index, label }: TooltipHover) => <ComparisonTooltip label={label} index={index} series={series} />,
        [series]
    );

    return (
        <div className="finance-comparison mb-2 border radius-12 lumo-bg-panel">
            <div className="flex items-center justify-space-between flex-wrap gap-3 py-3 px-4">
                <span className="finance-comparison__title lumo-label-small lumo-color-glyph-mid">{c(
                    'collider_2025:Reasoning'
                ).t`Performance comparison`}</span>
                <div className="flex items-center gap-4">
                    {items.map((item, i) => (
                        <span
                            key={i}
                            className="finance-comparison__legend-item flex items-center gap-1.5 lumo-label-medium lumo-color-glyph"
                        >
                            <span
                                className="finance-comparison__legend-dot shrink-0"
                                style={{ background: lineColor(i) }}
                            />
                            {item.symbol}
                        </span>
                    ))}
                </div>
            </div>

            <div className="finance-comparison__chart border-bottom lumo-border px-1 pb-2">
                <ComparisonChart
                    labels={labels}
                    series={series}
                    baseline={0}
                    smooth
                    transformYAxisValue={formatChange}
                    renderTooltip={renderTooltip}
                />
            </div>

            <div className="finance-comparison__prices border-bottom lumo-border">
                {items.map((item, i) => {
                    const prev = item.data.monthly_trend[1]?.price ?? item.data.monthly_trend[0]?.price;
                    const change = item.data.current_price - prev;
                    const changePct = (change / prev) * 100;
                    const isUp = change >= 0;
                    return (
                        <div
                            key={i}
                            className="finance-comparison__price-card py-3 px-4"
                            style={{ borderTopColor: lineColor(i) }}
                        >
                            <p className="finance-comparison__price-symbol m-0 lumo-label-medium lumo-color-glyph">
                                {item.symbol}
                            </p>
                            <p className="finance-comparison__price-name m-0 mb-1.5 lumo-label-small lumo-color-glyph-mid">
                                {item.data.company_info?.name ?? item.data.type}
                            </p>
                            <p className="finance-comparison__price-value m-0 lumo-title-large lumo-color-glyph">
                                {formatPrice(item.data.current_price)}
                            </p>
                            <p
                                className={`finance-comparison__price-change finance-comparison__price-change--${isUp ? 'up' : 'down'} m-0 lumo-label-small`}
                            >
                                {isUp ? '+' : ''}
                                {change.toFixed(2)} ({isUp ? '+' : ''}
                                {changePct.toFixed(2)}%)
                            </p>
                        </div>
                    );
                })}
            </div>

            <table className="finance-comparison__table lumo-body-small w-full">
                <thead>
                    <tr>
                        <th scope="col" className="py-2 px-4 text-left">
                            <span className="sr-only">{c('collider_2025:Finance').t`Metric`}</span>
                        </th>
                        {items.map((item, i) => (
                            <th
                                scope="col"
                                key={i}
                                className="finance-comparison__table-header-symbol border-bottom lumo-border py-2 px-4 text-right lumo-label-small"
                                style={{ color: lineColor(i) }}
                            >
                                {item.symbol}
                            </th>
                        ))}
                    </tr>
                </thead>
                <tbody>
                    {getStatRows()
                        .filter((row) => items.some((item) => row.getValue(item.data) !== '—'))
                        .map((row) => (
                            <tr key={row.label} className="finance-comparison__table-row">
                                <td className="finance-comparison__table-label py-2 px-4 lumo-label-small lumo-color-glyph-mid">
                                    {row.label}
                                </td>
                                {items.map((item, i) => (
                                    <td
                                        key={i}
                                        className="finance-comparison__table-value py-2 px-4 text-right lumo-color-glyph"
                                    >
                                        {row.getValue(item.data)}
                                    </td>
                                ))}
                            </tr>
                        ))}
                </tbody>
            </table>
        </div>
    );
};
