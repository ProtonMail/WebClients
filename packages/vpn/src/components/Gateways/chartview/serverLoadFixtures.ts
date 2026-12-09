import type { GatewayServerTimeline } from '../timelines';
import type { GatewayTimelinesState } from './useGatewayTimelines';

// TODO: when the real request replaces the mock, rebuild these fixtures on the real response shape so the tests
// keep matching what the endpoint sends.
// Ticket number VPNB2B-312

export const START = 1_700_006_400;
export const HOUR_SECONDS = 3_600;

export const reporting = (averages: (number | null)[], DataSince: number | null = START): GatewayServerTimeline => ({
    ID: 's1',
    Removed: false,
    DataSince,
    Peak: null,
    Points: averages.map((value) => ({ Average: value, Peak: value })),
});

export const readyWith = (
    servers: GatewayServerTimeline[],
    CapacityThreshold: number | null = null,
    hours = 3
): GatewayTimelinesState => {
    const Window = { Start: START, End: START + hours * HOUR_SECONDS, PointSeconds: HOUR_SECONDS };

    return {
        status: 'ready',
        timelines: {
            Load: { GatewayID: 'g1', Window, CapacityThreshold, ServersTotal: servers.length, Servers: servers },
            ConnectedUsers: {
                GatewayID: 'g1',
                Window,
                CapacityThreshold: null,
                MonitoringOn: true,
                ServersTotal: 0,
                Servers: [],
            },
        },
    };
};
