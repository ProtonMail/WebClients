import type createIntervalTree from '@protontech/interval-tree';

import type { DecryptedVeventResult } from '@proton/calendar/interfaces/Decrypt';
import type { OccurrenceIterationCache } from '@proton/calendar/recurrence/recurring';
import type { CALENDAR_SIGNED_FIELDS, SHARED_SIGNED_FIELDS } from '@proton/shared/lib/calendar/constants';
import type { CalendarEvent, CalendarEventSharedData } from '@proton/shared/lib/interfaces/calendar/Event';
import type { VcalVeventComponent } from '@proton/shared/lib/interfaces/calendar/VcalModel';
import type { RequireSome } from '@proton/shared/lib/interfaces/utils';

import type { EventInternalProperties } from '../../../interfaces/EventInternalProperties';

export type IntervalTree = ReturnType<typeof createIntervalTree>;

export interface RecurringCache {
    parentEventID?: string;
    cache?: Partial<OccurrenceIterationCache>;
    recurrenceInstances?: { [key: number]: string };
}

export type DecryptedEventTupleResult = [
    DecryptedVeventResult,
    Pick<EventInternalProperties, 'Permissions' | 'IsProtonProtonInvite'>,
];
export type EventReadResult = {
    result?: DecryptedEventTupleResult;
    error?: Error;
};

export type SharedVcalVeventComponent = Pick<VcalVeventComponent, (typeof SHARED_SIGNED_FIELDS)[number] | 'component'>;
export type CalendarVcalVeventComponent = Pick<
    VcalVeventComponent,
    (typeof CALENDAR_SIGNED_FIELDS)[number] | 'component'
>;
export type MetadataVcalVeventComponent = Pick<
    VcalVeventComponent,
    'uid' | 'dtstamp' | 'component' | 'dtstart' | 'dtend' | 'recurrence-id' | 'exdate' | 'rrule'
>;

export interface CalendarEventStoreRecord {
    utcStart: Date;
    utcEnd: Date;

    isAllDay: boolean;
    isAllPartDay: boolean;

    eventData?: CalendarEvent | CalendarEventSharedData;
    eventComponent: SharedVcalVeventComponent | MetadataVcalVeventComponent;
    eventReadResult?: EventReadResult;
    eventPromise?: Promise<EventReadResult | undefined>;
    eventReadRetry?: () => Promise<EventReadResult | undefined>;
}

export const getEventStoreRecordHasEventData = (
    record: CalendarEventStoreRecord
): record is RequireSome<CalendarEventStoreRecord, 'eventData'> => {
    return !!record.eventData;
};

export type RecurringEventsCache = Map<string, RecurringCache>;
export type EventsCache = Map<string, CalendarEventStoreRecord>;
export type DateTuple = [Date, Date];

type FetchCache = Map<string, { promise?: Promise<void>; dateRange: DateTuple }>;
type FetchUidCache = Map<string, { promise?: Promise<void> }>;
export interface CalendarEventsCache {
    events: EventsCache;
    recurringEvents: RecurringEventsCache;
    tree: IntervalTree;
    fetchTree: IntervalTree;
    fetchCache: FetchCache;
    fetchUidCache: FetchUidCache;
}

export interface CalendarsEventsCache {
    ref: number;
    isUnmounted: boolean;
    calendars: {
        [key: string]: CalendarEventsCache | undefined;
    };
    getCachedEvent: (calendarID: string, eventID: string) => CalendarEvent | undefined;
    getCachedRecurringEvent: (calendarID: string, uid: string) => RecurringCache | undefined;
    retryReadEvent: (calendarID: string, eventID: string) => Promise<EventReadResult | undefined>;
    rerender?: () => void;
}

export type GetDecryptedEventCb = (Event: CalendarEvent) => Promise<DecryptedEventTupleResult>;
