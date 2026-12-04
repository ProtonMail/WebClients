import type { CalendarCreateOrUpdateEventBlobData } from '@proton/shared/lib/interfaces/calendar/Api';
import type { CalendarEvent } from '@proton/shared/lib/interfaces/calendar/Event';
import type { RequireSome } from '@proton/shared/lib/interfaces/utils';

export const getHasSharedEventContent = (
    data: CalendarCreateOrUpdateEventBlobData
): data is RequireSome<CalendarCreateOrUpdateEventBlobData, 'SharedEventContent'> => !!data.SharedEventContent;

export const getHasSharedKeyPacket = (
    data: CalendarCreateOrUpdateEventBlobData
): data is RequireSome<CalendarCreateOrUpdateEventBlobData, 'SharedKeyPacket'> => !!data.SharedKeyPacket;

export const getHasDefaultNotifications = ({ Notifications }: CalendarEvent) => {
    return !Notifications;
};

export const getIsAutoAddedInvite = (
    event: CalendarEvent
): event is CalendarEvent & { AddressKeyPacket: string; AddressID: string } =>
    !!event.AddressKeyPacket && !!event.AddressID;

export const getIsPersonalSingleEdit = ({ IsPersonalSingleEdit }: CalendarEvent) => IsPersonalSingleEdit;
