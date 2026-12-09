import { c } from 'ttag';

import type { DataPoint } from '@proton/charts/TrendChart.types';
import { SECOND } from '@proton/shared/lib/constants';

import { toTimelineSeries } from '../toTimelineSeries';
import { TIMELINE_RANGE_CONFIG, type TimelineRange, getReadingEnd, getReadingStart } from './timelineRange';
import type { GatewayTimelinesState } from './useGatewayTimelines';

const CAPACITY_THRESHOLD_FALLBACK = 80;

interface LoadingServerLoad {
    status: 'loading';
}

/** No slot has been recorded for the server yet, including when the response leaves it out. */
interface CollectingServerLoad {
    status: 'collecting';
}

interface ServerLoadReading extends DataPoint {
    axisLabel: string;
}

interface ReadyServerLoad {
    status: 'ready';
    readings: ServerLoadReading[];
    currentLoad: number | null;
    peakLoad: number | null;
    averageLoad: number | null;
    capacityThreshold: number;
}

export type ServerLoad = LoadingServerLoad | CollectingServerLoad | ReadyServerLoad;

const mean = (values: readonly (number | null)[]) => {
    const recorded = values.filter((value) => value !== null);
    return recorded.length ? recorded.reduce((total, value) => total + value, 0) / recorded.length : null;
};

export const getServerLoad = (
    timelinesState: GatewayTimelinesState,
    serverId: string,
    range: TimelineRange
): ServerLoad => {
    if (timelinesState.status === 'loading') {
        return { status: 'loading' };
    }

    const { Window, Servers, CapacityThreshold } = timelinesState.timelines.Load;
    const server = Servers.find(({ ID }) => ID === serverId);
    if (!server) {
        return { status: 'collecting' };
    }

    const { seconds, hoursPerReading, getReadingLabel, getAxisLabel } = TIMELINE_RANGE_CONFIG[range];
    const rangeStart = Window.End - seconds;
    const slots = toTimelineSeries(server, Window).points.filter(
        ({ timestamp }) =>
            timestamp >= rangeStart && (server.DataSince === null || timestamp + Window.PointSeconds > server.DataSince)
    );

    if (!slots.length) {
        return { status: 'collecting' };
    }

    const slotsByReading = new Map<number, (number | null)[]>();
    slots.forEach(({ timestamp, value }) => {
        const readingStart = getReadingStart(hoursPerReading, timestamp);
        const values = slotsByReading.get(readingStart);
        if (values) {
            values.push(value);
        } else {
            slotsByReading.set(readingStart, [value]);
        }
    });

    const slotInProgress = Window.End - Window.PointSeconds;
    const readingInProgress = getReadingStart(hoursPerReading, slotInProgress);
    const firstReadingIsPartial = slots[0].timestamp > getReadingStart(hoursPerReading, slots[0].timestamp);

    const readings = [...slotsByReading].map(([readingStart, values], index): ServerLoadReading => {
        const value = mean(values);

        if (readingStart === readingInProgress) {
            return {
                /** translator: names the newest reading of a chart, the hours still being recorded */
                label: c('Label').t`Now`,
                axisLabel: '',
                value,
            };
        }

        const start = new Date(readingStart * SECOND);
        const end = getReadingEnd(hoursPerReading, readingStart);

        return {
            label: getReadingLabel(start, end),
            axisLabel: index === 0 && firstReadingIsPartial ? '' : getAxisLabel(start, end),
            value,
        };
    });

    const recordedSlots = slots.map(({ value }) => value).filter((value) => value !== null);

    return {
        status: 'ready',
        readings,
        currentLoad: recordedSlots.at(-1) ?? null,
        peakLoad: recordedSlots.length ? Math.max(...recordedSlots) : null,
        averageLoad: mean(recordedSlots),
        capacityThreshold: CapacityThreshold ?? CAPACITY_THRESHOLD_FALLBACK,
    };
};
