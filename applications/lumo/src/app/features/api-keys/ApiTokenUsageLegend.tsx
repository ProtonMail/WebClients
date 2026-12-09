import type { CSSProperties } from 'react';

import { c } from 'ttag';

import { fillColorVariable } from '@proton/charts/palette';
import type { FillColor } from '@proton/charts/palette';

import { type UsageSource, getUsageSourceLabel } from './apiUsage';

type TokenSeriesKey =
    | 'apiInputTokens'
    | 'apiUncachedInputTokens'
    | 'apiCachedInputTokens'
    | 'apiOutputTokens'
    | 'chatUncachedInputTokens'
    | 'chatCachedInputTokens'
    | 'chatOutputTokens';

export type TokenSeriesDay = Partial<Record<TokenSeriesKey, number>>;

export type TokenSeries = {
    key: TokenSeriesKey;
    source?: UsageSource;
    fill: FillColor;
    /** Output is drawn in the lighter shade of its source's colour, input in the full one. */
    light: boolean;
    hatched: boolean;
    getLabel: () => string;
};

export const KEY_TOKEN_SERIES: TokenSeries[] = [
    {
        key: 'apiInputTokens',
        fill: 'primary',
        light: false,
        hatched: false,
        getLabel: () => c('collider_2025: Label').t`API input`,
    },
    {
        key: 'apiOutputTokens',
        fill: 'primary',
        light: true,
        hatched: false,
        getLabel: () => c('collider_2025: Label').t`API output`,
    },
];

const getSourceTokenSeries = (source: UsageSource, fill: FillColor): TokenSeries[] => [
    {
        key: `${source}UncachedInputTokens`,
        source,
        fill,
        light: false,
        hatched: false,
        getLabel: () => c('collider_2025: Label').t`Uncached input`,
    },
    {
        key: `${source}CachedInputTokens`,
        source,
        fill,
        light: false,
        hatched: true,
        getLabel: () => c('collider_2025: Label').t`Cached input`,
    },
    {
        key: `${source}OutputTokens`,
        source,
        fill,
        light: true,
        hatched: false,
        getLabel: () => c('collider_2025: Label').t`Output`,
    },
];

const API_TOKEN_SERIES = getSourceTokenSeries('api', 'primary');
const CHAT_TOKEN_SERIES = getSourceTokenSeries('chat', 'warning');

export const USAGE_TOKEN_SERIES: Record<'all' | UsageSource, TokenSeries[]> = {
    all: [...API_TOKEN_SERIES, ...CHAT_TOKEN_SERIES],
    api: API_TOKEN_SERIES,
    chat: CHAT_TOKEN_SERIES,
};

export const groupTokenSeriesBySource = (series: TokenSeries[]) =>
    [...new Set(series.map(({ source }) => source))].map((source) => ({
        source,
        series: series.filter((item) => item.source === source),
    }));

const lighter = (color: string) => `color-mix(in srgb, ${color} 45%, var(--lumo-panel))`;

export const getSwatchStyle = (fill: FillColor, light = false) =>
    ({ '--swatch': light ? lighter(fillColorVariable(fill)) : fillColorVariable(fill) }) as CSSProperties;

export const getSwatchClassName = (hatched: boolean) =>
    hatched ? 'api-usage-swatch api-usage-swatch--hatched' : 'api-usage-swatch';

export const ApiTokenUsageLegend = ({ series }: { series: TokenSeries[] }) => (
    <div className="api-usage-chart-legend flex flex-wrap justify-end gap-3 lumo-color-glyph-mid">
        {groupTokenSeriesBySource(series).map(({ source, series: sourceSeries }) => (
            <span key={source ?? 'key'} className="inline-flex flex-wrap items-center gap-3">
                {source && <strong className="lumo-color-glyph">{getUsageSourceLabel(source)}</strong>}
                {sourceSeries.map(({ key, fill, light, hatched, getLabel }) => (
                    <span
                        key={key}
                        className={`${getSwatchClassName(hatched)} inline-flex items-center gap-1.5`}
                        style={getSwatchStyle(fill, light)}
                    >
                        {getLabel()}
                    </span>
                ))}
            </span>
        ))}
    </div>
);
