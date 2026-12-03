import { render, screen } from '@testing-library/react';
import { vi } from 'vitest';

import { getChartColors } from '../../theme';
import { ColumnChart, type ColumnDataPoint } from './ColumnChart';

const captured = vi.hoisted(() => ({ calls: [] as { type: string; data: unknown; options: unknown }[] }));
const reducedMotion = vi.hoisted(() => ({ value: false }));

vi.mock('react-chartjs-2', () => ({
    Chart: ({ type, data, options, ...canvasProps }: { type: string; data: unknown; options: unknown }) => {
        captured.calls.push({ type, data, options });

        return <canvas data-testid="chart" {...canvasProps} />;
    },
}));

vi.mock('@proton/hooks/useReducedMotion', () => ({ useReducedMotion: () => reducedMotion.value }));

type CapturedDataset = {
    type: 'bar' | 'line';
    label?: string;
    data: (number | null)[];
    backgroundColor?: string;
    hoverBackgroundColor?: string;
    borderColor?: string;
    spanGaps?: boolean;
    order: number;
    pointRadius?: (context: { dataIndex: number }) => number;
};

type TooltipItem = { parsed: { y: number | null }; datasetIndex: number; dataset: { label?: string } };

type TickCallback = (this: { getLabelForValue: (value: number) => string }, value: number, index: number) => string;

type CapturedOptions = {
    animation: false | object;
    plugins: {
        tooltip: {
            filter: (item: TooltipItem) => boolean;
            callbacks: { title?: () => string; label: (item: TooltipItem) => string };
        };
    };
    scales: {
        x: { ticks: { autoSkip: boolean; callback: TickCallback } };
        y: {
            min?: number;
            max?: number;
            ticks: { precision?: number; callback: TickCallback };
            afterBuildTicks?: (axis: { min: number; max: number; ticks: { value: number }[] }) => void;
        };
    };
};

const last = () => captured.calls[captured.calls.length - 1];
const lastData = () => last().data as { labels: string[]; datasets: CapturedDataset[] };
const lastOptions = () => last().options as CapturedOptions;

const DAYS: ColumnDataPoint[] = [
    { label: 'Jan 1', value: 4, line: 4 },
    { label: 'Jan 2', value: 6, line: 5 },
    { label: 'Jan 3', value: 0, line: null },
];

const labels = ['Jan 1', 'Jan 2', 'Jan 3'];
const scale = { getLabelForValue: (value: number) => labels[value] ?? String(value) };

describe('<ColumnChart />', () => {
    beforeEach(() => {
        captured.calls = [];
        reducedMotion.value = false;
    });

    it('draws one tinted column per reading, full colour while hovered', () => {
        render(
            <ColumnChart
                data={[
                    { label: 'Jan 1', value: 4 },
                    { label: 'Jan 2', value: null },
                ]}
                fill="info"
            />
        );

        const { type } = last();
        const { labels: drawnLabels, datasets } = lastData();
        expect(type).toBe('bar');
        expect(drawnLabels).toEqual(['Jan 1', 'Jan 2']);
        expect(datasets).toHaveLength(1);
        expect(datasets[0]).toMatchObject({
            type: 'bar',
            data: [4, null],
            hoverBackgroundColor: getChartColors().info,
        });
        expect(datasets[0].backgroundColor).not.toBe(getChartColors().info);
    });

    it('draws the line over the columns, broken where it has no reading', () => {
        render(<ColumnChart data={DAYS} lineFill="primary" columnsName="Seats" lineName="Average" />);

        const [columns, line] = lastData().datasets;
        expect(line).toMatchObject({
            type: 'line',
            label: 'Average',
            data: [4, 5, null],
            borderColor: getChartColors().primary,
            spanGaps: false,
        });
        expect(columns.label).toBe('Seats');
        expect(line.order).toBeLessThan(columns.order);
    });

    it('marks only the line’s latest reading when asked', () => {
        const { rerender } = render(<ColumnChart data={DAYS} />);
        const radii = () => [0, 1, 2].map((dataIndex) => lastData().datasets[1].pointRadius?.({ dataIndex }));

        expect(radii()).toEqual([0, 0, 0]);

        rerender(<ColumnChart data={DAYS} showLatestPoint />);
        expect(radii()).toEqual([0, 4, 0]);
    });

    it('names each reading in the tooltip and skips the ones the line does not have', () => {
        render(
            <ColumnChart
                data={DAYS}
                columnsName="Seats"
                lineName="Average"
                transformTooltipValue={(value, series) => (series === 'line' ? value.toFixed(1) : String(value))}
            />
        );

        const { filter, callbacks } = lastOptions().plugins.tooltip;
        expect(callbacks.label({ parsed: { y: 6 }, datasetIndex: 0, dataset: { label: 'Seats' } })).toBe('Seats: 6');
        expect(callbacks.label({ parsed: { y: 5 }, datasetIndex: 1, dataset: { label: 'Average' } })).toBe(
            'Average: 5.0'
        );
        expect(filter({ parsed: { y: null }, datasetIndex: 1, dataset: {} })).toBe(false);
        expect(callbacks.title).toBeUndefined();
    });

    it('pins the value axis to the range and ticks it is given', () => {
        render(<ColumnChart data={DAYS} valueRange={{ min: 0, max: 10 }} valueTicks={[0, 5, 10, 15]} wholeValues />);

        const { y } = lastOptions().scales;
        expect(y).toMatchObject({ min: 0, max: 10, ticks: { precision: 0 } });

        const axis = { min: 0, max: 10, ticks: [] as { value: number }[] };
        y.afterBuildTicks?.(axis);
        expect(axis.ticks).toEqual([{ value: 0 }, { value: 5 }, { value: 10 }]);
    });

    it('offers every label to the caller once it writes them', () => {
        const { rerender } = render(<ColumnChart data={DAYS} />);
        expect(lastOptions().scales.x.ticks.autoSkip).toBe(true);

        rerender(<ColumnChart data={DAYS} transformXAxisValue={(label, index) => (index % 2 === 0 ? label : '')} />);
        const { ticks } = lastOptions().scales.x;
        expect(ticks.autoSkip).toBe(false);
        expect([0, 1, 2].map((index) => ticks.callback.call(scale, index, index))).toEqual(['Jan 1', '', 'Jan 3']);
    });

    it('stays still under reduced motion', () => {
        reducedMotion.value = true;
        render(<ColumnChart data={DAYS} />);

        expect(lastOptions().animation).toBe(false);
    });

    it('hides the canvas from assistive tech unless it is named', () => {
        const { rerender } = render(<ColumnChart data={DAYS} />);
        expect(screen.getByTestId('chart')).toHaveAttribute('aria-hidden', 'true');

        rerender(<ColumnChart data={DAYS} ariaLabel="Licenses usage" />);
        expect(screen.getByRole('img', { name: 'Licenses usage' })).toBeInTheDocument();
    });
});
