import { useId, useMemo } from 'react';

import { c } from 'ttag';

import { TrendChart } from '@proton/charts/TrendChart';
import { CountryFlagAndName } from '@proton/components/components/country/CountryFlagAndName';
import Meter from '@proton/components/components/progress/Meter';
import { getLocalizedCountryByAbbr } from '@proton/payments/core/countries';
import { formatIntlPercent } from '@proton/shared/lib/i18n/formatIntlPercent';

import type { GatewayLogical, GatewayServer } from '../../../types/Gateway';
import { useGatewaysChartViewContext } from './GatewaysChartViewContext';
import { type ReadyServerLoad, type ServerLoad, getServerLoad } from './serverLoad';
import type { GatewayTimelinesState } from './useGatewayTimelines';

const METER_WIDTH = { '--w-custom': '5rem' };

/** The chart already blanks repeated labels; the first one, for a part-day, would crowd the next. */
const hideFirstLabel = (label: string, index: number) => (index === 0 ? '' : label);

const LOAD_CHART_PROPS = {
    valueRange: { min: 0, max: 100 },
    borderWidth: 1.5,
    showLatestPoint: true,
    transformXAxisValue: hideFirstLabel,
    transformTooltipValue: formatIntlPercent,
};

const UnknownCurrentLoad = () => (
    <div className="flex flex-nowrap items-center gap-3">
        <span className="color-hint text-sm">{c('Label').t`Current load`}</span>
        <Meter thin aria-hidden="true" className="w-custom" style={METER_WIDTH} />
        <span className="text-semibold">–</span>
    </div>
);

const CurrentLoad = ({ value }: { value: number | null }) => {
    const labelId = useId();

    if (value === null) {
        return <UnknownCurrentLoad />;
    }

    return (
        <div className="flex flex-nowrap items-center gap-3">
            <span id={labelId} className="color-hint text-sm">{c('Label').t`Current load`}</span>
            <Meter thin value={value} aria-labelledby={labelId} className="w-custom" style={METER_WIDTH} />
            <span className="text-semibold">{formatIntlPercent(value)}</span>
        </div>
    );
};

const ReadyLoadChart = ({ load, ariaLabel }: { load: ReadyServerLoad; ariaLabel: string }) => (
    <TrendChart
        {...LOAD_CHART_PROPS}
        data={load.points}
        threshold={load.capacityThreshold}
        fill={{ below: 'primary', above: 'danger' }}
        showThresholdLabel={false}
        ariaLabel={ariaLabel}
    />
);

const ServerLoadDetails = ({ serverLoad, chartLabel }: { serverLoad: ServerLoad; chartLabel: string }) => {
    if (serverLoad.status === 'loading') {
        return (
            <>
                <TrendChart {...LOAD_CHART_PROPS} mode="load" ariaLabel={chartLabel} />
                <UnknownCurrentLoad />
            </>
        );
    }

    if (serverLoad.status === 'collecting') {
        return <div className="color-weak text-sm">{c('Info').t`Load history is still being collected.`}</div>;
    }

    return (
        <>
            <ReadyLoadChart load={serverLoad} ariaLabel={chartLabel} />
            <CurrentLoad value={serverLoad.currentLoad} />
        </>
    );
};

interface Props {
    logical: GatewayLogical;
    server: GatewayServer;
    timelinesState: GatewayTimelinesState;
}

export const ServerLoadCard = ({ logical, server, timelinesState }: Props) => {
    const { countryOptions } = useGatewaysChartViewContext();
    const serverLoad = useMemo(() => getServerLoad(timelinesState, server.ID), [timelinesState, server.ID]);

    const countryName = getLocalizedCountryByAbbr(logical.ExitCountry, countryOptions);
    const place = logical.City ? `${countryName} - ${logical.City}` : countryName;

    const ip = server.ExitIPv4;
    /** translator: names a chart of one server's load over time, e.g. "Load of 185.159.157.1" */
    const chartLabel = c('Label').t`Load of ${ip}`;

    return (
        <div className="flex flex-column gap-2">
            <CountryFlagAndName countryCode={logical.ExitCountry} countryName={place} />
            <span className="user-select">{ip}</span>
            <ServerLoadDetails serverLoad={serverLoad} chartLabel={chartLabel} />
        </div>
    );
};
