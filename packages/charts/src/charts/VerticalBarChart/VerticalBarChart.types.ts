import type { FillColor } from '../../theme';

export type { FillColor };

export interface ColumnSeries {
    /** What the series counts, named in the tooltip. */
    name: string;
    /** One reading per label, in the same order. */
    values: number[];
    fill: FillColor;
}

export interface VerticalBarChartProps {
    /** What the chart is doing. Defaults to view. */
    mode?: 'load' | 'view';
    /** One per column, left to right. */
    labels?: string[];
    /** Stacked from the bottom up in the order given; a single series draws plain columns. */
    series?: ColumnSeries[];
    /**
     * Columns drawn whole in `highlightFill`, every series alike: an outlier the card calls out.
     * @example highlightedIndexes={[28]}
     */
    highlightedIndexes?: number[];
    /** Defaults to warning. */
    highlightFill?: FillColor;
    /**
     * Handy callback if you want to transform how the X Axis value is rendered.
     * @example transformXAxisValue: (label, index) => (index % 7 === 0 ? label : '')
     */
    transformXAxisValue?: (label: string, index: number) => string;
    /**
     * Handy callback if you want to transform how a reading is written in the tooltip.
     * @example transformTooltipValue: (value) => `${value} emails`
     */
    transformTooltipValue?: (value: number) => string;
    /**
     * What the chart is, for assistive tech. A canvas carries no text, so it is hidden from a screen reader
     * unless a caller names it here; a page that needs a text equivalent tabulates the series itself.
     */
    ariaLabel?: string;
    className?: string;
}
