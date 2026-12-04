import type { SessionKey } from '@protontech/crypto';

import { upgradeP2PInvite } from '@proton/shared/lib/api/calendars';
import { getEncryptedSessionKey } from '@proton/shared/lib/calendar/crypto/encrypt';
import type { Api } from '@proton/shared/lib/interfaces/Api';
import type { DecryptedCalendarKey } from '@proton/shared/lib/interfaces/calendar/CalendarKey';
import type { CalendarEvent } from '@proton/shared/lib/interfaces/calendar/Event';

import { getPrimaryCalendarKey } from '../crypto/keys/helpers';

export const reencryptCalendarSharedEvent = async ({
    calendarEvent,
    sharedSessionKey,
    calendarKeys,
    api,
}: {
    calendarEvent: CalendarEvent;
    sharedSessionKey: SessionKey;
    calendarKeys: DecryptedCalendarKey[];
    api: Api;
}): Promise<CalendarEvent> => {
    const { publicKey } = getPrimaryCalendarKey(calendarKeys);

    const SharedKeyPacket = (await getEncryptedSessionKey(sharedSessionKey, publicKey)).toBase64();

    const { Event } = await api<{ Event: CalendarEvent }>(
        upgradeP2PInvite(calendarEvent.CalendarID, calendarEvent.ID, { SharedKeyPacket })
    );

    return Event;
};
