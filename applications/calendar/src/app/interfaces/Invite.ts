import type { PublicKeyReference } from '@protontech/crypto';

import type { SendPreferences } from '@proton/mail-message/helpers/send/interface';
import type { ICAL_ATTENDEE_STATUS, RECURRING_TYPES } from '@proton/shared/lib/calendar/constants';
import type { Address } from '@proton/shared/lib/interfaces/Address';
import type { AttendeeComment, CalendarEvent, PartstatData } from '@proton/shared/lib/interfaces/calendar/Event';
import type { VcalAttendeeProperty, VcalVeventComponent } from '@proton/shared/lib/interfaces/calendar/VcalModel';
import type { RequireSome, SimpleMap } from '@proton/shared/lib/interfaces/utils';

export enum INVITE_ACTION_TYPES {
    NONE = 0,
    CHANGE_PARTSTAT = 1, // attendee changed RSVP response and/or RSVP comment
    DECLINE_INVITATION = 2,
    DECLINE_DISABLED = 3,
    SEND_INVITATION = 4, // organizer creates new invitation, or just adds/removes attendees
    SEND_UPDATE = 5, // organizer updates event details and/or attendees
    CANCEL_INVITATION = 6, // organizer deletes invitation
    CANCEL_DISABLED = 7, // organizer deletes invitation but can't notify attendees
}

export interface InviteActions {
    type: INVITE_ACTION_TYPES;
    sharedEventID?: string;
    sharedSessionKey?: string;
    isProtonProtonInvite?: boolean;
    partstat?: ICAL_ATTENDEE_STATUS;
    /** The encrypted and signed comment for to send to the API */
    comment?: AttendeeComment;
    /** The clearText comment to insert in the ICS */
    commentClearText?: string;
    /** The old partstat data for comparison in email bodies */
    oldPartstatData?: PartstatData;
    sendCancellationNotice?: boolean;
    resetSingleEditsPartstat?: boolean;
    deleteSingleEdits?: boolean;
    selfAddress?: Address;
    selfAttendeeIndex?: number;
    addedAttendees?: VcalAttendeeProperty[];
    removedAttendees?: VcalAttendeeProperty[];
    hasRemovedAllAttendees?: boolean;
    hasModifiedRole?: boolean;
    recurringType?: RECURRING_TYPES;
}

export interface RecurringActionData {
    type: RECURRING_TYPES;
    inviteActions: InviteActions;
}

export interface SendIcsActionData {
    inviteActions: InviteActions;
    vevent?: VcalVeventComponent;
    cancelVevent?: VcalVeventComponent;
    noCheckSendPrefs?: boolean;
    sendPreferencesMap?: SimpleMap<SendPreferences>;
}

export type SendIcs = {
    (
        data: RequireSome<SendIcsActionData, 'vevent'>,
        calendarID?: string
    ): Promise<{
        veventComponent: VcalVeventComponent;
        inviteActions: InviteActions;
        timestamp: number;
        sendPreferencesMap: SimpleMap<SendPreferences>;
    }>;
    (
        data: SendIcsActionData,
        calendarID?: string
    ): Promise<{
        veventComponent?: VcalVeventComponent;
        inviteActions: InviteActions;
        timestamp: number;
        sendPreferencesMap: SimpleMap<SendPreferences>;
    }>;
};

export type GetAddedAttendeesPublicKeysMap = (args: {
    veventComponent: VcalVeventComponent;
    inviteActions: InviteActions;
    sendPreferencesMap: SimpleMap<SendPreferences>;
}) => Promise<SimpleMap<PublicKeyReference>>;

export type OnSendPrefsErrors = {
    (data: RequireSome<SendIcsActionData, 'vevent'>): Promise<RequireSome<CleanSendIcsActionData, 'vevent'>>;
    (data: SendIcsActionData): Promise<CleanSendIcsActionData>;
};

export interface ReencryptInviteActionData {
    calendarEvent: CalendarEvent;
    calendarID: string;
}

export interface CleanSendIcsActionData extends SendIcsActionData {
    sendPreferencesMap: SimpleMap<SendPreferences>;
}

export interface UpdatePartstatOperation {
    data: {
        calendarID: string;
        eventID: string;
        attendeeID: string;
        partstat: ICAL_ATTENDEE_STATUS;
        comment?: AttendeeComment;
        updateTime: number;
    };
    silence: boolean;
}

export interface UpdatePersonalPartOperation {
    data: {
        calendarID: string;
        eventID: string;
        eventComponent?: VcalVeventComponent;
        hasDefaultNotifications?: boolean;
        color?: string;
    };
}

export interface AttendeeDeleteSingleEditOperation {
    data: {
        addressID: string;
        calendarID: string;
        eventID: string;
        eventComponent: VcalVeventComponent;
    };
}
