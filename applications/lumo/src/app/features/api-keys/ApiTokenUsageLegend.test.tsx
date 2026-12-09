import { render, screen } from '@testing-library/react';

import { fillColorVariable } from '@proton/charts/palette';

import {
    ApiTokenUsageLegend,
    KEY_TOKEN_SERIES,
    USAGE_TOKEN_SERIES,
    groupTokenSeriesBySource,
} from './ApiTokenUsageLegend';

const describeSeries = (source: 'all' | 'api' | 'chat') =>
    USAGE_TOKEN_SERIES[source].map(({ key, fill, light, hatched, getLabel }) => [
        key,
        fill,
        light,
        hatched,
        getLabel(),
    ]);

describe('USAGE_TOKEN_SERIES', () => {
    it('stacks uncached input, cached input hatched, then output in the lighter shade, API in primary before chat in warning', () => {
        expect(describeSeries('all')).toEqual([
            ['apiUncachedInputTokens', 'primary', false, false, 'Uncached input'],
            ['apiCachedInputTokens', 'primary', false, true, 'Cached input'],
            ['apiOutputTokens', 'primary', true, false, 'Output'],
            ['chatUncachedInputTokens', 'warning', false, false, 'Uncached input'],
            ['chatCachedInputTokens', 'warning', false, true, 'Cached input'],
            ['chatOutputTokens', 'warning', true, false, 'Output'],
        ]);
    });

    it('has only the series of the selected source', () => {
        expect(describeSeries('chat').map(([key]) => key)).toEqual([
            'chatUncachedInputTokens',
            'chatCachedInputTokens',
            'chatOutputTokens',
        ]);
    });
});

describe('groupTokenSeriesBySource', () => {
    it('groups the series by source, in order', () => {
        expect(
            groupTokenSeriesBySource(USAGE_TOKEN_SERIES.all).map(({ source, series }) => [
                source,
                series.map(({ key }) => key),
            ])
        ).toEqual([
            ['api', ['apiUncachedInputTokens', 'apiCachedInputTokens', 'apiOutputTokens']],
            ['chat', ['chatUncachedInputTokens', 'chatCachedInputTokens', 'chatOutputTokens']],
        ]);
    });

    it('keeps series without a source in one group without a source', () => {
        expect(groupTokenSeriesBySource(KEY_TOKEN_SERIES)).toEqual([{ source: undefined, series: KEY_TOKEN_SERIES }]);
    });
});

const swatchColors = (container: HTMLElement) =>
    [...container.querySelectorAll<HTMLElement>('.api-usage-swatch')].map((swatch) =>
        swatch.style.getPropertyValue('--swatch')
    );

const lighter = (color: string) => `color-mix(in srgb, ${color} 45%, var(--lumo-panel))`;

describe('ApiTokenUsageLegend', () => {
    it('names each source before its series, and hatches the cached input swatch', () => {
        const { container } = render(<ApiTokenUsageLegend series={USAGE_TOKEN_SERIES.all} />);

        expect(container.textContent).toBe('APIUncached inputCached inputOutputChatUncached inputCached inputOutput');
        expect(
            [...container.querySelectorAll('.api-usage-swatch--hatched')].map((swatch) => swatch.textContent)
        ).toEqual(['Cached input', 'Cached input']);
    });

    it('swatches each series in its source colour, output in the lighter shade', () => {
        const { container } = render(<ApiTokenUsageLegend series={USAGE_TOKEN_SERIES.all} />);
        const [primary, warning] = [fillColorVariable('primary'), fillColorVariable('warning')];

        expect(swatchColors(container)).toEqual([
            primary,
            primary,
            lighter(primary),
            warning,
            warning,
            lighter(warning),
        ]);
    });

    it('lists the series of a key without a source name', () => {
        const { container } = render(<ApiTokenUsageLegend series={KEY_TOKEN_SERIES} />);

        expect(container.textContent).toBe('API inputAPI output');
        expect(screen.getByText('API input')).toHaveClass('api-usage-swatch');
        expect(container.querySelector('.api-usage-swatch--hatched')).toBeNull();
        expect(swatchColors(container)).toEqual([fillColorVariable('primary'), lighter(fillColorVariable('primary'))]);
    });
});
