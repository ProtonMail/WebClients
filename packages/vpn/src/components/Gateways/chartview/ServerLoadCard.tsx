import { useMemo } from 'react';

import { c } from 'ttag';

import { TrendChart } from '@proton/charts/TrendChart';
import type { DataPoint } from '@proton/charts/TrendChart.types';
import { CountryFlagAndName } from '@proton/components/components/country/CountryFlagAndName';
import { getLocalizedCountryByAbbr } from '@proton/payments/core/countries';
import { SECOND } from '@proton/shared/lib/constants';
import { dateLocale } from '@proton/shared/lib/i18n';

import type { GatewayLogical, GatewayServer } from '../../../types/Gateway';
import { toTimelineSeries } from '../toTimelineSeries';
import { useGatewaysChartViewContext } from './GatewaysChartViewContext';
import type { GatewayTimelinesState } from './useGatewayTimelines';

const LOAD_RANGE = { min: 0, max: 100 };

type ServerLoad = { status: 'loading' } | { status: 'missing' } | { status: 'ready'; points: DataPoint[] };

const getServerLoad = (timelinesState: GatewayTimelinesState, serverId: string): ServerLoad => {
    if (timelinesState.status === 'loading') {
        return { status: 'loading' };
    }

    const { timelines } = timelinesState;

    const server = timelines.Load.Servers.find(({ ID }) => ID === serverId);
    if (!server) {
        return { status: 'missing' };
    }

    const weekday = new Intl.DateTimeFormat(dateLocale.code, { weekday: 'short' });

    return {
        status: 'ready',
        points: toTimelineSeries(server, timelines.Load.Window).points.map(({ timestamp, value }) => ({
            label: weekday.format(new Date(timestamp * SECOND)),
            value,
        })),
    };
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
    const label = c('Label').t`Load of ${ip}`;

    return (
        <>
            <CountryFlagAndName countryCode={logical.ExitCountry} countryName={place} />
            <span className="user-select">{ip}</span>
            {serverLoad.status !== 'missing' && (
                <TrendChart
                    mode={serverLoad.status === 'ready' ? 'view' : 'load'}
                    data={serverLoad.status === 'ready' ? serverLoad.points : undefined}
                    valueRange={LOAD_RANGE}
                    ariaLabel={label}
                />
            )}
        </>
    );
};
