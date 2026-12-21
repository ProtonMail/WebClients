import { useCallback, useMemo } from 'react';

import { c } from 'ttag';

import { Sparkline } from '@proton/charts/Sparkline';
import type { TooltipHover } from '@proton/charts/VerticalBarChart.types';
import { ApiTokenUsageChart } from '@proton/lumo-usage/ApiTokenUsageChart';
import { getSourceUsageDays, getUsageByModel, sumUsage } from '@proton/lumo-usage/apiUsage';
import { USAGE_TOKEN_SERIES } from '@proton/lumo-usage/tokenSeries';
import { formatTokenCount, shortDayLabel } from '@proton/lumo-usage/usageFormat';

import { LumoIcon } from '../../components/LumoIcon/LumoIcon';
import type { TokenUsageState } from '../../hooks/usePersonalAccessTokenUsage';
import { ApiTokenUsageLegend, LUMO_CHART_TOOLTIP_CLASS_NAME } from './ApiTokenUsageLegend';
import { ApiInputTokensMetricCard, ApiUsageMetricCard } from './ApiUsageMetricCard';
import { ApiUsageModelStatsGrid } from './ApiUsageModelStats';

/** Placeholder sparkline shown when a key has no usage yet */
const GHOST_DATA = [3, 5, 7, 4, 8, 6, 3, 5, 9, 4, 7, 6, 3, 8, 5, 4, 7, 3, 6, 9, 4, 5, 8, 3, 7, 6, 4, 8, 5, 7];

export const UsageSparklineCompact = ({ usage }: { usage: TokenUsageState }) => {
    const { days, totalTokenCount, totalApiCalls, isLoading, error } = usage;
    const tokenCounts = useMemo(() => days.map((day) => day.TokenCount), [days]);

    const renderTooltip = useCallback(
        ({ index }: TooltipHover) => {
            const day = days[index];
            if (!day || (day.TokenCount === 0 && day.ApiCalls === 0)) {
                return null;
            }
            return (
                <div className="api-keys-chart-tooltip api-keys-chart-tooltip--spark flex flex-column gap-0.5 px-3 py-2 border lumo-bg-panel-elevated">
                    <span className="api-keys-chart-tooltip-date lumo-label-small lumo-color-glyph-mid">
                        {shortDayLabel(day.Date)}
                    </span>
                    <span className="api-keys-chart-tooltip-value lumo-label-small lumo-color-glyph">
                        {formatTokenCount(day.TokenCount)} {c('collider_2025: Unit').t`tokens`}
                        {day.ApiCalls > 0 ? (
                            <>
                                {' · '}
                                {day.ApiCalls} {c('collider_2025: Unit').t`calls`}
                            </>
                        ) : null}
                    </span>
                </div>
            );
        },
        [days]
    );

    if (isLoading) {
        return <div className="api-keys-usage-skeleton shrink-0 lumo-bg-control-fill-mid" />;
    }

    const hasUsage = !error && totalTokenCount > 0;

    if (!hasUsage) {
        return (
            // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions
            <div
                className="api-keys-usage flex flex-column items-end gap-1 shrink-0"
                onClick={(e) => e.stopPropagation()}
            >
                <div className="api-keys-usage-chart api-keys-usage-chart--ghost pt-1" aria-hidden="true">
                    <div className="api-keys-usage-chart-plot">
                        <Sparkline data={GHOST_DATA} area tension={0.4} borderWidth={1} />
                    </div>
                </div>
                <span className="api-keys-usage-label lumo-label-small lumo-color-glyph-mid">{c('collider_2025: Info')
                    .t`No usage yet`}</span>
            </div>
        );
    }

    return (
        // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions
        <div className="api-keys-usage flex flex-column items-end gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
            <div
                className="api-keys-usage-chart api-keys-usage-chart--spark px-1.5 py-1 border radius-8"
                aria-hidden="true"
            >
                <div className="api-keys-usage-chart-plot">
                    <Sparkline data={tokenCounts} area tension={0.4} borderWidth={1.75} renderTooltip={renderTooltip} />
                </div>
            </div>
            <div className="flex flex-column items-end gap-0.5">
                <div className="flex items-baseline flex-wrap gap-1 justify-end">
                    <span className="api-keys-usage-total lumo-label-small lumo-color-glyph">
                        {formatTokenCount(totalTokenCount)}
                    </span>
                    <span className="api-keys-usage-label lumo-label-small lumo-color-glyph-mid">{c(
                        'collider_2025: Info'
                    ).t`tokens / 30d`}</span>
                </div>
                <div className="flex items-baseline flex-wrap gap-1 justify-end">
                    <span className="api-keys-usage-total lumo-label-small lumo-color-glyph">
                        {formatTokenCount(totalApiCalls)}
                    </span>
                    <span className="api-keys-usage-label lumo-label-small lumo-color-glyph-mid">{c(
                        'collider_2025: Info'
                    ).t`API calls`}</span>
                </div>
            </div>
        </div>
    );
};

export const ApiKeyUsageExpanded = ({ usage }: { usage: TokenUsageState }) => {
    const { days, rows, totalTokenCount, totalApiCalls, isLoading, error } = usage;

    if (isLoading) {
        return (
            <div className="py-2 lumo-body-small lumo-color-glyph-mid">
                {c('collider_2025: Info').t`Loading usage…`}
            </div>
        );
    }

    if (error) {
        return (
            <p className="m-0 lumo-body-small lumo-color-glyph-mid">{c('collider_2025: Error')
                .t`Could not load usage for this key.`}</p>
        );
    }

    if (totalTokenCount === 0 && totalApiCalls === 0) {
        return (
            <div className="api-keys-expanded-empty mt-4 p-4 flex items-center gap-3 border border-dashed radius-12 lumo-bg-panel">
                <span className="api-keys-expanded-empty__icon flex shrink-0 items-center justify-center radius-12 lumo-color-glyph-brand-text lumo-bg-control-fill">
                    <LumoIcon name="Activity" size={18} />
                </span>
                <div className="flex flex-column gap-1">
                    <strong className="lumo-title-small lumo-color-glyph">{c('collider_2025: Title')
                        .t`No usage in the last 30 days`}</strong>
                    <span className="api-keys-expanded-empty__description lumo-label-small lumo-color-glyph-mid">
                        {c('collider_2025: Info')
                            .t`Usage charts and request totals will appear here after this key makes its first API request.`}
                    </span>
                </div>
            </div>
        );
    }

    const totals = sumUsage(rows);

    return (
        <div className="flex flex-column flex-nowrap gap-5 pt-2">
            <div className="api-usage-metrics gap-2.5">
                <ApiInputTokensMetricCard
                    uncachedInputTokens={totals.uncachedInputTokens}
                    cachedInputTokens={totals.cachedInputTokens}
                    hint={c('collider_2025: Info').t`Last 30 days`}
                />
                <ApiUsageMetricCard
                    icon="ArrowUpFromLine"
                    label={c('collider_2025: Label').t`Output tokens`}
                    value={formatTokenCount(totals.outputTokens)}
                    hint={c('collider_2025: Info').t`Last 30 days`}
                />
                <ApiUsageMetricCard
                    icon="Activity"
                    label={c('collider_2025: Label').t`API calls`}
                    value={formatTokenCount(totalApiCalls)}
                    hint={c('collider_2025: Info').t`Last 30 days`}
                />
            </div>

            <div className="flex flex-column flex-nowrap gap-2">
                <div className="flex items-center justify-space-between gap-3">
                    <h4 className="m-0 lumo-label-small lumo-color-glyph">{c('collider_2025: Title')
                        .t`Tokens per day`}</h4>
                    <ApiTokenUsageLegend series={USAGE_TOKEN_SERIES.api} />
                </div>
                <div className="api-usage-main-chart">
                    <ApiTokenUsageChart
                        days={getSourceUsageDays(
                            rows,
                            days.map(({ Date }) => Date)
                        )}
                        series={USAGE_TOKEN_SERIES.api}
                        height={228}
                        tooltipClassName={LUMO_CHART_TOOLTIP_CLASS_NAME}
                    />
                </div>
            </div>

            <ApiUsageModelStatsGrid models={getUsageByModel(rows)} />
        </div>
    );
};
