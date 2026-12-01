import type { GatewayServerTimeline, GatewayTimelineSpan, TimelineSeries } from './timelines';

/**
 * How many slots the timeline span is cut into. A malformed span has no slots.
 */
const getSlotCount = ({ Start, End, PointSeconds }: GatewayTimelineSpan) =>
    PointSeconds > 0 && End > Start ? Math.floor((End - Start) / PointSeconds) : 0;

/**
 * Which recorded value the line draws: the backend saves both per slot.
 */
type SlotReading = 'Average' | 'Peak';

const readSlot =
    (reading: SlotReading) =>
    (slot: { Average: number | null; Peak: number | null } | null): number | null =>
        slot?.[reading] ?? null;

/**
 * Turns one server's timeline into the line the chart draws.
 *
 * Every slot both the span declares and the response holds becomes a point, timestamped from its own slot. A slot the
 * server missed is kept as a `null` gap, so the chart can show it rather than the line being cut short.
 *
 * @param server the server's readings over the timeline span, e.g. `{ ID: 's1', Removed: false, Peak: 90, Points: [{ Average: 10, Peak: 20 }, null] }`
 * @param timelineSpan the timeline span the readings sit in, e.g. `{ Start: 1_700_000_000, End: 1_700_000_900, PointSeconds: 300 }`
 * @param reading which recorded value to draw — defaults to `'Average'`
 * @returns the drawable line — for the example arguments, `{ serverId: 's1', removed: false, peak: 90, points: [{ timestamp: 1_700_000_000, value: 10 }, { timestamp: 1_700_000_300, value: null }] }`
 */
export const toTimelineSeries = (
    server: GatewayServerTimeline,
    timelineSpan: GatewayTimelineSpan,
    reading: SlotReading = 'Average'
): TimelineSeries => {
    const slots = (server.Points ?? []).slice(0, getSlotCount(timelineSpan));
    const read = readSlot(reading);

    return {
        serverId: server.ID,
        removed: server.Removed,
        peak: server.Peak,
        points: slots.map((slot, index) => ({
            timestamp: timelineSpan.Start + index * timelineSpan.PointSeconds,
            value: read(slot),
        })),
    };
};
