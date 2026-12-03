import { useMemo } from 'react';

import { c } from 'ttag';

import { VerticalBarChart } from '@proton/charts/VerticalBarChart';

import type { SeatDay } from '../../types';
import { computeChartData } from './chartData';

import './LicensesUsageChart.scss';

const LABEL_EVERY = 5;

const labelEveryFifthDay = (label: string, index: number) => (index % LABEL_EVERY === 0 ? label : '');

const LicensesUsageChart = ({ data }: { data: SeatDay[] }) => {
    const { labels, series, line, valueRange, valueTicks } = useMemo(() => {
        const { seats, average, ...chart } = computeChartData(data);
        return {
            ...chart,
            series: [{ name: c('Label').t`Allocated licenses`, values: seats, fill: 'info' as const }],
            line: { name: c('Label').t`Billed average`, values: average, showLatestPoint: true },
        };
    }, [data]);

    return (
        <div className="flex flex-column gap-10">
            <div className="flex items-center justify-space-between">
                <p className="m-0 text-semibold">{c('Label').t`Licenses usage`}</p>
                <div className="flex gap-4 items-center">
                    <div className="flex gap-2 items-center">
                        <div className="msp-chart-legend-bar" />
                        <span className="text-sm">{c('Label').t`Allocated licenses`}</span>
                    </div>
                    <div className="flex gap-2 items-center">
                        <div className="msp-chart-legend-line" />
                        <span className="text-sm">{c('Label').t`Billed average`}</span>
                    </div>
                </div>
            </div>

            <div className="msp-chart">
                <VerticalBarChart
                    labels={labels}
                    series={series}
                    line={line}
                    highlightOnHover
                    wideColumns
                    valueRange={valueRange}
                    valueTicks={valueTicks}
                    wholeValues
                    transformXAxisValue={labelEveryFifthDay}
                    transformTooltipValue={(value, series) => (series === 'line' ? value.toFixed(1) : String(value))}
                />
            </div>
        </div>
    );
};

export default LicensesUsageChart;
