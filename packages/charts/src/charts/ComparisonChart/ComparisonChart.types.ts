import type { FillColor } from '../../theme';
import type { RenderTooltip, TooltipHover } from '../../tooltip/HtmlTooltip';

export type { FillColor, RenderTooltip, TooltipHover };

export interface ComparisonSeries {
    /** What the line is, named in the tooltip. */
    name: string;
    /** One reading per label, in the same order. `null` breaks the line. */
    values: (number | null)[];
    /** Defaults to the series palette's colour for the line's position, so lines next to each other differ. */
    fill?: FillColor;
}

export interface ComparisonChartProps {
    /** One per reading, left to right. */
    labels: string[];
    /** One line each, drawn against a shared value axis. */
    series: ComparisonSeries[];
    /**
     * A reading ruled across the chart that the lines are read against.
     * @example baseline={0}
     */
    baseline?: number;
    /** Whether the lines curve between readings rather than running straight, never overshooting them. */
    smooth?: boolean;
    /**
     * Handy callback if you want to transform how the X Axis value is rendered. Return `''` to leave a reading
     * unlabelled: every label is then offered to the callback, rather than chart.js dropping the ones that would collide.
     * @example transformXAxisValue: (label, index) => (index % 7 === 0 ? label : '')
     */
    transformXAxisValue?: (label: string, index: number) => string;
    /**
     * Writes a reading on the value axis.
     * @example transformYAxisValue: (value) => `${value > 0 ? '+' : ''}${value.toFixed(1)}%`
     */
    transformYAxisValue?: (value: number) => string;
    /** Writes a reading in chart.js's own tooltip. */
    transformTooltipValue?: (value: number) => string;
    /** Renders the tooltip as HTML instead of chart.js's canvas one: the chart places it, the caller writes it. */
    renderTooltip?: RenderTooltip;
    /**
     * What the chart is, for assistive tech. A canvas carries no text, so it is hidden from a screen reader
     * unless a caller names it here; a page that needs a text equivalent tabulates the series itself.
     */
    ariaLabel?: string;
    className?: string;
}
