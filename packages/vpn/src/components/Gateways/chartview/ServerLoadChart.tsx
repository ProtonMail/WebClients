import { c } from 'ttag';

import { TrendChart } from '@proton/charts/TrendChart';
import { formatIntlPercent } from '@proton/shared/lib/i18n/formatIntlPercent';

import type { ServerLoad } from './serverLoad';

export const formatLoad = (value: number | null) => (value === null ? '–' : formatIntlPercent(value));

const LOAD_CHART_PROPS = {
    valueRange: { min: 0, max: 100 },
    showLatestPoint: true,
    transformTooltipValue: formatLoad,
};

const GUIDED_CHART_PROPS = {
    ...LOAD_CHART_PROPS,
    valueTicks: [0, 50, 100],
    showValueGuides: true,
    transformYAxisValue: formatLoad,
};

interface Props {
    serverLoad: ServerLoad;
    ip: string;
    withValueGuides?: boolean;
}

export const ServerLoadChart = ({ serverLoad, ip, withValueGuides = false }: Props) => {
    const chartProps = withValueGuides ? GUIDED_CHART_PROPS : { ...LOAD_CHART_PROPS, borderWidth: 1.5 };
    /** translator: names a chart of one server's load over time, e.g. "Load of 185.159.157.1" */
    const ariaLabel = c('Label').t`Load of ${ip}`;

    switch (serverLoad.status) {
        case 'loading':
            return <TrendChart {...chartProps} mode="load" ariaLabel={ariaLabel} />;
        case 'collecting':
            return (
                <div className="h-full flex items-center justify-center text-center color-weak">
                    {c('Info').t`Load history is still being collected.`}
                </div>
            );
        case 'ready':
            return (
                <TrendChart
                    {...chartProps}
                    data={serverLoad.readings}
                    transformXAxisValue={(_, index) => serverLoad.readings[index]?.axisLabel ?? ''}
                    threshold={serverLoad.capacityThreshold}
                    fill={{ below: 'primary', above: 'danger' }}
                    showThresholdLabel={false}
                    ariaLabel={ariaLabel}
                />
            );
    }
};
