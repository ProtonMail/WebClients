import { act, render, screen } from '@testing-library/react';
import type { Chart, ChartData, Scale, TooltipItem, TooltipModel, TooltipOptions } from 'chart.js';
import { vi } from 'vitest';

import type { TrendChartThresholdOptions } from '../../plugins/trendChartThreshold/trendChartThreshold';
import { TREND_CHART_THRESHOLD_PLUGIN_ID } from '../../plugins/trendChartThreshold/trendChartThreshold';
import type { LineChartOptions } from '../../primitives/LineChart';
import { getChartColors } from '../../theme';
import { ComparisonChart } from './ComparisonChart';
import type { ComparisonSeries } from './ComparisonChart.types';

const captured = vi.hoisted(() => ({
    calls: [] as { data: ChartData<'line'>; options: LineChartOptions }[],
}));
const reducedMotion = vi.hoisted(() => ({ value: false }));

vi.mock('react-chartjs-2', () => ({
    Line: ({ data, options, ...canvasProps }: { data: ChartData<'line'>; options: LineChartOptions }) => {
        captured.calls.push({ data, options });

        return <canvas data-testid="line" {...canvasProps} />;
    },
    Bar: () => null,
}));

vi.mock('@proton/hooks/useReducedMotion', () => ({ useReducedMotion: () => reducedMotion.value }));

const lastCall = () => captured.calls[captured.calls.length - 1];

const datasetAt = (index: number) => lastCall().data.datasets[index] as unknown as Record<string, unknown>;

const plugins = () => lastCall().options.plugins ?? {};

const tooltip = () => plugins().tooltip as TooltipOptions<'line'>;

const scales = () => lastCall().options.scales ?? {};

const labels = ['Jan 1', 'Jan 2', 'Jan 3'];

const series: ComparisonSeries[] = [
    { name: 'AAPL', values: [0, 1.5, 2.25] },
    { name: 'MSFT', values: [0, -0.5, null] },
];

beforeEach(() => {
    captured.calls.length = 0;
    reducedMotion.value = false;
});

describe('<ComparisonChart />', () => {
    it('draws one line per series, in the palette’s colours unless a series names its own', () => {
        const colors = getChartColors();
        const { rerender } = render(<ComparisonChart labels={labels} series={series} />);

        expect(lastCall().data.labels).toEqual(labels);
        expect(datasetAt(0)).toMatchObject({ label: 'AAPL', data: [0, 1.5, 2.25], borderColor: colors.primary });
        expect(datasetAt(1)).toMatchObject({ label: 'MSFT', spanGaps: false, borderColor: colors.success });

        rerender(<ComparisonChart labels={labels} series={[{ ...series[0], fill: 'danger' }]} />);

        expect(datasetAt(0).borderColor).toBe(colors.danger);
    });

    it('curves the lines only when asked', () => {
        const { rerender } = render(<ComparisonChart labels={labels} series={series} />);

        expect(datasetAt(0).cubicInterpolationMode).toBe('default');

        rerender(<ComparisonChart labels={labels} series={series} smooth />);

        expect(datasetAt(0).cubicInterpolationMode).toBe('monotone');
    });

    it('rules the baseline across the chart in the border colour, solid', () => {
        render(<ComparisonChart labels={labels} series={series} baseline={0} />);

        expect(plugins()[TREND_CHART_THRESHOLD_PLUGIN_ID] as TrendChartThresholdOptions).toEqual({
            value: 0,
            color: getChartColors().border,
            dash: [],
        });
    });

    it('writes the axes and tooltip as a caller transforms them', () => {
        render(
            <ComparisonChart
                labels={labels}
                series={series}
                transformXAxisValue={(label, index) => (index === 0 ? label : '')}
                transformYAxisValue={(value) => `${value}%`}
                transformTooltipValue={(value) => `+${value.toFixed(1)}%`}
            />
        );

        expect(scales().x?.ticks?.autoSkip).toBe(false);

        const scale = { getLabelForValue: (value: number) => labels[value] } as unknown as Scale;
        expect(scales().x?.ticks?.callback?.call(scale, 1, 1, [])).toBe('');
        expect(scales().x?.ticks?.callback?.call(scale, 0, 0, [])).toBe('Jan 1');
        expect(scales().y?.ticks?.callback?.call(scale, 2, 0, [])).toBe('2%');

        const reading = (y: number | null) =>
            tooltip().callbacks.label.call(
                {} as TooltipModel<'line'>,
                {
                    dataset: { label: 'AAPL' },
                    parsed: { y },
                } as TooltipItem<'line'>
            );
        expect(reading(1.5)).toBe('AAPL: +1.5%');
        expect(
            tooltip().filter.call(
                {} as TooltipModel<'line'>,
                { parsed: { y: null } } as TooltipItem<'line'>,
                0,
                [],
                {} as never
            )
        ).toBe(false);
    });

    it('hands the tooltip to the caller when asked', () => {
        render(<ComparisonChart labels={labels} series={series} renderTooltip={({ label }) => `On ${label}`} />);

        expect(tooltip().enabled).toBe(false);

        act(() => {
            tooltip().external.call({} as TooltipModel<'line'>, {
                chart: { width: 300 } as Chart,
                tooltip: {
                    opacity: 1,
                    caretX: 20,
                    caretY: 20,
                    dataPoints: [{ dataIndex: 1, label: 'Jan 2' }],
                } as unknown as TooltipModel<'line'>,
            });
        });

        expect(screen.getByTestId('chart-html-tooltip')).toHaveTextContent('On Jan 2');
    });

    it('stays still under reduced motion', () => {
        reducedMotion.value = true;
        render(<ComparisonChart labels={labels} series={series} />);

        expect(lastCall().options.animation).toBe(false);
    });

    it('hides the canvas from assistive tech unless it is named', () => {
        const { rerender } = render(<ComparisonChart labels={labels} series={series} />);

        expect(screen.getByTestId('line')).toHaveAttribute('aria-hidden', 'true');

        rerender(<ComparisonChart labels={labels} series={series} ariaLabel="Price change" />);

        expect(screen.getByRole('img', { name: 'Price change' })).toBeInTheDocument();
    });

    it('writes its axes and tooltip in the chart font', () => {
        render(<ComparisonChart labels={labels} series={series} />);

        expect(scales().x?.ticks?.font).toEqual({ size: 12 });
        expect(scales().y?.ticks?.font).toEqual({ size: 12 });
        expect(tooltip()).toMatchObject({ titleFont: { size: 12 }, bodyFont: { size: 12 } });
    });
});
