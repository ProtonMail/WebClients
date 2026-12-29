import type { CSSProperties } from 'react';

import { c } from 'ttag';

import { fillColorVariable } from '@proton/charts/palette';
import type { FillColor } from '@proton/charts/palette';

import type { UsageSource } from './apiUsage';

type TokenSeriesKey =
    | 'apiUncachedInputTokens'
    | 'apiCachedInputTokens'
    | 'apiOutputTokens'
    | 'chatUncachedInputTokens'
    | 'chatCachedInputTokens'
    | 'chatOutputTokens';

export type TokenSeriesDay = Partial<Record<TokenSeriesKey, number>>;

export type TokenSeries = {
    key: TokenSeriesKey;
    source: UsageSource;
    fill: FillColor;
    /** Output is drawn in the lighter shade of its source's colour, input in the full one. */
    light: boolean;
    hatched: boolean;
    getLabel: () => string;
};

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

/** The Translate API has input only: the characters sent to translate, which its usage reports as uncached input */
export const TRANSLATE_CHARACTER_SERIES: TokenSeries[] = [
    { ...API_TOKEN_SERIES[0], getLabel: () => c('collider_2025: Label').t`Characters translated` },
];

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

const lighter = (color: string) => `color-mix(in srgb, ${color} 45%, var(--lumo-panel, var(--background-norm)))`;

export const getSwatchStyle = (fill: FillColor, light = false) =>
    ({ '--swatch': light ? lighter(fillColorVariable(fill)) : fillColorVariable(fill) }) as CSSProperties;

export const getSwatchClassName = (hatched: boolean) =>
    hatched ? 'api-usage-swatch api-usage-swatch--hatched' : 'api-usage-swatch';
