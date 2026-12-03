import { useMemo } from 'react';

import { c } from 'ttag';

import { ColumnChart } from '@proton/charts/ColumnChart';

import type { SeatDay } from '../../types';
import { computeChartData } from './chartData';

import './LicensesUsageChart.scss';

const LABEL_EVERY = 5;

const labelEveryFifthDay = (label: string, index: number) => (index % LABEL_EVERY === 0 ? label : '');

const LicensesUsageChart = ({ data }: { data: SeatDay[] }) => {
    const { points, valueRange, valueTicks } = useMemo(() => computeChartData(data), [data]);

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
                <ColumnChart
                    data={points}
                    fill="info"
                    lineFill="primary"
                    columnsName={c('Label').t`Allocated licenses`}
                    lineName={c('Label').t`Billed average`}
                    showLatestPoint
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
