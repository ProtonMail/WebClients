import type { FillColor } from '../../theme';
import type { RenderTooltip, TooltipHover } from '../../tooltip/HtmlTooltip';

export type { FillColor, RenderTooltip, TooltipHover };

export interface ColumnSeries {
    /** What the series counts, named in the tooltip. */
    name: string;
    /** One reading per label, in the same order. A missed reading is `null` and leaves its slot empty. */
    values: (number | null)[];
    fill: FillColor;
    /** Whether the series is drawn in a lighter shade of its fill, to pair it with one drawn in the full colour. */
    light?: boolean;
    /** Whether the series is striped, to tell it apart from one drawn in the same fill. */
    hatched?: boolean;
}

export interface LineSeries {
    /** What the line is, named in the tooltip. */
    name?: string;
    /** One reading per label, in the same order. `null` breaks the line. */
    values: (number | null)[];
    /** Defaults to primary. */
    fill?: FillColor;
    /** Whether the area beneath the line is shaded in a faint tint of its colour. */
    area?: boolean;
    /** Whether the line curves between readings rather than running straight, never overshooting them. */
    smooth?: boolean;
    /** Whether a dot marks the latest reading, saying where the readings stop. */
    showLatestPoint?: boolean;
}

/** Which kind of series a reading belongs to. */
export type VerticalBarChartSeries = 'columns' | 'line';

export interface VerticalBarChartProps {
    /** What the chart is doing. Defaults to view. */
    mode?: 'load' | 'view';
    /** One per column, left to right. */
    labels?: string[];
    /** Stacked from the bottom up in the order given; a single series draws plain columns. */
    series?: ColumnSeries[];
    /** A line drawn over the columns, against the value axis. */
    line?: LineSeries;
    /**
     * Draws the columns against a scale of their own, from zero to `max`, that the chart does not write:
     * the value axis is then the line's. A `max` above the tallest column keeps them low, behind the line.
     * @example columnsScale={{ max: peakVolume * 5 }}
     */
    columnsScale?: { max: number };
    /**
     * The readings the floor and ceiling of the value axis stand for. `max` must be above `min`.
     * @example valueRange={{ min: 0, max: 100 }}
     */
    valueRange?: { min: number; max: number };
    /**
     * The readings the value axis writes, in place of chart.js's own. Outside `valueRange` are dropped.
     * @example valueTicks={[0, 50, 100]}
     */
    valueTicks?: number[];
    /** Whether the readings are whole numbers, so the value axis must not step in fractions of one. */
    wholeValues?: boolean;
    /**
     * Columns drawn whole in `highlightFill`, every series alike: an outlier the card calls out.
     * @example highlightedIndexes={[28]}
     */
    highlightedIndexes?: number[];
    /** Defaults to warning. */
    highlightFill?: FillColor;
    /** Whether the columns rest in a tint of their colour and take the full colour while hovered. */
    highlightOnHover?: boolean;
    /** Whether the columns fill their slots, rather than staying thin bars with room between them. */
    wideColumns?: boolean;
    /**
     * Handy callback if you want to transform how the X Axis value is rendered. Return `''` to leave a column
     * unlabelled: every label is then offered to the callback. Without it, chart.js drops the labels that would collide.
     * @example transformXAxisValue: (label, index) => (index % 7 === 0 ? label : '')
     */
    transformXAxisValue?: (label: string, index: number) => string;
    /**
     * Writes a reading on the value axis.
     * @example transformYAxisValue: (value) => `$${value}`
     */
    transformYAxisValue?: (value: number) => string;
    /**
     * Handy callback if you want to transform how a reading is written in the tooltip, told which kind of series it is.
     * @example transformTooltipValue: (value) => `${value} emails`
     */
    transformTooltipValue?: (value: number, series: VerticalBarChartSeries) => string;
    /** Renders the tooltip as HTML instead of chart.js's canvas one: the chart places it, the caller writes it. */
    renderTooltip?: RenderTooltip;
    /**
     * What the chart is, for assistive tech. A canvas carries no text, so it is hidden from a screen reader
     * unless a caller names it here; a page that needs a text equivalent tabulates the series itself.
     */
    ariaLabel?: string;
    className?: string;
}
