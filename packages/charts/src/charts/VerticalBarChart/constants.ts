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

/** Room for the value axis, left of the plot, so the plot stays put between load and view. */
export const VALUE_AXIS_WIDTH = 46;

export const VALUE_TICKS = 4;

export const SKELETON_LABELS = Array.from({ length: 12 }, () => '');

export const SKELETON_SERIES: ColumnSeries[] = [
    { name: '', values: [42, 68, 35, 80, 55, 61, 30, 74, 48, 66, 38, 58], fill: 'primary' },
];

export const NO_LABEL = '';
