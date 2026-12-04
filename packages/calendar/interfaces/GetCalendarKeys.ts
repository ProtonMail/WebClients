import type { DecryptedCalendarKey } from '@proton/shared/lib/interfaces/calendar/CalendarKey';

export type GetCalendarKeys = (calendarID: string) => Promise<DecryptedCalendarKey[]>;
