/**
 * TEMPORARY: stands in for the gateway timelines endpoint until the page reads the real one. Only
 * `useGatewayTimelines` imports it; delete it once the hook sends the request instead.
 */
import { DAY, HOUR, SECOND } from '@proton/shared/lib/constants';

import type { GatewayServerTimeline, GatewayTimelineRange, GatewayTimelineSpan, GatewayTimelines } from '../timelines';

const POINT_SECONDS = HOUR / SECOND;

const LATENCY_MS = 450;

const seededRandom = (seed: string) => {
    let state = [...seed].reduce((hash, char) => (hash * 31 + char.charCodeAt(0)) | 0, 7);

    return () => {
        state = (state + 0x6d2b79f5) | 0;
        let t = Math.imul(state ^ (state >>> 15), 1 | state);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
    };
};

const clampLoad = (value: number) => Math.round(Math.min(100, Math.max(0, value)));

const mockServer = (serverId: string, span: GatewayTimelineSpan): GatewayServerTimeline => {
    const random = seededRandom(serverId);
    const slots = Math.floor((span.End - span.Start) / span.PointSeconds);
    const base = 20 + random() * 40;
    const outageStart = Math.floor(random() * slots);
    const outageLength = 1 + Math.floor(random() * 4);

    const Points = Array.from({ length: slots }, (_, slot) => {
        if (slot >= outageStart && slot < outageStart + outageLength) {
            return { Average: null, Peak: null };
        }

        const hourOfDay = ((span.Start + slot * span.PointSeconds) / POINT_SECONDS) % 24;
        const average = clampLoad(base + 15 * Math.sin((hourOfDay / 24) * 2 * Math.PI) + (random() - 0.5) * 10);

        return { Average: average, Peak: clampLoad(average + random() * 15) };
    });

    const peaks = Points.map(({ Peak }) => Peak).filter((peak): peak is number => peak !== null);

    return {
        ID: serverId,
        Removed: false,
        DataSince: span.Start,
        Peak: peaks.length ? Math.max(...peaks) : null,
        Points,
    };
};

/**
 * How many users each gateway has connected, keyed by its servers: the 1st gateway asked about has 0,
 * the 2nd 1, and so on. Cards ask as they come into view, so scrolling down follows the list.
 */
const connectedUsersByGateway = new Map<string, number>();

export const mockGatewayTimelines = (
    serverIds: readonly string[],
    { Start, End }: GatewayTimelineRange
): Promise<GatewayTimelines> => {
    const span: GatewayTimelineSpan = { Start, End, PointSeconds: POINT_SECONDS };
    const Servers = serverIds.map((serverId) => mockServer(serverId, span));

    // The 2nd server started recording 3 days ago.
    const newServer = Servers[1];
    if (newServer) {
        const DataSince = End - (3 * DAY) / SECOND;
        Servers[1] = {
            ...newServer,
            DataSince,
            Points: newServer.Points.map((point, slot) =>
                Start + (slot + 1) * POINT_SECONDS <= DataSince ? { Average: null, Peak: null } : point
            ),
        };
    }

    // The 3rd server has no data yet.
    const emptyServer = Servers[2];
    if (emptyServer) {
        Servers[2] = { ...emptyServer, DataSince: null, Peak: null, Points: [] };
    }

    const gatewayKey = serverIds.join();
    const connectedUsers = connectedUsersByGateway.get(gatewayKey) ?? connectedUsersByGateway.size;
    connectedUsersByGateway.set(gatewayKey, connectedUsers);

    const timelines: GatewayTimelines = {
        Load: { GatewayID: '', Window: span, CapacityThreshold: null, ServersTotal: Servers.length, Servers },
        ConnectedUsers: {
            GatewayID: '',
            Window: span,
            CapacityThreshold: null,
            MonitoringOn: true,
            ServersTotal: Servers.length,
            // The 1st server reports every user, so the gateway adds up to exactly `connectedUsers`
            Servers: Servers.slice(0, 1).map((server) => ({
                ...server,
                Peak: connectedUsers,
                Points: server.Points.map(() => ({ Average: connectedUsers, Peak: connectedUsers })),
            })),
        },
    };

    return new Promise((resolve) => setTimeout(() => resolve(timelines), LATENCY_MS));
};
