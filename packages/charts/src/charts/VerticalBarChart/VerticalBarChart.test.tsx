import { act, render, screen } from '@testing-library/react';
import type { CartesianScaleOptions, Chart, Scale, TooltipItem, TooltipModel, TooltipOptions } from 'chart.js';
import { color as parseColor } from 'chart.js/helpers';
import { vi } from 'vitest';

import type { TrendChartPlaceholderTicksOptions } from '../../plugins/trendChartPlaceholderTicks/trendChartPlaceholderTicks';
import { TREND_CHART_PLACEHOLDER_TICKS_PLUGIN_ID } from '../../plugins/trendChartPlaceholderTicks/trendChartPlaceholderTicks';
import type { MixedChartData, MixedChartOptions } from '../../primitives/MixedChart';
import { VerticalBarChart } from './VerticalBarChart';
import type { ColumnSeries } from './VerticalBarChart.types';
import {
    ALPHA,
    ARRIVAL,
    COLUMN,
    COLUMNS_SCALE_ID,
    HATCH,
    LINE,
    SKELETON_LABELS,
    VALUE_AXIS_WIDTH,
    VALUE_TICKS,
} from './constants';

const captured = vi.hoisted(() => ({
    calls: [] as { type: string; data: MixedChartData; options: MixedChartOptions }[],
}));

vi.mock('react-chartjs-2', () => ({
    Chart: ({
        type,
        data,
        options,
        ...canvasProps
    }: {
        type: string;
        data: MixedChartData;
        options: MixedChartOptions;
    }) => {
        captured.calls.push({ type, data, options });

        return <canvas data-testid="chart" {...canvasProps} />;
    },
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

const tooltipReading = (label: string | undefined, y: number | null, datasetIndex = 0) =>
    tooltip().callbacks.label.call(
        {} as TooltipModel<'bar'>,
        {
            dataset: { label },
            datasetIndex,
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

        expect(lastData().datasets.map((dataset) => 'borderRadius' in dataset && dataset.borderRadius)).toEqual([
            0,
            COLUMN.radius,
        ]);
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

        expect(screen.getByTestId('chart')).toHaveAttribute('aria-hidden', 'true');

        rerender(<VerticalBarChart labels={labels} series={series} ariaLabel="Mail volume" />);

        expect(screen.getByRole('img', { name: 'Mail volume' })).toBeInTheDocument();
    });
});

const lineValues = [3, null, 5];

const datasetAt = (index: number) => lastData().datasets[index] as unknown as Record<string, unknown>;

const shade = (value: string, alpha: number) => parseColor(value)?.alpha(alpha)?.rgbString();

describe('VerticalBarChart line', () => {
    it('draws the line over the columns, against the value axis, broken where it has no reading', () => {
        render(<VerticalBarChart labels={labels} series={series} line={{ name: 'Average', values: lineValues }} />);

        expect(lastCall().type).toBe('bar');
        expect(datasetAt(2)).toMatchObject({
            type: 'line',
            label: 'Average',
            data: lineValues,
            yAxisID: 'y',
            borderColor: COLOR.primary,
            borderWidth: LINE.borderWidth,
            fill: false,
            spanGaps: false,
            cubicInterpolationMode: 'default',
        });
        expect(datasetAt(2).order).toBeLessThan(datasetAt(0).order as number);
    });

    it('shades the area beneath the line and curves it when asked', () => {
        render(
            <VerticalBarChart labels={labels} line={{ values: lineValues, fill: 'danger', area: true, smooth: true }} />
        );

        expect(datasetAt(0)).toMatchObject({
            borderColor: COLOR.danger,
            backgroundColor: shade(COLOR.danger, ALPHA.area),
            fill: 'origin',
            cubicInterpolationMode: 'monotone',
        });
    });

    it('marks only the line’s latest reading when asked', () => {
        const pointRadii = () =>
            [0, 1, 2].map((dataIndex) =>
                (datasetAt(2).pointRadius as (context: { dataIndex: number }) => number)({ dataIndex })
            );
        const { rerender } = render(<VerticalBarChart labels={labels} series={series} line={{ values: lineValues }} />);

        expect(pointRadii()).toEqual([0, 0, 0]);

        rerender(
            <VerticalBarChart labels={labels} series={series} line={{ values: lineValues, showLatestPoint: true }} />
        );

        expect(pointRadii()).toEqual([0, 0, LINE.latestPointRadius]);
    });

    it('tells the tooltip which kind of series a reading belongs to', () => {
        render(
            <VerticalBarChart
                labels={labels}
                series={series}
                line={{ name: 'Average', values: lineValues }}
                transformTooltipValue={(value, kind) => (kind === 'line' ? value.toFixed(1) : String(value))}
            />
        );

        expect(tooltipReading('Sent', 4800, 1)).toBe('Sent: 4800');
        expect(tooltipReading('Average', 5, 2)).toBe('Average: 5.0');
        expect(tooltipReading(undefined, 5, 2)).toBe('5.0');
    });

    it('leaves the line out while loading', () => {
        render(<VerticalBarChart mode="load" labels={labels} series={series} line={{ values: lineValues }} />);

        expect(lastData().datasets.every(({ type }) => type === 'bar')).toBe(true);
    });
});

interface HatchTile {
    width: number;
    fillStyle: string;
    strokeStyle: string;
    globalCompositeOperation: string;
}

const stubHatchTiles = ({ drawsPatterns = true } = {}) => {
    const tiles: HatchTile[] = [];
    const patternTransforms: unknown[] = [];
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
        const tile: Record<string, unknown> = {
            scale: vi.fn(),
            fillRect: vi.fn(),
            beginPath: vi.fn(),
            moveTo: vi.fn(),
            lineTo: vi.fn(),
            stroke: vi.fn(() =>
                tiles.push({
                    width: this.width,
                    fillStyle: tile.fillStyle as string,
                    strokeStyle: tile.strokeStyle as string,
                    globalCompositeOperation: tile.globalCompositeOperation as string,
                })
            ),
            createPattern: vi.fn(() =>
                drawsPatterns
                    ? {
                          hatchedTile: tiles.length,
                          setTransform: (transform: unknown) => patternTransforms.push(transform),
                      }
                    : null
            ),
        };
        return tile;
    } as unknown as typeof HTMLCanvasElement.prototype.getContext);
    return { tiles, patternTransforms };
};

const hatchedTiles = (colors: unknown[]) => colors.map((color) => (color as { hatchedTile: number }).hatchedTile);

describe('VerticalBarChart shades', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('draws a light series in a lighter shade of its fill', () => {
        render(<VerticalBarChart labels={labels} series={[{ ...series[0], light: true }, series[1]]} />);

        expect(datasetColors(0)).toEqual(Array(3).fill(shade(COLOR.info, ALPHA.light)));
        expect(datasetColors(1)).toEqual(Array(3).fill(COLOR.primary));
    });

    it('stripes a hatched series by cutting see-through stripes out of its fill', () => {
        const { tiles } = stubHatchTiles();

        render(<VerticalBarChart labels={labels} series={[{ ...series[0], hatched: true }, series[1]]} />);

        expect(hatchedTiles(datasetColors(0))).toEqual([1, 2, 3]);
        expect(tiles).toEqual(
            Array(3).fill({
                width: HATCH.size,
                fillStyle: COLOR.info,
                strokeStyle: 'rgba(0, 0, 0, 0.55)',
                globalCompositeOperation: 'destination-out',
            })
        );
        expect(datasetColors(1)).toEqual(Array(3).fill(COLOR.primary));
    });

    it('draws the stripes at the screen pixel ratio, so they stay sharp', () => {
        vi.stubGlobal('devicePixelRatio', 2);
        const { tiles, patternTransforms } = stubHatchTiles();

        render(<VerticalBarChart labels={labels} series={[{ ...series[0], hatched: true }]} />);

        expect(tiles.map(({ width }) => width)).toEqual(Array(3).fill(HATCH.size * 2));
        expect(patternTransforms).toEqual(Array(3).fill({ a: 0.5, d: 0.5 }));
    });

    it('stripes a hatched series at rest and while hovered, when the columns rest in a tint', () => {
        const { tiles } = stubHatchTiles();

        render(<VerticalBarChart labels={labels} series={[{ ...series[0], hatched: true }]} highlightOnHover />);

        expect(hatchedTiles(datasetAt(0).hoverBackgroundColor as unknown[])).toEqual([1, 2, 3]);
        expect(hatchedTiles(datasetColors(0))).toEqual([4, 5, 6]);
        expect(tiles.slice(3).map(({ fillStyle }) => fillStyle)).toEqual(Array(3).fill(shade(COLOR.info, ALPHA.rest)));
    });

    it('stripes a highlighted column of a hatched series over the highlight colour', () => {
        const { tiles } = stubHatchTiles();

        render(
            <VerticalBarChart labels={labels} series={[{ ...series[0], hatched: true }]} highlightedIndexes={[1]} />
        );

        expect(tiles.map(({ fillStyle }) => fillStyle)).toEqual([COLOR.info, COLOR.warning, COLOR.info]);
    });

    it('keeps a hatched series in its plain fill where the browser cannot draw a pattern', () => {
        vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);

        render(<VerticalBarChart labels={labels} series={[{ ...series[0], hatched: true }]} />);

        expect(datasetColors(0)).toEqual(Array(3).fill(COLOR.info));
    });

    it('keeps a hatched series in its plain fill where the browser cannot make a pattern of the tile', () => {
        stubHatchTiles({ drawsPatterns: false });

        render(<VerticalBarChart labels={labels} series={[{ ...series[0], hatched: true }]} />);

        expect(datasetColors(0)).toEqual(Array(3).fill(COLOR.info));
    });

    it('rests the columns in a tint and paints them whole while hovered, when asked', () => {
        render(<VerticalBarChart labels={labels} series={[series[0]]} highlightOnHover />);

        expect(datasetColors(0)).toEqual(Array(3).fill(shade(COLOR.info, ALPHA.rest)));
        expect(datasetAt(0).hoverBackgroundColor).toEqual(Array(3).fill(COLOR.info));
    });

    it('keeps the columns thin unless they are asked to fill their slots', () => {
        const { rerender } = render(<VerticalBarChart labels={labels} series={series} />);

        expect(datasetAt(0)).toMatchObject({
            maxBarThickness: COLUMN.maxThickness,
            barPercentage: COLUMN.barPercentage,
        });

        rerender(<VerticalBarChart labels={labels} series={series} wideColumns />);

        expect(datasetAt(0).maxBarThickness).toBeUndefined();
        expect(datasetAt(0).barPercentage).toBe(1);
    });
});

describe('VerticalBarChart value axis', () => {
    it('pins the value axis to the range and ticks it is given', () => {
        render(
            <VerticalBarChart
                labels={labels}
                series={series}
                valueRange={{ min: 0, max: 10 }}
                valueTicks={[0, 5, 10, 15]}
                wholeValues
            />
        );

        expect(valueAxis()).toMatchObject({ min: 0, max: 10, ticks: { precision: 0 } });

        const axis = { min: 0, max: 10, ticks: [] } as unknown as Scale;
        valueAxis().afterBuildTicks?.(axis);

        expect(axis.ticks).toEqual([{ value: 0 }, { value: 5 }, { value: 10 }]);
    });

    it('writes every pinned tick, however many, and thins out only the ticks it picks itself', () => {
        const { rerender } = render(<VerticalBarChart labels={labels} series={series} />);

        expect(valueAxis().ticks).toMatchObject({ maxTicksLimit: VALUE_TICKS + 1 });

        rerender(<VerticalBarChart labels={labels} series={series} valueTicks={[0, 5, 10, 15, 20, 25]} />);

        expect(valueAxis().ticks).toMatchObject({ autoSkip: false });
        expect(valueAxis().ticks).not.toHaveProperty('maxTicksLimit');
    });

    it('writes the value axis as a caller transforms it', () => {
        render(<VerticalBarChart labels={labels} series={series} transformYAxisValue={(value) => `$${value}`} />);

        expect(valueAxis().ticks.callback.call({} as Scale, 20, 0, [])).toBe('$20');
    });

    it('draws the columns on a hidden scale of their own when given one, leaving the value axis to the line', () => {
        render(
            <VerticalBarChart
                labels={labels}
                series={[series[0]]}
                line={{ values: lineValues }}
                columnsScale={{ max: 50000 }}
            />
        );

        expect(datasetAt(0).yAxisID).toBe(COLUMNS_SCALE_ID);
        expect(valueAxis().stacked).toBe(false);
        expect(lastOptions().scales?.[COLUMNS_SCALE_ID]).toMatchObject({ display: false, min: 0, max: 50000 });
    });
});

describe('VerticalBarChart HTML tooltip', () => {
    const hover = (index: number, opacity = 1) =>
        act(() => {
            tooltip().external.call({} as TooltipModel<'bar'>, {
                chart: { width: 300 } as Chart,
                tooltip: {
                    opacity,
                    caretX: index * 100,
                    caretY: 40,
                    dataPoints: [{ dataIndex: index, label: labels[index] }],
                } as unknown as TooltipModel<'bar'>,
            });
        });

    it('hands the tooltip to the caller and places it at the hovered column', () => {
        render(
            <VerticalBarChart
                labels={labels}
                series={series}
                renderTooltip={({ index, label }) => `${label}: ${series[1].values[index]}`}
            />
        );

        expect(tooltip().enabled).toBe(false);
        expect(screen.queryByTestId('chart-html-tooltip')).not.toBeInTheDocument();

        hover(1);

        expect(screen.getByTestId('chart-html-tooltip')).toHaveTextContent('Dec 1: 4800');
        expect(screen.getByTestId('chart-html-tooltip')).toHaveStyle({ left: '100px', top: '40px' });

        hover(1, 0);

        expect(screen.queryByTestId('chart-html-tooltip')).not.toBeInTheDocument();
    });

    it('opens the tooltip leftwards past the middle of the chart', () => {
        render(<VerticalBarChart labels={labels} series={series} renderTooltip={({ label }) => label} />);

        hover(2);

        expect(screen.getByTestId('chart-html-tooltip')).toHaveClass('chart-html-tooltip--flip');
    });

    it('shows nothing for a label the caller has nothing to say about', () => {
        render(
            <VerticalBarChart
                labels={labels}
                series={series}
                renderTooltip={({ index }) => (index === 0 ? null : 'Something')}
            />
        );

        hover(0);

        expect(screen.queryByTestId('chart-html-tooltip')).not.toBeInTheDocument();
    });
});

describe('VerticalBarChart text', () => {
    it('lets chart.js drop colliding column labels, unless a caller writes them', () => {
        const { rerender } = render(<VerticalBarChart labels={labels} series={series} />);

        expect(columnAxis().ticks).toMatchObject({ autoSkip: true });

        rerender(<VerticalBarChart labels={labels} series={series} transformXAxisValue={(label) => label} />);

        expect(columnAxis().ticks).toMatchObject({ autoSkip: false });
    });

    it('writes its axes and tooltip in the chart font', () => {
        render(<VerticalBarChart labels={labels} series={series} />);

        expect(columnAxis().ticks.font).toEqual({ size: 12 });
        expect(valueAxis().ticks.font).toEqual({ size: 12 });
        expect(tooltip()).toMatchObject({ titleFont: { size: 12 }, bodyFont: { size: 12 } });
    });
});
