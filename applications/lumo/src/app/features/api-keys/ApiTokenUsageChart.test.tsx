import { render } from '@testing-library/react';

import type { VerticalBarChartProps } from '@proton/charts/VerticalBarChart.types';

import { ApiTokenUsageChart } from './ApiTokenUsageChart';
import { KEY_TOKEN_SERIES, USAGE_TOKEN_SERIES } from './ApiTokenUsageLegend';

const captured = vi.hoisted(() => ({ props: undefined as VerticalBarChartProps | undefined }));

vi.mock('@proton/charts/VerticalBarChart', () => ({
    VerticalBarChart: (props: VerticalBarChartProps) => {
        captured.props = props;
        return null;
    },
}));

const chartProps = () => captured.props as VerticalBarChartProps;

const days = [
    {
        date: '2026-11-01',
        apiUncachedInputTokens: 1200,
        apiCachedInputTokens: 800,
        apiOutputTokens: 300,
        chatUncachedInputTokens: 0,
        chatCachedInputTokens: 0,
        chatOutputTokens: 0,
        cost: 2,
    },
    {
        date: '2026-11-02',
        apiUncachedInputTokens: 3000,
        apiCachedInputTokens: 1000,
        apiOutputTokens: 1500,
        chatUncachedInputTokens: 700,
        chatCachedInputTokens: 200,
        chatOutputTokens: 100,
    },
];

const usageSeries = USAGE_TOKEN_SERIES.all;

describe('ApiTokenUsageChart', () => {
    it('stacks the series it is given, cached input hatched and output in the lighter shade', () => {
        render(<ApiTokenUsageChart days={days} series={usageSeries} />);

        expect(
            chartProps().series?.map(({ name, values, fill, light, hatched }) => ({
                name,
                values,
                fill,
                light,
                hatched,
            }))
        ).toEqual([
            { name: 'Uncached input', values: [1200, 3000], fill: 'primary', light: false, hatched: false },
            { name: 'Cached input', values: [800, 1000], fill: 'primary', light: false, hatched: true },
            { name: 'Output', values: [300, 1500], fill: 'primary', light: true, hatched: false },
            { name: 'Uncached input', values: [0, 700], fill: 'warning', light: false, hatched: false },
            { name: 'Cached input', values: [0, 200], fill: 'warning', light: false, hatched: true },
            { name: 'Output', values: [0, 100], fill: 'warning', light: true, hatched: false },
        ]);
        expect(chartProps().labels).toHaveLength(2);
    });

    it('tops the value axis at a round step above the busiest day, and writes token counts on it', () => {
        render(<ApiTokenUsageChart days={days} series={usageSeries} />);

        expect(chartProps().valueRange).toEqual({ min: 0, max: 6500 });
        expect(chartProps().transformYAxisValue?.(6500)).toBe('6.5k');
    });

    it('lists the day’s nonzero series under their source, and the balance used, in the tooltip', () => {
        render(<ApiTokenUsageChart days={days} series={usageSeries} formatBalance={(value) => `€${value}`} />);
        const { container } = render(<>{chartProps().renderTooltip?.({ index: 0, label: 'Nov 1' })}</>);

        expect(container.textContent).toBe('Nov 1APIUncached input: 1.2kCached input: 800Output: 300Balance used: €2');
    });

    it('lists the series of a key in the tooltip without a source name', () => {
        render(
            <ApiTokenUsageChart
                days={[{ date: '2026-11-01', apiInputTokens: 1200, apiOutputTokens: 300 }]}
                series={KEY_TOKEN_SERIES}
            />
        );
        const { container } = render(<>{chartProps().renderTooltip?.({ index: 0, label: 'Nov 1' })}</>);

        expect(container.textContent).toBe('Nov 1API input: 1.2kAPI output: 300');
    });

    it('takes the height it is given', () => {
        const { container } = render(<ApiTokenUsageChart days={days} series={usageSeries} height={228} />);

        expect((container.firstElementChild as HTMLElement).style.getPropertyValue('--h-custom')).toBe('228px');
    });
});
