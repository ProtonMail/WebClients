import { render, screen } from '@testing-library/react';

import type { VerticalBarChartProps } from '@proton/charts/VerticalBarChart.types';

import { ApiTokenUsageChart } from './ApiTokenUsageChart';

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
        apiInputTokens: 1200,
        apiOutputTokens: 300,
        chatInputTokens: 0,
        chatOutputTokens: 0,
        cost: 2,
    },
    { date: '2026-11-02', apiInputTokens: 4000, apiOutputTokens: 1500, chatInputTokens: 900, chatOutputTokens: 100 },
];

describe('ApiTokenUsageChart', () => {
    it('stacks input and output per source, each source in its colour and its output in the lighter shade', () => {
        render(<ApiTokenUsageChart days={days} />);

        expect(chartProps().series?.map(({ values, fill, light }) => ({ values, fill, light }))).toEqual([
            { values: [1200, 4000], fill: 'primary', light: false },
            { values: [300, 1500], fill: 'primary', light: true },
            { values: [0, 900], fill: 'warning', light: false },
            { values: [0, 100], fill: 'warning', light: true },
        ]);
        expect(chartProps().labels).toHaveLength(2);
    });

    it('tops the value axis at a round step above the busiest day, and writes token counts on it', () => {
        render(<ApiTokenUsageChart days={days} />);

        expect(chartProps().valueRange).toEqual({ min: 0, max: 6500 });
        expect(chartProps().transformYAxisValue?.(6500)).toBe('6.5k');
    });

    it('lists the day’s nonzero series and the balance used in the tooltip', () => {
        render(<ApiTokenUsageChart days={days} formatBalance={(value) => `€${value}`} />);
        render(<>{chartProps().renderTooltip?.({ index: 0, label: 'Nov 1' })}</>);

        expect(screen.getByText(/API input/)).toHaveTextContent('1.2k');
        expect(screen.getByText(/API output/)).toHaveTextContent('300');
        expect(screen.queryByText(/Chat input/)).not.toBeInTheDocument();
        expect(screen.getByText(/Balance used/)).toHaveTextContent('€2');
    });

    it('takes the height it is given', () => {
        const { container } = render(<ApiTokenUsageChart days={days} height={228} />);

        expect((container.firstElementChild as HTMLElement).style.getPropertyValue('--h-custom')).toBe('228px');
    });
});
