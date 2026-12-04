import { getEventByUID } from '@proton/shared/lib/api/calendars';
import { ATTENDEE_MORE_ATTENDEES, type CALENDAR_TYPE } from '@proton/shared/lib/calendar/constants';
import type { Api } from '@proton/shared/lib/interfaces/Api';
import type { GetEventByUIDArguments } from '@proton/shared/lib/interfaces/calendar/Api';
import type { CalendarEvent } from '@proton/shared/lib/interfaces/calendar/Event';

import { fetchPaginatedAttendeesInfo } from './attendeeInfos';

const MAX_ITERATIONS = 100;

export const getPaginatedEventsByUID = async ({
    api,
    uid,
    recurrenceID,
    max = MAX_ITERATIONS,
    calendarType,
}: {
    api: Api;
    uid: string;
    recurrenceID?: number;
    max?: number;
    calendarType?: CALENDAR_TYPE;
}) => {
    const pageSize = 100;
    let pageNumber = 0;
    let result: CalendarEvent[] = [];

    while (pageNumber < max) {
        const params: GetEventByUIDArguments = {
            UID: uid,
            RecurrenceID: recurrenceID,
            Page: pageNumber,
            PageSize: pageSize,
        };

        if (calendarType !== undefined) {
            params.CalendarType = calendarType;
        }
        const page = await api<{ Events: CalendarEvent[] }>(getEventByUID(params));

        if (page.Events) {
            await Promise.all(
                page.Events.map(async (Event) => {
                    if (Event.AttendeesInfo?.MoreAttendees === ATTENDEE_MORE_ATTENDEES.YES) {
                        await fetchPaginatedAttendeesInfo(api, Event);
                    }
                })
            );
        }

        result = result.concat(page.Events);
        if (page.Events.length !== pageSize) {
            break;
        }
        pageNumber++;
    }

    return result;
};

export const reformatApiErrorMessage = (message: string) => {
    if (message.toLowerCase().endsWith('. please try again')) {
        return message.slice(0, -18);
    }
    return message;
};
