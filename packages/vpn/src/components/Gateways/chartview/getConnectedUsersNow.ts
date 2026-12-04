import { toTimelineSeries } from '../toTimelineSeries';
import type { GatewayTimelinesState } from './useGatewayTimelines';

export type ConnectedUsersNow =
    | { status: 'loading' }
    /** The admin turned monitoring off, so connections are not recorded */
    | { status: 'off' }
    | { status: 'ready'; count: number };

/**
 * How many users are connected to the gateway now: each server's latest recorded reading, added up.
 *
 * The timelines contract reports connected users per server, so a user on two servers of the
 * gateway counts twice. A server with no recorded reading counts as nobody.
 */
export const getConnectedUsersNow = (timelinesState: GatewayTimelinesState): ConnectedUsersNow => {
    if (timelinesState.status === 'loading') {
        return { status: 'loading' };
    }

    const { MonitoringOn, Servers, Window } = timelinesState.timelines.ConnectedUsers;
    if (!MonitoringOn) {
        return { status: 'off' };
    }

    const count = Servers.reduce((total, server) => {
        const latest = toTimelineSeries(server, Window).points.findLast(({ value }) => value !== null)?.value;
        return total + Math.round(latest ?? 0);
    }, 0);

    return { status: 'ready', count };
};
