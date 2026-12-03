import type { FillColor } from './theme';
import { CSS_VARIABLES } from './theme';

export type { FillColor };

/** The order series take their fills in when nothing says what each one means: a palette for telling them apart. */
export const SERIES_PALETTE: readonly FillColor[] = ['primary', 'success', 'info', 'warning', 'danger'];

/**
 * The fill the series at `index` takes, cycling through `palette`.
 * @example seriesFill(1) // 'success'
 * @example seriesFill(3, ['info', 'primary', 'success']) // 'info'
 */
export const seriesFill = (index: number, palette: readonly FillColor[] = SERIES_PALETTE): FillColor =>
    palette[index % palette.length];

/**
 * The CSS colour a fill resolves to, for an HTML legend or swatch that has to match the chart.
 * @example fillColorVariable('info') // 'var(--signal-info)'
 */
export const fillColorVariable = (fill: FillColor) => `var(${CSS_VARIABLES[fill]})`;
