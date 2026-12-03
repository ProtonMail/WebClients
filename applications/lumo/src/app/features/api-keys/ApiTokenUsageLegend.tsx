import type { CSSProperties } from 'react';

import { c } from 'ttag';

import { fillColorVariable } from '@proton/charts/palette';
import type { FillColor } from '@proton/charts/palette';

import type { UsageSource } from './apiUsage';

type TokenSeries = 'apiInputTokens' | 'apiOutputTokens' | 'chatInputTokens' | 'chatOutputTokens';

export const TOKEN_SERIES: {
    key: TokenSeries;
    source: UsageSource;
    fill: FillColor;
    /** Output is drawn in the lighter shade of its source's colour, input in the full one. */
    light: boolean;
    getLabel: () => string;
}[] = [
    {
        key: 'apiInputTokens',
        source: 'api',
        fill: 'primary',
        light: false,
        getLabel: () => c('collider_2025: Label').t`API input`,
    },
    {
        key: 'apiOutputTokens',
        source: 'api',
        fill: 'primary',
        light: true,
        getLabel: () => c('collider_2025: Label').t`API output`,
    },
    {
        key: 'chatInputTokens',
        source: 'chat',
        fill: 'warning',
        light: false,
        getLabel: () => c('collider_2025: Label').t`Chat input`,
    },
    {
        key: 'chatOutputTokens',
        source: 'chat',
        fill: 'warning',
        light: true,
        getLabel: () => c('collider_2025: Label').t`Chat output`,
    },
];

const lighter = (color: string) => `color-mix(in srgb, ${color} 45%, var(--lumo-panel))`;

const swatches = Object.fromEntries(
    TOKEN_SERIES.map(({ key, fill, light }) => [
        key,
        light ? lighter(fillColorVariable(fill)) : fillColorVariable(fill),
    ])
) as Record<TokenSeries, string>;

export const getSwatchStyle = (series: TokenSeries) => ({ '--swatch': swatches[series] }) as CSSProperties;

export const ApiTokenUsageLegend = ({ source }: { source: 'all' | UsageSource }) => (
    <div className="api-usage-chart-legend flex flex-wrap justify-end gap-3 lumo-color-glyph-mid">
        {TOKEN_SERIES.filter((series) => source === 'all' || series.source === source).map(({ key, getLabel }) => (
            <span key={key} className="inline-flex items-center gap-1.5" style={getSwatchStyle(key)}>
                {getLabel()}
            </span>
        ))}
    </div>
);
