import { Chart } from 'react-chartjs-2';
import type { ChartProps } from 'react-chartjs-2';

import type { ChartData, ChartDataset, ChartOptions } from 'chart.js';

import { registerCharts } from '../register';

registerCharts();

type Readings = (number | null)[];

export interface MixedChartData {
    labels: string[];
    datasets: (ChartDataset<'bar', Readings> | ChartDataset<'line', Readings>)[];
}

export type MixedChartOptions = ChartOptions<'bar'>;

type MixedChartProps = Omit<ChartProps<'bar', Readings, string>, 'type' | 'data'> & { data: MixedChartData };

/**
 * `react-chartjs-2`'s chart as a bar chart that also takes line datasets, drawn over the bars.
 */
export const MixedChart = ({ data, ...props }: MixedChartProps) => (
    // chart.js types a chart's datasets by the chart's own type, so a line dataset in a bar chart needs the cast.
    <Chart type="bar" data={data as unknown as ChartData<'bar', Readings, string>} {...props} />
);
