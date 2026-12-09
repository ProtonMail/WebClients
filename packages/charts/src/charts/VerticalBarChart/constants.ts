import type { ColumnSeries } from './VerticalBarChart.types';

export const ARRIVAL = {
    duration: 1000,
    easing: 'easeOutQuart',
} as const;

export const COLUMN = {
    maxThickness: 10,
    radius: 2,
    categoryPercentage: 0.8,
    barPercentage: 0.7,
} as const;

export const LINE = {
    borderWidth: 2,
    latestPointRadius: 4,
    hoverPointRadius: 5,
} as const;

/** How opaque a colour is painted where the chart dims it. */
export const ALPHA = {
    /** A column at rest, when it takes its full colour only while hovered. */
    rest: 0.3,
    /** A series drawn in the lighter shade of its fill. */
    light: 0.45,
    /** The area beneath the line. */
    area: 0.16,
} as const;

/** The tile a hatched series repeats: one rising stripe, corner to corner, cut part-way out of the fill. */
export const HATCH = {
    size: 8,
    stripeWidth: 1.6,
    /** How much of the fill a stripe cuts away, letting what is behind the chart show through. */
    stripeAlpha: 0.55,
} as const;

export const COLUMNS_SCALE_ID = 'columns';

export const NO_LATEST_POINT = -1;

/** Room for the value axis, left of the plot, so the plot stays put between load and view. */
export const VALUE_AXIS_WIDTH = 46;

export const VALUE_TICKS = 4;

export const SKELETON_LABELS = Array.from({ length: 12 }, () => '');

export const SKELETON_SERIES: ColumnSeries[] = [
    { name: '', values: [42, 68, 35, 80, 55, 61, 30, 74, 48, 66, 38, 58], fill: 'primary' },
];

export const NO_LABEL = '';
