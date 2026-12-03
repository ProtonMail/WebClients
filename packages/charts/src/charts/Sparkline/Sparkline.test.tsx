import { act, render, screen } from '@testing-library/react';
import { vi } from 'vitest';

import { getChartColors } from '../../theme';
import { Sparkline } from './Sparkline';

const captured = vi.hoisted(() => ({ calls: [] as { data: unknown; options: unknown }[] }));
const reducedMotion = vi.hoisted(() => ({ value: false }));

vi.mock('react-chartjs-2', () => ({
    Line: ({ data, options, ...canvasProps }: { data: unknown; options: unknown }) => {
        captured.calls.push({ data, options });

        return <canvas data-testid="line" {...canvasProps} />;
    },
    Bar: () => null,
}));

vi.mock('@proton/hooks/useReducedMotion', () => ({ useReducedMotion: () => reducedMotion.value }));

type CapturedDataset = {
    data: (number | null)[];
    spanGaps: boolean;
    borderColor: string;
    backgroundColor: string;
    borderWidth: number;
    fill: boolean;
    tension: number;
    pointRadius: number;
    pointHoverRadius: number;
};

type ExternalTooltip = (context: {
    chart: { width: number };
    tooltip: { opacity: number; caretX: number; caretY: number; dataPoints: { dataIndex: number; label: string }[] };
}) => void;

type CapturedOptions = {
    animation?: false;
    events?: string[];
    interaction?: { mode: string; intersect: boolean };
    plugins: { tooltip: { enabled: boolean; external?: ExternalTooltip } };
    scales: { x: { display: boolean }; y: { display: boolean } };
};

const last = () => captured.calls[captured.calls.length - 1];
const lastData = () => last().data as { labels: string[]; datasets: CapturedDataset[] };
const lastOptions = () => last().options as CapturedOptions;

describe('<Sparkline />', () => {
    beforeEach(() => {
        captured.calls = [];
        reducedMotion.value = false;
    });

    it('draws the readings as a bare primary line', () => {
        render(<Sparkline data={[3, null, 5]} />);

        const { labels, datasets } = lastData();
        expect(labels).toEqual(['0', '1', '2']);
        expect(datasets).toHaveLength(1);
        expect(datasets[0]).toMatchObject({
            data: [3, null, 5],
            spanGaps: true,
            borderColor: getChartColors().primary,
            borderWidth: 2,
            fill: false,
            tension: 0,
            pointRadius: 0,
            pointHoverRadius: 0,
        });
    });

    it('hides the axes and tooltip and ignores pointer events', () => {
        render(<Sparkline data={[1, 2]} />);

        const options = lastOptions();
        expect(options.scales.x.display).toBe(false);
        expect(options.scales.y.display).toBe(false);
        expect(options.plugins.tooltip.enabled).toBe(false);
        expect(options.events).toEqual([]);
        expect(options.animation).toBeUndefined();
    });

    it('resolves the fill against the theme and shades the area when asked', () => {
        render(<Sparkline data={[1, 2]} fill="danger" area borderWidth={1} tension={0.4} />);

        const [dataset] = lastData().datasets;
        expect(dataset.borderColor).toBe(getChartColors().danger);
        expect(dataset.backgroundColor).toMatch(/^rgba\(.*0\.15\)$/);
        expect(dataset).toMatchObject({ fill: true, borderWidth: 1, tension: 0.4 });
    });

    it('stops animating for reduced motion', () => {
        reducedMotion.value = true;
        render(<Sparkline data={[1, 2]} />);

        expect(lastOptions().animation).toBe(false);
    });

    it('is hidden from assistive tech unless named', () => {
        const { rerender } = render(<Sparkline data={[1, 2]} />);
        expect(screen.getByTestId('line')).toHaveAttribute('aria-hidden', 'true');

        rerender(<Sparkline data={[1, 2]} ariaLabel="Bitcoin price, last 24 hours" />);
        expect(screen.getByRole('img', { name: 'Bitcoin price, last 24 hours' })).toBeInTheDocument();
    });

    it('hands the reading under the pointer to the caller and marks it, once given a tooltip', () => {
        render(<Sparkline data={[3, 4, 5]} renderTooltip={({ index }) => `Reading ${index}`} />);

        const options = lastOptions();
        expect(options.events).toBeUndefined();
        expect(options.interaction).toEqual({ mode: 'index', intersect: false });
        expect(options.plugins.tooltip.enabled).toBe(false);
        expect(lastData().datasets[0].pointHoverRadius).toBeGreaterThan(0);

        act(() => {
            options.plugins.tooltip.external?.({
                chart: { width: 200 },
                tooltip: { opacity: 1, caretX: 50, caretY: 10, dataPoints: [{ dataIndex: 1, label: '1' }] },
            });
        });

        expect(screen.getByTestId('chart-html-tooltip')).toHaveTextContent('Reading 1');
    });
});
