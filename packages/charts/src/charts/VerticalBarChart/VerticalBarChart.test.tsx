import { render, screen } from '@testing-library/react';
import type { CartesianScaleOptions, ChartData, Scale, TooltipItem, TooltipModel, TooltipOptions } from 'chart.js';
import { vi } from 'vitest';

import type { TrendChartPlaceholderTicksOptions } from '../../plugins/trendChartPlaceholderTicks/trendChartPlaceholderTicks';
import { TREND_CHART_PLACEHOLDER_TICKS_PLUGIN_ID } from '../../plugins/trendChartPlaceholderTicks/trendChartPlaceholderTicks';
import type { BarChartOptions } from '../../primitives/BarChart';
import { VerticalBarChart } from './VerticalBarChart';
import type { ColumnSeries } from './VerticalBarChart.types';
import { ARRIVAL, COLUMN, SKELETON_LABELS, VALUE_AXIS_WIDTH } from './constants';

const captured = vi.hoisted(() => ({
    calls: [] as { data: ChartData<'bar'>; options: BarChartOptions }[],
}));

vi.mock('react-chartjs-2', () => ({
    Bar: ({ data, options, ...canvasProps }: { data: ChartData<'bar'>; options: BarChartOptions }) => {
        captured.calls.push({ data, options });

        return <canvas data-testid="bar" {...canvasProps} />;
    },
    Line: () => null,
}));

const COLOR = {
    primary: '#6d4aff',
    info: '#239ece',
    warning: '#ff9900',
    danger: '#dc3251',
    textWeak: '#5c5958',
    border: '#d1cfcd',
    borderWeak: '#eae7e4',
} as const;

const lastCall = () => captured.calls[captured.calls.length - 1];

const lastData = () => lastCall().data;

const datasetColors = (index: number) => lastData().datasets[index].backgroundColor as string[];

const lastOptions = () => lastCall().options;

const columnAxis = () => lastOptions().scales?.x as CartesianScaleOptions;

const valueAxis = () => lastOptions().scales?.y as CartesianScaleOptions & { beginAtZero?: boolean };

const plugins = () => lastOptions().plugins ?? {};

const placeholderTicks = () => plugins()[TREND_CHART_PLACEHOLDER_TICKS_PLUGIN_ID] as TrendChartPlaceholderTicksOptions;

const tooltip = () => plugins().tooltip as TooltipOptions<'bar'>;

const tooltipReading = (label: string, y: number | null) =>
    tooltip().callbacks.label.call(
        {} as TooltipModel<'bar'>,
        {
            dataset: { label },
            parsed: { y },
        } as TooltipItem<'bar'>
    );

const columnLabel = (label: string, index = 0) =>
    String(
        columnAxis().ticks.callback.call({ getLabelForValue: () => label } as unknown as Scale, index, index, []) ?? ''
    );

const labels = ['Nov 30', 'Dec 1', 'Dec 2'];

const series: ColumnSeries[] = [
    { name: 'Received', values: [3000, 3200, 2900], fill: 'info' },
    { name: 'Sent', values: [600, 4800, 650], fill: 'primary' },
];

beforeEach(() => {
    captured.calls.length = 0;
});

describe('VerticalBarChart columns', () => {
    it('draws one column per label, one dataset per series, in the order they were given', () => {
        render(<VerticalBarChart labels={labels} series={series} />);

        expect(lastData().labels).toEqual(labels);
        expect(lastData().datasets.map(({ label, data }) => ({ label, data }))).toEqual([
            { label: 'Received', data: [3000, 3200, 2900] },
            { label: 'Sent', data: [600, 4800, 650] },
        ]);
    });

    it('stacks the series on one value axis that starts at zero', () => {
        render(<VerticalBarChart labels={labels} series={series} />);

        expect(columnAxis().stacked).toBe(true);
        expect(valueAxis().stacked).toBe(true);
        expect(valueAxis().beginAtZero).toBe(true);
    });

    it('rounds only the top of each stack', () => {
        render(<VerticalBarChart labels={labels} series={series} />);

        expect(lastData().datasets.map(({ borderRadius }) => borderRadius)).toEqual([0, COLUMN.radius]);
    });

    it('draws nothing where there is nothing to draw', () => {
        render(<VerticalBarChart />);

        expect(lastData().labels).toEqual([]);
        expect(lastData().datasets).toEqual([]);
    });
});

describe('VerticalBarChart colours', () => {
    it('paints each series in the colour it means', () => {
        render(<VerticalBarChart labels={labels} series={series} />);

        expect(datasetColors(0)).toEqual([COLOR.info, COLOR.info, COLOR.info]);
        expect(datasetColors(1)).toEqual([COLOR.primary, COLOR.primary, COLOR.primary]);
    });

    it('paints a highlighted column whole, every series alike, in warning by default', () => {
        render(<VerticalBarChart labels={labels} series={series} highlightedIndexes={[1]} />);

        expect(datasetColors(0)).toEqual([COLOR.info, COLOR.warning, COLOR.info]);
        expect(datasetColors(1)).toEqual([COLOR.primary, COLOR.warning, COLOR.primary]);
    });

    it('paints a highlighted column in the colour a caller asks for', () => {
        render(<VerticalBarChart labels={labels} series={series} highlightedIndexes={[2]} highlightFill="danger" />);

        expect(datasetColors(1)).toEqual([COLOR.primary, COLOR.primary, COLOR.danger]);
    });

    it('rules the value axis faintly and writes its readings weak', () => {
        render(<VerticalBarChart labels={labels} series={series} />);

        expect(valueAxis().grid.color).toBe(COLOR.borderWeak);
        expect(valueAxis().ticks.color).toBe(COLOR.textWeak);
        expect(columnAxis().grid.display).toBe(false);
    });
});

describe('VerticalBarChart labels and tooltip', () => {
    it('writes each column label as it is, or as a caller transforms it', () => {
        const { rerender } = render(<VerticalBarChart labels={labels} series={series} />);

        expect(columnLabel('Dec 1', 1)).toBe('Dec 1');

        rerender(
            <VerticalBarChart
                labels={labels}
                series={series}
                transformXAxisValue={(label, index) => (index === 0 ? label : '')}
            />
        );

        expect(columnLabel('Dec 1', 1)).toBe('');
        expect(columnLabel('Nov 30', 0)).toBe('Nov 30');
    });

    it('names the series a reading belongs to in the tooltip', () => {
        render(
            <VerticalBarChart labels={labels} series={series} transformTooltipValue={(value) => `${value} emails`} />
        );

        expect(tooltipReading('Sent', 4800)).toBe('Sent: 4800 emails');
        expect(tooltipReading('Sent', null)).toBe('');
    });

    it('reserves room for the value axis so the plot does not move between load and view', () => {
        render(<VerticalBarChart labels={labels} series={series} />);
        const axis = { width: 12 } as unknown as Scale;

        valueAxis().afterFit?.(axis);

        expect(axis.width).toBe(VALUE_AXIS_WIDTH);
    });
});

describe('VerticalBarChart loading', () => {
    it('draws placeholder columns in the border colour, with no labels and no tooltip, under a shimmer', () => {
        render(<VerticalBarChart mode="load" labels={labels} series={series} />);

        expect(lastData().labels).toEqual(SKELETON_LABELS);
        expect(datasetColors(0).every((color) => color === COLOR.border)).toBe(true);
        expect(placeholderTicks().enabled).toBe(true);
        expect(tooltip().enabled).toBe(false);
        expect(lastOptions().animation).toBe(false);
        expect(screen.getByTestId('vertical-bar-chart-shimmer')).toBeInTheDocument();
    });

    it('animates the columns in once it has readings', () => {
        render(<VerticalBarChart labels={labels} series={series} />);

        expect(lastOptions().animation).toEqual(ARRIVAL);
        expect(screen.queryByTestId('vertical-bar-chart-shimmer')).not.toBeInTheDocument();
    });
});

describe('VerticalBarChart accessibility', () => {
    it('hides the canvas from assistive tech unless it is named', () => {
        const { rerender } = render(<VerticalBarChart labels={labels} series={series} />);

        expect(screen.getByTestId('bar')).toHaveAttribute('aria-hidden', 'true');

        rerender(<VerticalBarChart labels={labels} series={series} ariaLabel="Mail volume" />);

        expect(screen.getByRole('img', { name: 'Mail volume' })).toBeInTheDocument();
    });
});
