import { render } from '@testing-library/react';

import type { VerticalBarChartProps } from '@proton/charts/VerticalBarChart.types';

import { ApiTokenUsageChart, getLabelStep, getValueTicks, getWeeklyColumns } from './ApiTokenUsageChart';
import { USAGE_TOKEN_SERIES } from './tokenSeries';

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

    it('splits the value axis in even round steps, topped at the first one above the busiest day', () => {
        render(<ApiTokenUsageChart days={days} series={usageSeries} />);

        expect(chartProps().valueTicks).toEqual([0, 2000, 4000, 6000, 8000]);
        expect(chartProps().valueRange).toEqual({ min: 0, max: 8000 });
        expect(chartProps().transformYAxisValue?.(6000)).toBe('6.0k');
    });

    it('steps the value axis by 1, 2, 2.5 or 5 times a power of ten', () => {
        const series = USAGE_TOKEN_SERIES.api;
        const peak = (apiOutputTokens: number) => [{ date: '2026-11-01', apiOutputTokens }];

        expect(getValueTicks(peak(330_000), series)).toEqual([0, 100_000, 200_000, 300_000, 400_000]);
        expect(getValueTicks(peak(1_450_000), series)).toEqual([0, 500_000, 1_000_000, 1_500_000]);
        expect(getValueTicks(peak(900), series)).toEqual([0, 250, 500, 750, 1000]);
        expect(getValueTicks(peak(0), series)).toEqual([0, 1]);
    });

    it('steps the value axis by whole numbers when the busiest day has only a few tokens', () => {
        const series = USAGE_TOKEN_SERIES.api;
        const peak = (apiOutputTokens: number) => [{ date: '2026-11-01', apiOutputTokens }];

        expect(getValueTicks(peak(1), series)).toEqual([0, 1]);
        expect(getValueTicks(peak(2), series)).toEqual([0, 1, 2]);
        expect(getValueTicks(peak(3), series)).toEqual([0, 1, 2, 3]);
    });

    it('draws a column a week past a month of days, counted back from the last day', () => {
        const dates = Array.from({ length: 90 }, (_, index) =>
            new Date(Date.UTC(2026, 8, 25 + index)).toISOString().slice(0, 10)
        );
        const longDays = dates.map((date) => ({ date, apiOutputTokens: 1, cost: 0.5 }));
        render(<ApiTokenUsageChart days={longDays} series={USAGE_TOKEN_SERIES.api} />);

        const weeks = getWeeklyColumns(longDays, USAGE_TOKEN_SERIES.api);
        expect(weeks).toHaveLength(13);
        expect(weeks[0]).toMatchObject({ date: '2026-09-25', endDate: '2026-09-30', apiOutputTokens: 6, cost: 3 });
        expect(weeks[12]).toMatchObject({ date: '2026-12-17', endDate: '2026-12-23', apiOutputTokens: 7, cost: 3.5 });
        expect(chartProps().labels).toHaveLength(13);
        expect(chartProps().series?.[2].values).toEqual(weeks.map(({ apiOutputTokens }) => apiOutputTokens));

        const { container } = render(<>{chartProps().renderTooltip?.({ index: 12, label: '' })}</>);
        expect(container.textContent).toContain('Dec 17 – Dec 23');
    });

    it('keeps a column a day up to a month', () => {
        const monthDays = Array.from({ length: 31 }, (_, index) => ({
            date: new Date(Date.UTC(2026, 11, 1 + index)).toISOString().slice(0, 10),
        }));
        render(<ApiTokenUsageChart days={monthDays} series={USAGE_TOKEN_SERIES.api} />);

        expect(chartProps().labels).toHaveLength(31);
    });

    it('writes only as many dates as fit side by side, always the latest', () => {
        const labels = Array.from({ length: 30 }, () => 'Dec 23');

        expect(getLabelStep(labels, 820, 40)).toBe(3);
        expect(getLabelStep(labels, 280, 40)).toBe(6);
        expect(getLabelStep(labels.slice(0, 7), 820, 40)).toBe(1);
        expect(getLabelStep(labels, 0, 40)).toBe(1);

        render(<ApiTokenUsageChart days={days} series={usageSeries} />);
        expect(chartProps().transformXAxisValue?.('Nov 2', 1)).toBe('Nov 2');
    });

    it('lists the day’s nonzero series under their source, and the balance used, in the tooltip', () => {
        render(<ApiTokenUsageChart days={days} series={usageSeries} formatBalance={(value) => `€${value}`} />);
        const { container } = render(<>{chartProps().renderTooltip?.({ index: 0, label: 'Nov 1' })}</>);

        expect(container.textContent).toBe('Nov 1APIUncached input: 1.2kCached input: 800Output: 300Balance used: €2');
    });

    it('takes the height it is given', () => {
        const { container } = render(<ApiTokenUsageChart days={days} series={usageSeries} height={228} />);

        expect((container.firstElementChild as HTMLElement).style.getPropertyValue('--h-custom')).toBe('228px');
    });
});
