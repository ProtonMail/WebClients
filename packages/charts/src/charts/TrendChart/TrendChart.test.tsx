import { render, screen } from '@testing-library/react';
import { vi } from 'vitest';

import { TREND_CHART_THRESHOLD_PLUGIN_ID } from '../../plugins/trendChartThreshold/trendChartThreshold';
import type { TrendChartThresholdOptions } from '../../plugins/trendChartThreshold/trendChartThreshold';
import { TrendChart } from './TrendChart';
import type { AxisTick } from './TrendChart.types';
import { ARRIVAL, AXIS, BORDER_WIDTH, LATEST_POINT_RADIUS, TENSION } from './constants';

const captured = vi.hoisted(() => ({ calls: [] as { data: unknown; options: unknown }[] }));

vi.mock('react-chartjs-2', () => ({
    Line: ({ data, options, ...canvasProps }: { data: unknown; options: unknown }) => {
        captured.calls.push({ data, options });

        return <canvas data-testid="line" {...canvasProps} />;
    },
    Bar: () => null,
    Doughnut: () => null,
}));

const lastData = () => captured.calls[captured.calls.length - 1].data as { labels: string[] };

type CapturedDataset = {
    spanGaps?: boolean | number;
    data: number[];
    clip?: number;
    borderWidth?: number;
    tension?: number;
    borderColor?: (context: unknown) => unknown;
    backgroundColor?: (context: unknown) => unknown;
    pointRadius?: (context: { dataIndex: number }) => number;
    pointBackgroundColor?: (context: unknown) => unknown;
};

const lastDataset = () =>
    (captured.calls[captured.calls.length - 1].data as { datasets: CapturedDataset[] }).datasets[0];

const gradientSpy = () => {
    const stops: [number, string][] = [];

    const gradient = { addColorStop: (offset: number, color: string) => stops.push([offset, color]) };

    return {
        stops,
        ctx: { createLinearGradient: () => gradient },
    };
};

const scriptableContext = ({
    ctx,
    top = 0,
    bottom = 100,
    pixelForValue = (value: number) => 100 - value,
}: {
    ctx?: unknown;
    top?: number;
    bottom?: number;
    pixelForValue?: (value: number) => number;
} = {}) => ({
    chart: {
        ctx,
        chartArea: { top, bottom },
        scales: { y: { getPixelForValue: pixelForValue } },
    },
});

interface FakeAxis {
    min: number;
    max: number;
    ticks: { value: number; major?: boolean }[];
}

interface FakeTicks {
    precision?: number;
    maxTicksLimit?: number;
    color?: (context: { tick?: { value: number } }) => string;
    maxRotation?: number;
    autoSkip?: boolean;
    callback: (
        this: { getLabelForValue: (value: number) => string },
        value: number,
        index: number,
        ticks: AxisTick[]
    ) => string;
}

const yAxis = () =>
    (
        captured.calls[captured.calls.length - 1].options as {
            scales: {
                y: {
                    min?: number;
                    max?: number;
                    afterBuildTicks?: (axis: FakeAxis) => void;
                    afterFit?: (axis: FakeFit) => void;
                    ticks: FakeTicks;
                    grid?: { display?: boolean };
                    border?: { display?: boolean };
                };
            };
        }
    ).scales.y;

/**
 * Where the series sits in the plot, as a fraction of its height, 0 along the bottom and 1 along
 * the top — the reading an eye takes off a chart, rather than the numbers behind it.
 *
 * Only a pinned axis can be read this way. chart.js maps a value into a window linearly, which is
 * what this repeats, but it chooses the window itself when nothing pinned one, rounding it outward
 * to land on round ticks. Modelling that here would be guessing at the renderer, so an unpinned
 * chart is refused rather than answered wrongly.
 */
const lineHeights = () => {
    const { min, max } = yAxis();

    if (min === undefined || max === undefined) {
        throw new Error('lineHeights reads a pinned axis: an unpinned one is fitted by chart.js, not by this helper');
    }

    return lastDataset().data.map((value) => (value - min) / (max - min));
};

/** What chart.js hands `afterFit`: the room the axis measured for itself, for the hook to adjust. */
interface FakeFit {
    width: number;
    height: number;
}

/** The room the value axis settles on, having measured `width` for its own labels. */
const fitYAxis = (width: number) => {
    const axis: FakeFit = { width, height: 0 };

    yAxis().afterFit?.(axis);

    return axis.width;
};

/** The room the label axis settles on, having measured `height` for its own labels. */
const fitXAxis = (height: number) => {
    const axis: FakeFit = { width: 0, height };

    (
        captured.calls[captured.calls.length - 1].options as {
            scales: { x: { afterFit?: (axis: FakeFit) => void } };
        }
    ).scales.x.afterFit?.(axis);

    return axis.height;
};

const buildTicks = (values: number[], { min = 0, max = 100 } = {}) => {
    const axis: FakeAxis = { min, max, ticks: values.map((value) => ({ value })) };

    yAxis().afterBuildTicks?.(axis);

    return axis.ticks;
};

const tickValues = (...args: Parameters<typeof buildTicks>) => buildTicks(...args).map(({ value }) => value);

const tickLabel = (value: number, index = 0, ticks: AxisTick[] = [{ value }]) =>
    yAxis().ticks.callback.call({ getLabelForValue: String }, value, index, ticks);

const tooltipLabel = (y: number | null) =>
    (
        captured.calls[captured.calls.length - 1].options as {
            plugins: { tooltip: { callbacks: { label: (context: { parsed: { y: number | null } }) => string } } };
        }
    ).plugins.tooltip.callbacks.label({ parsed: { y } });

const xTicks = () =>
    (
        captured.calls[captured.calls.length - 1].options as {
            scales: { x: { ticks: FakeTicks } };
        }
    ).scales.x.ticks;

const xTickLabel = (labels: string | string[], index = 0, ticks?: AxisTick[]) => {
    const series = Array.isArray(labels) ? labels : [labels];
    const labelAt = (position: number) => series[position] ?? series[series.length - 1];

    return xTicks().callback.call(
        { getLabelForValue: labelAt },
        index,
        index,
        ticks ?? series.map((_, position) => ({ value: position }))
    );
};

const tooltipTitle = () =>
    (
        captured.calls[captured.calls.length - 1].options as {
            plugins: { tooltip: { callbacks: { title?: () => string } } };
        }
    ).plugins.tooltip.callbacks.title;

const thresholdOptions = () =>
    (
        captured.calls[captured.calls.length - 1].options as {
            plugins: { [TREND_CHART_THRESHOLD_PLUGIN_ID]?: TrendChartThresholdOptions };
        }
    ).plugins[TREND_CHART_THRESHOLD_PLUGIN_ID];

const data = [
    { label: 'Mon', value: 10 },
    { label: 'Tue', value: 40 },
    { label: 'Wed', value: 72 },
];

beforeEach(() => {
    captured.calls = [];
});

describe('TrendChart', () => {
    it('forwards the labels and values as a single dataset', () => {
        render(<TrendChart data={data} />);

        expect(lastData().labels).toEqual(['Mon', 'Tue', 'Wed']);
        expect(lastDataset().data).toEqual([10, 40, 72]);
    });

    it("draws the line at the thickness it was given, and at this package's own when it was given none", () => {
        render(<TrendChart data={data} />);

        expect(lastDataset().borderWidth).toBe(BORDER_WIDTH);

        render(<TrendChart data={data} borderWidth={4} />);

        expect(lastDataset().borderWidth).toBe(4);
    });

    it('puts the class name on the box that has the size, not on the canvas', () => {
        const { getByTestId } = render(<TrendChart data={data} className="max-w-custom" />);

        expect(getByTestId('line').parentElement).toHaveClass('max-w-custom');
    });

    it('takes both axes from the container rather than holding an aspect ratio', () => {
        render(<TrendChart data={data} />);

        const options = captured.calls[0].options as { responsive: boolean; maintainAspectRatio: boolean };

        expect(options.responsive).toBe(true);
        expect(options.maintainAspectRatio).toBe(false);
    });

    it('splits the line at the threshold, hard, in the theme colours', () => {
        render(<TrendChart data={data} threshold={80} />);

        const { ctx, stops } = gradientSpy();

        lastDataset().borderColor?.(scriptableContext({ ctx }));

        expect(stops).toEqual([
            [0, '#dc3251'],
            [0.2, '#dc3251'],
            [0.2, '#6d4aff'],
            [1, '#6d4aff'],
        ]);
    });

    it('leaves the line one colour when there is no threshold', () => {
        render(<TrendChart data={data} />);

        expect(lastDataset().borderColor?.(scriptableContext())).toBe('#6d4aff');
    });

    it('takes the two sides of the rule from the colours it was given', () => {
        render(<TrendChart data={data} threshold={80} fill={{ below: 'success', above: 'warning' }} />);

        const { ctx, stops } = gradientSpy();

        lastDataset().borderColor?.(scriptableContext({ ctx }));

        expect(stops).toEqual([
            [0, '#ff9900'],
            [0.2, '#ff9900'],
            [0.2, '#1ea885'],
            [1, '#1ea885'],
        ]);
    });

    it('draws the rule in the colour it introduces', () => {
        render(<TrendChart data={data} threshold={80} fill={{ above: 'warning' }} />);

        expect(thresholdOptions()?.color).toBe('#ff9900');
    });

    it('draws the rule in the colour it was given for it, over the one the series introduces', () => {
        render(<TrendChart data={data} threshold={80} fill={{ above: 'warning' }} thresholdColor="info" />);

        expect(thresholdOptions()?.color).toBe('#239ece');
    });

    it('reads the threshold on the axis in the colour the rule was given', () => {
        render(<TrendChart data={data} threshold={85} fill={{ above: 'warning' }} thresholdColor="info" />);

        expect(yAxis().ticks.color?.({ tick: { value: 85 } })).toBe('#239ece');
        expect(yAxis().ticks.color?.({ tick: { value: 90 } })).toBe('#5c5958');
    });

    it('leaves the series alone: the rule is coloured, not the line above it', () => {
        render(<TrendChart data={data} threshold={80} fill={{ above: 'warning' }} thresholdColor="info" />);

        const { ctx, stops } = gradientSpy();

        lastDataset().borderColor?.(scriptableContext({ ctx }));

        expect(stops).toEqual([
            [0, '#ff9900'],
            [0.2, '#ff9900'],
            [0.2, '#6d4aff'],
            [1, '#6d4aff'],
        ]);
    });

    it('paints the whole series in the one colour the plain shape was given', () => {
        render(<TrendChart data={data} fill="info" />);

        expect(lastDataset().borderColor?.(scriptableContext())).toBe('#239ece');
        expect(lastDataset().backgroundColor?.(scriptableContext())).toBe('rgba(35, 158, 206, 0.16)');
    });

    it("fills under the line in the line's own colour, faintly, on both sides of the rule", () => {
        render(<TrendChart data={data} threshold={80} />);

        const { ctx, stops } = gradientSpy();

        lastDataset().backgroundColor?.(scriptableContext({ ctx }));

        expect(stops).toEqual([
            [0, 'rgba(220, 50, 81, 0.16)'],
            [0.2, 'rgba(220, 50, 81, 0.16)'],
            [0.2, 'rgba(109, 74, 255, 0.16)'],
            [1, 'rgba(109, 74, 255, 0.16)'],
        ]);
    });

    it('gives the threshold a tick of its own on the value axis', () => {
        render(<TrendChart data={data} threshold={85} />);

        expect(tickValues([80, 90])).toEqual([80, 85, 90]);
    });

    it('writes a reading with its own formatter, which is not the axis one', () => {
        render(
            <TrendChart
                data={data}
                transformTooltipValue={(value) => `${value} GB`}
                transformYAxisValue={(value) => `${value}%`}
            />
        );

        expect(tooltipLabel(72)).toBe('72 GB');
        expect(tickLabel(80)).toBe('80%');
    });

    it('shows the bare number as the reading when given no formatter', () => {
        render(<TrendChart data={data} />);

        expect(tooltipLabel(72)).toBe('72');
    });

    it('reads the tooltip value off the chart rather than out of the series it was mounted with', () => {
        const { rerender } = render(<TrendChart data={data} transformTooltipValue={(value) => `${value}%`} />);

        rerender(<TrendChart data={[{ label: 'Mon', value: 5 }]} transformTooltipValue={(value) => `${value}%`} />);

        expect(tooltipLabel(5)).toBe('5%');
    });

    it('drops the name of the sample from the tooltip when asked, leaving the reading', () => {
        render(<TrendChart data={data} showTooltipLabel={false} />);

        expect(tooltipTitle()?.()).toBe('');
    });

    it('leaves the tooltip to name the sample by default', () => {
        render(<TrendChart data={data} />);

        expect(tooltipTitle()).toBeUndefined();
    });

    it("writes the ticks on the time axis with the caller's formatter, from the label rather than the position", () => {
        render(<TrendChart data={data} transformXAxisValue={(label) => label.toUpperCase()} />);

        expect(xTickLabel('Mon')).toBe('MON');
        expect(xTickLabel('Wed')).toBe('WED');
    });

    it('draws neither gridlines nor a rule up the side of the value axis', () => {
        render(<TrendChart data={data} />);

        expect(yAxis().grid?.display).toBe(false);
        expect(yAxis().border?.display).toBe(false);
    });

    it("names a run of samples sharing a label once, at the run's start", () => {
        render(<TrendChart data={data} />);

        expect(xTickLabel(['Wed', 'Wed', 'Thu'], 0)).toBe('Wed');
        expect(xTickLabel(['Wed', 'Wed', 'Thu'], 1)).toBe('');
        expect(xTickLabel(['Wed', 'Wed', 'Thu'], 2)).toBe('Thu');
    });

    it('keeps a run unnamed to its end, however long it is', () => {
        render(<TrendChart data={data} />);

        const week = ['Wed', 'Wed', 'Wed', 'Wed'];

        expect(week.map((_, index) => xTickLabel(week, index))).toEqual(['Wed', '', '', '']);
    });

    it('names a label that returns after another, since that is a run of its own', () => {
        render(<TrendChart data={data} />);

        const week = ['Wed', 'Thu', 'Wed'];

        expect(week.map((_, index) => xTickLabel(week, index))).toEqual(['Wed', 'Thu', 'Wed']);
    });

    it("leaves the caller's formatter unasked for a tick it has already dropped", () => {
        const seen: string[] = [];

        render(
            <TrendChart
                data={data}
                transformXAxisValue={(label) => {
                    seen.push(label);

                    return label.toUpperCase();
                }}
            />
        );

        const week = ['Wed', 'Wed', 'Thu'];

        expect(week.map((_, index) => xTickLabel(week, index))).toEqual(['WED', '', 'THU']);
        expect(seen).toEqual(['Wed', 'Thu']);
    });

    it('keeps the time axis flat and thins it by dropping repeats rather than by counting ticks', () => {
        render(<TrendChart data={data} />);

        expect(xTicks().maxRotation).toBe(0);
        expect(xTicks().autoSkip).toBe(false);
    });

    it('hands the time axis transform which tick it is and every tick', () => {
        const seen: { label: string; index: number; ticks: AxisTick[] }[] = [];
        const ticks: AxisTick[] = [{ value: 0 }, { value: 1 }, { value: 2 }];

        render(
            <TrendChart
                data={data}
                transformXAxisValue={(label, index, all) => {
                    seen.push({ label, index, ticks: all });

                    return label;
                }}
            />
        );

        xTickLabel(['Mon', 'Tue', 'Wed'], 2, ticks);

        expect(seen).toEqual([{ label: 'Wed', index: 2, ticks }]);
    });

    it('hands the value axis transform which tick it is and every tick', () => {
        const seen: { value: number; index: number; ticks: AxisTick[] }[] = [];
        const ticks: AxisTick[] = [{ value: 0 }, { value: 50 }, { value: 100 }];

        render(
            <TrendChart
                data={data}
                transformYAxisValue={(value, index, all) => {
                    seen.push({ value, index, ticks: all });

                    return String(value);
                }}
            />
        );

        tickLabel(50, 1, ticks);

        expect(seen).toEqual([{ value: 50, index: 1, ticks }]);
    });

    it('shows the label as it was given when there is no formatter for the time axis', () => {
        render(<TrendChart data={data} />);

        expect(xTickLabel('Mon')).toBe('Mon');
    });

    it("writes every tick with the caller's formatter, the threshold's included", () => {
        render(<TrendChart data={data} threshold={85} transformYAxisValue={(value) => `${value}%`} />);

        expect(tickLabel(85)).toBe('85%');
        expect(tickLabel(90)).toBe('90%');
    });

    it('leaves the scale to write its own ticks when given no formatter', () => {
        render(<TrendChart data={data} threshold={85} />);

        expect(tickLabel(85)).toBe('85');
        expect(tickLabel(90)).toBe('90');
    });

    it('marks the threshold tick major, so thinning the axis cannot drop it', () => {
        render(<TrendChart data={data} threshold={85} />);

        expect(buildTicks([80, 90]).find(({ value }) => value === 85)?.major).toBe(true);
        expect(buildTicks([80, 90]).find(({ value }) => value === 90)?.major).toBeUndefined();
    });

    it('colours the threshold tick as the rule and leaves the rest of the axis alone', () => {
        render(<TrendChart data={data} threshold={85} fill={{ above: 'warning' }} />);

        expect(yAxis().ticks.color?.({ tick: { value: 85 } })).toBe('#ff9900');
        expect(yAxis().ticks.color?.({ tick: { value: 90 } })).toBe('#5c5958');
    });

    it('leaves the axis untouched when there is no threshold to read on it', () => {
        render(<TrendChart data={data} />);

        expect(yAxis().afterBuildTicks).toBeUndefined();
    });

    it('adds no tick for a threshold the axis already has, or does not reach', () => {
        render(<TrendChart data={data} threshold={80} />);

        expect(tickValues([80, 90])).toEqual([80, 90]);
        expect(tickValues([80, 90], { min: 0, max: 60 })).toEqual([80, 90]);
    });

    describe('with the threshold kept off the axis', () => {
        it('writes no tick for it, so the axis reads only what the scale chose', () => {
            render(<TrendChart data={data} threshold={85} showThresholdLabel={false} />);

            expect(yAxis().afterBuildTicks).toBeUndefined();
        });

        it('leaves a tick the scale chose there in the ordinary colour, rather than marking it out', () => {
            render(<TrendChart data={data} threshold={85} showThresholdLabel={false} />);

            expect(yAxis().ticks.color?.({ tick: { value: 85 } })).toBe('#5c5958');
        });

        it('still rules the threshold across the plot, the axis being the only thing quietened', () => {
            render(<TrendChart data={data} threshold={85} fill={{ above: 'warning' }} showThresholdLabel={false} />);

            expect(thresholdOptions()).toEqual({ value: 85, color: '#ff9900' });
        });

        it('still splits the line at it, since the reading is hidden and not the rule', () => {
            render(<TrendChart data={data} threshold={80} showThresholdLabel={false} />);

            const { ctx, stops } = gradientSpy();

            lastDataset().borderColor?.(scriptableContext({ ctx }));

            expect(stops).toEqual([
                [0, '#dc3251'],
                [0.2, '#dc3251'],
                [0.2, '#6d4aff'],
                [1, '#6d4aff'],
            ]);
        });

        it('still answers for it in the tooltip', () => {
            render(
                <TrendChart
                    data={data}
                    threshold={85}
                    showThresholdLabel={false}
                    transformTooltipValue={(value) => `${value}%`}
                />
            );

            expect(tooltipLabel(85)).toBe('85%');
        });

        it('reads it again when asked to, which is also what a caller that says nothing gets', () => {
            render(<TrendChart data={data} threshold={85} showThresholdLabel />);

            expect(tickValues([80, 90])).toEqual([80, 85, 90]);

            render(<TrendChart data={data} threshold={85} />);

            expect(tickValues([80, 90])).toEqual([80, 85, 90]);
        });

        it('turns the axis back on without remounting, rather than settling it at the first render', () => {
            const { rerender } = render(<TrendChart data={data} threshold={85} showThresholdLabel={false} />);

            expect(yAxis().afterBuildTicks).toBeUndefined();

            rerender(<TrendChart data={data} threshold={85} />);

            expect(tickValues([80, 90])).toEqual([80, 85, 90]);
        });
    });

    it('rejects the two shapes of the prop mixed', () => {
        // @ts-expect-error -- `color` is the plain shape's, and this one has a threshold
        expect(() => render(<TrendChart data={data} threshold={80} fill="info" />)).not.toThrow();

        // @ts-expect-error -- `below` needs a rule to be below
        expect(() => render(<TrendChart data={data} fillBelow="success" />)).not.toThrow();
    });

    it('hands the threshold to the plugin, in the theme colour, rather than adding a dataset', () => {
        render(<TrendChart data={data} threshold={80} />);

        expect(thresholdOptions()).toEqual({ value: 80, color: '#dc3251' });
        expect((captured.calls[0].data as { datasets: unknown[] }).datasets).toHaveLength(1);
    });

    it('moves the rule when the prop changes, rather than capturing it at mount', () => {
        const { rerender } = render(<TrendChart data={data} threshold={80} />);

        expect(thresholdOptions()?.value).toBe(80);

        rerender(<TrendChart data={data} threshold={30} />);

        expect(thresholdOptions()?.value).toBe(30);
    });

    it('configures the plugin with no value when no threshold is given, so it draws nothing', () => {
        render(<TrendChart data={data} />);

        expect(thresholdOptions()?.value).toBeUndefined();
    });

    it('configures the rule on the first render, before any paint', () => {
        vi.stubGlobal('requestAnimationFrame', () => 0);

        render(<TrendChart data={data} threshold={80} />);

        expect(captured.calls).toHaveLength(1);
        expect(thresholdOptions()).toEqual({ value: 80, color: '#dc3251' });
    });
});

describe('TrendChart pinned value axis', () => {
    /** Two series of the same shape, one quiet and one near saturation. */
    const quiet = [
        { label: 'Mon', value: 4 },
        { label: 'Tue', value: 9 },
        { label: 'Wed', value: 12 },
    ];
    const saturated = [
        { label: 'Mon', value: 84 },
        { label: 'Tue', value: 89 },
        { label: 'Wed', value: 92 },
    ];

    const PERCENTAGE = { min: 0, max: 100 };

    it('holds the window it was pinned to', () => {
        render(<TrendChart data={data} valueRange={PERCENTAGE} />);

        expect(yAxis().min).toBe(0);
        expect(yAxis().max).toBe(100);
    });

    it('holds a window that is neither a percentage nor anchored at zero, since the prop takes any two numbers', () => {
        render(<TrendChart data={data} valueRange={{ min: -20, max: 1000 }} />);

        expect(yAxis().min).toBe(-20);
        expect(yAxis().max).toBe(1000);
    });

    it('drops a quiet series along the floor of the pinned window and lifts a saturated one to its ceiling, clear of each other', () => {
        render(<TrendChart data={quiet} valueRange={PERCENTAGE} />);

        const quietHeights = lineHeights();

        render(<TrendChart data={saturated} valueRange={PERCENTAGE} />);

        const saturatedHeights = lineHeights();

        expect(quietHeights).toEqual([0.04, 0.09, 0.12]);
        expect(saturatedHeights).toEqual([0.84, 0.89, 0.92]);
        expect(Math.min(...saturatedHeights)).toBeGreaterThan(Math.max(...quietHeights));
    });

    it('hands two charts pinned to the one window the same axis, which is what lets their shapes be read against each other', () => {
        render(<TrendChart data={quiet} valueRange={PERCENTAGE} />);

        const quietAxis = { min: yAxis().min, max: yAxis().max };

        render(<TrendChart data={saturated} valueRange={PERCENTAGE} />);

        expect(quietAxis).toEqual(PERCENTAGE);
        expect({ min: yAxis().min, max: yAxis().max }).toEqual(quietAxis);
        expect(lastDataset().data).not.toEqual(quiet.map(({ value }) => value));
    });

    it('leaves nothing on an unpinned axis for chart.js to tell a quiet chart from a saturated one by, which is the reading pinning exists to fix', () => {
        render(<TrendChart data={quiet} />);

        const quietScale = JSON.stringify(yAxis(), (_key, value) => (typeof value === 'function' ? value.name : value));

        render(<TrendChart data={saturated} />);

        expect(JSON.stringify(yAxis(), (_key, value) => (typeof value === 'function' ? value.name : value))).toBe(
            quietScale
        );
        expect(() => lineHeights()).toThrow('lineHeights reads a pinned axis');
    });

    it('bounds the axis at neither end when no caller pinned it, leaving chart.js the scale it had before the prop existed', () => {
        render(<TrendChart data={data} />);

        expect(yAxis()).not.toHaveProperty('min');
        expect(yAxis()).not.toHaveProperty('max');
    });

    it('moves the window when the prop changes, rather than capturing it at mount', () => {
        const { rerender } = render(<TrendChart data={data} valueRange={PERCENTAGE} />);

        rerender(<TrendChart data={data} valueRange={{ min: 0, max: 50 }} />);

        expect(yAxis().max).toBe(50);

        rerender(<TrendChart data={data} />);

        expect(yAxis()).not.toHaveProperty('max');
    });

    it('reads the window and not the object around it, so a caller writing it inline does not rebuild the scale each render', () => {
        const optionsOf = () => captured.calls[captured.calls.length - 1].options;

        const { rerender } = render(<TrendChart data={data} valueRange={{ min: 0, max: 100 }} />);

        const first = optionsOf();

        rerender(<TrendChart data={data} valueRange={{ min: 0, max: 100 }} />);

        expect(optionsOf()).toBe(first);
    });

    it('holds the window while it is still loading, so the plot does not jump when the series arrives', () => {
        render(<TrendChart mode="load" valueRange={PERCENTAGE} />);

        expect(yAxis().min).toBe(0);
        expect(yAxis().max).toBe(100);
    });

    it('reads a threshold the pinned window spans', () => {
        render(<TrendChart data={quiet} threshold={85} valueRange={PERCENTAGE} />);

        expect(tickValues([80, 90], PERCENTAGE)).toEqual([80, 85, 90]);
    });

    it('reads a threshold sitting exactly on the ceiling of the window, where the rule is still drawn', () => {
        render(<TrendChart data={quiet} threshold={100} valueRange={PERCENTAGE} />);

        expect(tickValues([0, 50], PERCENTAGE)).toEqual([0, 50, 100]);
    });

    it('writes no second tick where chart.js already built one on the floor of the window', () => {
        render(<TrendChart data={quiet} threshold={0} valueRange={PERCENTAGE} />);

        expect(tickValues([0, 50], PERCENTAGE)).toEqual([0, 50]);
    });

    it('leaves a threshold outside the pinned window off the axis, as the rule is clipped out of the plot', () => {
        render(<TrendChart data={quiet} threshold={85} valueRange={{ min: 0, max: 50 }} />);

        expect(tickValues([10, 20], { min: 0, max: 50 })).toEqual([10, 20]);
    });
});

describe('TrendChart arrival', () => {
    const animation = () => (captured.calls[captured.calls.length - 1].options as { animation: unknown }).animation;

    it('grows up out of the axis when it draws, which is chart.js resetting to the base and animating off it', () => {
        render(<TrendChart data={[{ label: 'Wed', value: 32 }]} />);

        expect(animation()).toEqual(ARRIVAL);
    });

    it('appears already drawn while standing in for a chart rather than reporting one', () => {
        render(<TrendChart mode="load" />);

        expect(animation()).toBe(false);
    });

    it('does not animate for a reader who asked for less motion', () => {
        vi.stubGlobal(
            'matchMedia',
            vi.fn().mockReturnValue({
                matches: true,
                media: '(prefers-reduced-motion: reduce)',
                addEventListener: () => {},
                removeEventListener: () => {},
            })
        );

        render(<TrendChart data={[{ label: 'Wed', value: 32 }]} />);

        expect(animation()).toBe(false);
    });
});

describe('TrendChart tension', () => {
    it('draws the curve it is asked for, straight segments included', () => {
        render(<TrendChart data={[{ label: 'Wed', value: 32 }]} tension={0} />);

        expect(lastDataset().tension).toBe(0);
    });

    it('curves slightly where nothing asked, which is the default the stand-in also reads', () => {
        render(<TrendChart data={[{ label: 'Wed', value: 32 }]} />);

        expect(lastDataset().tension).toBe(TENSION);
    });
});

describe('TrendChart loading mode', () => {
    const lastOptions = () => captured.calls[captured.calls.length - 1].options;

    it('draws a series of its own, so a caller with nothing yet has nothing to invent', () => {
        render(<TrendChart mode="load" />);

        expect(lastData().labels.length).toBeGreaterThan(1);
        expect(lastDataset().data.every((value) => Number.isFinite(value))).toBe(true);
    });

    it('leaves both axes unwritten, having no readings to put on them', () => {
        render(<TrendChart mode="load" />);

        expect(tickLabel(80)).toBe('');
        expect(xTicks().callback.call({ getLabelForValue: String }, 0, 0, [{ value: 0 }])).toBe('');
    });

    it('writes the axes once it has a series to report', () => {
        render(<TrendChart data={[{ label: 'Wed', value: 32 }]} />);

        expect(tickLabel(80)).toBe('80');
    });

    it('shimmers, since a still chart is a drawn one', () => {
        render(<TrendChart mode="load" />);

        expect(screen.getByTestId('trend-chart-shimmer')).toBeInTheDocument();
    });

    it('stops shimmering once it is reporting', () => {
        render(<TrendChart data={[{ label: 'Wed', value: 32 }]} />);

        expect(screen.queryByTestId('trend-chart-shimmer')).not.toBeInTheDocument();
    });

    it('rules the threshold it is given while loading, so the rule does not appear with the data', () => {
        render(<TrendChart mode="load" threshold={80} />);

        expect(
            (lastOptions() as { plugins: Record<string, unknown> }).plugins[TREND_CHART_THRESHOLD_PLUGIN_ID]
        ).toEqual({ value: 80, color: '#dc3251' });
    });
});

describe('TrendChart accessibility', () => {
    const data = [
        { label: 'Mon', value: 1 },
        { label: 'Tue', value: 2 },
    ];

    it('hides the canvas from assistive tech when no caller names it', () => {
        render(<TrendChart data={data} />);

        const canvas = screen.getByTestId('line');

        expect(canvas).toHaveAttribute('aria-hidden', 'true');
        expect(canvas).not.toHaveAttribute('aria-label');
        expect(canvas).not.toHaveAttribute('role');
    });

    it('names the canvas and promotes it to an image when a caller names it', () => {
        render(<TrendChart data={data} ariaLabel="Devices online over the last week" />);

        const canvas = screen.getByTestId('line');

        expect(canvas).toHaveAttribute('role', 'img');
        expect(canvas).toHaveAttribute('aria-label', 'Devices online over the last week');
        expect(canvas).not.toHaveAttribute('aria-hidden');
    });

    it('names the canvas in loading mode too, so the label does not come and go', () => {
        render(<TrendChart mode="load" ariaLabel="Devices online over the last week" />);

        expect(screen.getByTestId('line')).toHaveAttribute('aria-label', 'Devices online over the last week');
    });

    it('leaves no text equivalent behind, named or not', () => {
        const { container } = render(<TrendChart data={data} ariaLabel="Devices online" />);

        expect(container.textContent).toBe('');
    });
});

describe('TrendChart axis room', () => {
    it('holds the plot in place when the labels measure less than the room kept for them, which is what a loading chart with blank labels measures', () => {
        render(<TrendChart mode="load" />);

        expect(fitYAxis(0)).toBe(AXIS.yWidth);
        expect(fitXAxis(0)).toBe(AXIS.xHeight);
    });

    it('gives wider labels the room they measured rather than clipping them back, so a caller writing “1.2 TB” is not cut off', () => {
        render(<TrendChart data={data} transformYAxisValue={(value) => `${value / 10} TB`} />);

        expect(fitYAxis(72)).toBe(72);
        expect(fitXAxis(40)).toBe(40);
    });
});

describe('TrendChart latest point', () => {
    const radii = (series: { label: string; value: number | null }[], props = {}) => {
        render(<TrendChart data={series} {...props} />);

        const pointRadius = lastDataset().pointRadius!;

        return series.map((_, dataIndex) => pointRadius({ dataIndex }));
    };

    it('marks no reading at all unless it is asked to', () => {
        expect(radii(data)).toEqual([0, 0, 0]);
    });

    it('marks the last reading and leaves the bends in the line unmarked', () => {
        expect(radii(data, { showLatestPoint: true })).toEqual([0, 0, LATEST_POINT_RADIUS]);
    });

    it('marks the last reading there is rather than the last place in the series, which a missed reading leaves empty', () => {
        const trailing = [
            { label: 'Mon', value: 10 },
            { label: 'Tue', value: 40 },
            { label: 'Wed', value: null },
        ];

        expect(radii(trailing, { showLatestPoint: true })).toEqual([0, LATEST_POINT_RADIUS, 0]);
    });

    it('marks nothing on a series that was never read', () => {
        const missed = [
            { label: 'Mon', value: null },
            { label: 'Tue', value: null },
        ];

        expect(radii(missed, { showLatestPoint: true })).toEqual([0, 0]);
    });

    it('marks nothing while the chart is loading, since the skeleton is not a reading', () => {
        render(<TrendChart mode="load" data={data} showLatestPoint />);

        const pointRadius = lastDataset().pointRadius!;

        expect([0, 1, 2, 3, 4, 5, 6].map((dataIndex) => pointRadius({ dataIndex }))).toEqual([0, 0, 0, 0, 0, 0, 0]);
    });

    it('keeps the dot whole where the plot ends, since a pinned value range leaves chart.js none of the room a dot at either end needs', () => {
        render(<TrendChart data={data} valueRange={{ min: 0, max: 100 }} showLatestPoint />);

        expect(lastDataset().clip).toBe(LATEST_POINT_RADIUS);
    });

    it('leaves the plot to clip the line at its edges where no dot is drawn, so a line cannot spill past a pinned value range', () => {
        render(<TrendChart data={data} valueRange={{ min: 0, max: 100 }} />);

        expect(lastDataset().clip).toBeUndefined();
    });

    it("paints the dot with the line's own colours, so it cannot disagree with the line it ends", () => {
        render(<TrendChart data={data} threshold={50} showLatestPoint />);

        const { ctx, stops } = gradientSpy();
        lastDataset().pointBackgroundColor!(scriptableContext({ ctx }));

        expect(stops).toEqual([
            [0, '#dc3251'],
            [0.5, '#dc3251'],
            [0.5, '#6d4aff'],
            [1, '#6d4aff'],
        ]);
    });
});

describe('TrendChart chosen value ticks', () => {
    const PERCENTAGE_TICKS = [0, 50, 100];

    it('leaves the axis to choose its own marks when it is told none', () => {
        render(<TrendChart data={data} />);

        expect(yAxis().afterBuildTicks).toBeUndefined();
    });

    it('writes the readings it is given whatever the axis had arrived at, including nothing at all', () => {
        render(<TrendChart data={data} valueTicks={PERCENTAGE_TICKS} />);

        expect(tickValues([0, 20, 40, 60, 80, 100])).toEqual(PERCENTAGE_TICKS);
        expect(tickValues([])).toEqual(PERCENTAGE_TICKS);
    });

    it('drops a reading the plot does not reach and keeps one sitting exactly on an end', () => {
        render(<TrendChart data={data} valueTicks={[-10, 0, 50, 100, 150]} />);

        expect(tickValues([], { min: 0, max: 100 })).toEqual(PERCENTAGE_TICKS);
        expect(tickValues([], { min: 0, max: 50 })).toEqual([0, 50]);
    });

    it('still adds the threshold to the marks, so the rule keeps its label', () => {
        render(<TrendChart data={data} valueTicks={PERCENTAGE_TICKS} threshold={75} />);

        expect(tickValues([])).toEqual([0, 50, 75, 100]);
    });

    it('marks the threshold as major where it was added beside chosen readings', () => {
        render(<TrendChart data={data} valueTicks={[0, 100]} threshold={75} />);

        expect(buildTicks([])).toEqual([{ value: 0 }, { value: 75, major: true }, { value: 100 }]);
    });

    it('writes the threshold once where it is one of the readings asked for', () => {
        render(<TrendChart data={data} valueTicks={PERCENTAGE_TICKS} threshold={50} />);

        expect(tickValues([])).toEqual(PERCENTAGE_TICKS);
    });

    it('leaves the threshold off when it is not being labelled', () => {
        render(<TrendChart data={data} valueTicks={[0, 100]} threshold={75} showThresholdLabel={false} />);

        expect(tickValues([])).toEqual([0, 100]);
    });
});

describe('TrendChart whole values', () => {
    it('lets the axis step however it likes by default', () => {
        render(<TrendChart data={data} />);

        expect(yAxis().ticks.precision).toBeUndefined();
    });

    it('holds the axis to whole numbers for a series that counts things', () => {
        render(<TrendChart data={data} wholeValues />);

        expect(yAxis().ticks.precision).toBe(0);
    });
});

describe('TrendChart value guides', () => {
    it('asks for no guides without both the marks to draw and the word to draw them', () => {
        render(<TrendChart data={data} threshold={50} valueTicks={[0, 50, 100]} />);
        expect(thresholdOptions()?.guides).toBeUndefined();

        render(<TrendChart data={data} threshold={50} showValueGuides />);
        expect(thresholdOptions()?.guides).toBeUndefined();
    });

    it('carries the readings the axis names across the plot when asked', () => {
        render(<TrendChart data={data} threshold={50} valueTicks={[0, 50, 100]} showValueGuides />);

        expect(thresholdOptions()?.guides).toEqual({ values: [0, 50, 100], color: '#eae7e4' });
    });

    it('draws the guides on a plot with no threshold to sit under', () => {
        render(<TrendChart data={data} valueTicks={[0, 100]} showValueGuides />);

        expect(thresholdOptions()).toMatchObject({ value: undefined, guides: { values: [0, 100] } });
    });
});

describe('TrendChart missed readings', () => {
    it('carries the line across a reading that was never taken, rather than breaking at it', () => {
        render(<TrendChart data={data} />);

        expect(lastDataset().spanGaps).toBe(true);
    });

    it('breaks the line at a missed reading when it is told not to carry across', () => {
        render(<TrendChart data={data} bridgeMissedReadings={false} />);

        expect(lastDataset().spanGaps).toBe(false);
    });

    it('carries the line across no more missed readings in a row than it is told to, counting the readings either side of the gap', () => {
        render(<TrendChart data={data} bridgeMissedReadings={2} />);

        expect(lastDataset().spanGaps).toBe(3);
    });

    it('hands the gap over as it was given, rather than standing a zero in for it', () => {
        const withGap = [
            { label: 'Mon', value: 10 },
            { label: 'Tue', value: null },
            { label: 'Wed', value: 72 },
        ];

        render(<TrendChart data={withGap} />);

        expect(lastDataset().data).toEqual([10, null, 72]);
    });

    it('draws a series of nothing but missed readings without failing', () => {
        const missed = [
            { label: 'Mon', value: null },
            { label: 'Tue', value: null },
        ];

        expect(() => render(<TrendChart data={missed} />)).not.toThrow();
        expect(lastDataset().data).toEqual([null, null]);
    });
});

describe('TrendChart text', () => {
    it('writes its axes and tooltip in the chart font', () => {
        render(<TrendChart data={data} />);
        const { scales, plugins } = captured.calls[captured.calls.length - 1].options as {
            scales: { x: { ticks: { font: unknown } }; y: { ticks: { font: unknown } } };
            plugins: { tooltip: { titleFont: unknown; bodyFont: unknown } };
        };

        expect(scales.x.ticks.font).toEqual({ size: 12 });
        expect(scales.y.ticks.font).toEqual({ size: 12 });
        expect(plugins.tooltip).toMatchObject({ titleFont: { size: 12 }, bodyFont: { size: 12 } });
    });
});
