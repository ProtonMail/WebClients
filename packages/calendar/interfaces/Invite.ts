import type { ICAL_ATTENDEE_ROLE, ICAL_ATTENDEE_STATUS } from '@proton/shared/lib/calendar/constants';
import type { DecryptedKey } from '@proton/shared/lib/interfaces/Key';
import type { CalendarSettings, VisualCalendar } from '@proton/shared/lib/interfaces/calendar/Calendar';
import type { DecryptedCalendarKey } from '@proton/shared/lib/interfaces/calendar/CalendarKey';
import type { CalendarEvent } from '@proton/shared/lib/interfaces/calendar/Event';
import type {
    VcalAttendeeProperty,
    VcalOrganizerProperty,
    VcalVeventComponent,
} from '@proton/shared/lib/interfaces/calendar/VcalModel';
import type { Nullable } from '@proton/shared/lib/interfaces/utils';

export interface PartstatActions {
    accept: () => Promise<void>;
    acceptTentatively: () => Promise<void>;
    decline: () => Promise<void>;
    retryCreateEvent: ({
        partstat,
        isProtonInvite,
    }: {
        partstat: ICAL_ATTENDEE_STATUS;
        isProtonInvite: boolean;
    }) => Promise<void>;
    retryUpdateEvent: ({
        partstat,
        timestamp,
        isProtonInvite,
        calendarEvent,
    }: {
        partstat: ICAL_ATTENDEE_STATUS;
        timestamp: number;
        isProtonInvite: boolean;
        calendarEvent?: CalendarEvent;
    }) => Promise<void>;
}

export interface CalendarWidgetData {
    calendar: VisualCalendar;
    isCalendarDisabled: boolean;
    calendarNeedsUserAction: boolean;
    memberID?: string;
    addressID?: string;
    addressKeys?: DecryptedKey[];
    calendarKeys?: DecryptedCalendarKey[];
    calendarSettings?: CalendarSettings;
}

export interface PmInviteData {
    isProtonReply?: boolean;
    sharedEventID?: string;
    sharedSessionKey?: string;
}

export interface Participant {
    vcalComponent: VcalAttendeeProperty | VcalOrganizerProperty;
    name: string;
    emailAddress: string;
    displayName: string;
    displayEmail: string;
    partstat?: ICAL_ATTENDEE_STATUS;
    role?: ICAL_ATTENDEE_ROLE;
    addressID?: string;
    attendeeIndex?: number;
    token?: string;
    updateTime?: Nullable<number>;
    attendeeID?: string;
}

interface SavedImportData {
    savedEvent: CalendarEvent;
    savedVevent: VcalVeventComponent;
}

export interface SavedInviteData extends SavedImportData {
    savedVcalAttendee: VcalAttendeeProperty;
}
