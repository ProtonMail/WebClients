import { c } from 'ttag';

import { DAY, SECOND } from '@proton/shared/lib/constants';
import { dateLocale } from '@proton/shared/lib/i18n';

export const TIMELINE_RANGES = ['24h', '7d', '30d'] as const;

export type TimelineRange = (typeof TIMELINE_RANGES)[number];

export const DEFAULT_TIMELINE_RANGE: TimelineRange = '7d';

const AXIS_LABEL_EVERY_HOURS = 3;
const AXIS_LABEL_EVERY_DAYS = 5;

const TIME = { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' } as const;
const WEEKDAY = { weekday: 'short' } as const;
const DAY_OF_MONTH = { day: 'numeric', month: 'short' } as const;

const format = (date: Date, options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(dateLocale.code, options).format(date);

const isStartOfDay = (date: Date) => date.getHours() === 0;

interface TimelineRangeConfig {
    seconds: number;
    hoursPerReading: number;
    getToggleLabel: () => string;
    getReadingLabel: (start: Date, end: Date) => string;
    /**
     * @example '24h' → '00:00', '', '', '03:00', …
     * @example '7d' → 'Mon', '', …, 'Tue', …
     * @example '30d' → 'Nov 5', '', …, 'Nov 10', …
     */
    getAxisLabel: (start: Date, end: Date) => string;
}

export const TIMELINE_RANGE_CONFIG: Record<TimelineRange, TimelineRangeConfig> = {
    '24h': {
        seconds: DAY / SECOND,
        hoursPerReading: 1,
        getToggleLabel: () =>
            /** translator: a chart range covering the last 24 hours, kept short to fit a toggle */ c('Action').t`24h`,
        getReadingLabel: (_, end) => format(end, TIME),
        getAxisLabel: (_, end) => (end.getHours() % AXIS_LABEL_EVERY_HOURS === 0 ? format(end, TIME) : ''),
    },
    '7d': {
        seconds: (7 * DAY) / SECOND,
        hoursPerReading: 3,
        getToggleLabel: () =>
            /** translator: a chart range covering the last 7 days, kept short to fit a toggle */ c('Action').t`7d`,
        getReadingLabel: (_, end) => format(end, { ...WEEKDAY, ...TIME }),
        getAxisLabel: (start) => (isStartOfDay(start) ? format(start, WEEKDAY) : ''),
    },
    '30d': {
        seconds: (30 * DAY) / SECOND,
        hoursPerReading: 12,
        getToggleLabel: () =>
            /** translator: a chart range covering the last 30 days, kept short to fit a toggle */ c('Action').t`30d`,
        getReadingLabel: (_, end) => format(end, { ...DAY_OF_MONTH, ...TIME }),
        getAxisLabel: (start) =>
            isStartOfDay(start) && start.getDate() % AXIS_LABEL_EVERY_DAYS === 0 ? format(start, DAY_OF_MONTH) : '',
    },
};

const toDate = (timestamp: number) => new Date(timestamp * SECOND);

export const getReadingStart = (hoursPerReading: number, slotStart: number) => {
    const date = toDate(slotStart);
    const hours = date.getHours();
    date.setHours(hours - (hours % hoursPerReading), 0, 0, 0);

    return date.getTime() / SECOND;
};

export const getReadingEnd = (hoursPerReading: number, readingStart: number) => {
    const date = toDate(readingStart);
    date.setHours(date.getHours() + hoursPerReading);

    return date;
};
