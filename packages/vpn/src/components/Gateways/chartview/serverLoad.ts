import type { DataPoint } from '@proton/charts/TrendChart.types';
import { SECOND } from '@proton/shared/lib/constants';
import { dateLocale } from '@proton/shared/lib/i18n';

import { toTimelineSeries } from '../toTimelineSeries';
import type { GatewayTimelinesState } from './useGatewayTimelines';

const CAPACITY_THRESHOLD_FALLBACK = 80;

interface LoadingServerLoad {
    status: 'loading';
}

/** No slot has been recorded for the server yet, including when the response leaves it out. */
interface CollectingServerLoad {
    status: 'collecting';
}

export interface ReadyServerLoad {
    status: 'ready';
    /** A slot the server missed is a `null` reading, drawn as a gap. */
    points: DataPoint[];
    /** `null` when every recorded slot was missed. */
    currentLoad: number | null;
    capacityThreshold: number;
}

export type ServerLoad = LoadingServerLoad | CollectingServerLoad | ReadyServerLoad;

export const getServerLoad = (timelinesState: GatewayTimelinesState, serverId: string): ServerLoad => {
    if (timelinesState.status === 'loading') {
        return { status: 'loading' };
    }

    const { Window, Servers, CapacityThreshold } = timelinesState.timelines.Load;
    const server = Servers.find(({ ID }) => ID === serverId);
    if (!server) {
        return { status: 'collecting' };
    }

    const weekday = new Intl.DateTimeFormat(dateLocale.code, { weekday: 'short' });
    const points = toTimelineSeries(server, Window)
        .points.filter(
            ({ timestamp }) => server.DataSince === null || timestamp + Window.PointSeconds > server.DataSince
        )
        .map(({ timestamp, value }) => ({
            label: weekday.format(new Date(timestamp * SECOND)),
            value,
        }));

    if (!points.length) {
        return { status: 'collecting' };
    }

    return {
        status: 'ready',
        points,
        currentLoad: points.findLast(({ value }) => value !== null)?.value ?? null,
        capacityThreshold: CapacityThreshold ?? CAPACITY_THRESHOLD_FALLBACK,
    };
};
