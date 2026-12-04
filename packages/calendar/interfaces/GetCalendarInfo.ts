import type { DecryptedKey } from '@proton/shared/lib/interfaces/Key';
import type { CalendarSettings } from '@proton/shared/lib/interfaces/calendar/Calendar';
import type { DecryptedCalendarKey } from '@proton/shared/lib/interfaces/calendar/CalendarKey';

export type GetCalendarInfo = (ID: string) => Promise<{
    memberID: string;
    addressID: string;
    addressKeys: DecryptedKey[];
    calendarKeys: DecryptedCalendarKey[];
    calendarSettings: CalendarSettings;
    passphrase: string;
    passphraseID: string;
}>;
