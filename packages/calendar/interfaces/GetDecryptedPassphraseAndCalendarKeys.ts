import type { SessionKey } from '@protontech/crypto';

import type { DecryptedCalendarKey } from '@proton/shared/lib/interfaces/calendar/CalendarKey';

export type GetDecryptedPassphraseAndCalendarKeys = (calendarID: string) => Promise<{
    decryptedCalendarKeys: DecryptedCalendarKey[];
    decryptedPassphrase: string;
    decryptedPassphraseSessionKey: SessionKey;
    passphraseID: string;
}>;
