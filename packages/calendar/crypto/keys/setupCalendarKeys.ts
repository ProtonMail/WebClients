import { c } from 'ttag';

import { setupCalendar } from '@proton/shared/lib/api/calendars';
import { generateCalendarKeyPayload } from '@proton/shared/lib/calendar/crypto/keys/calendarKeys';
import type { Api } from '@proton/shared/lib/interfaces/Api';
import type { CalendarSetupResponse } from '@proton/shared/lib/interfaces/calendar/Api';
import type { CalendarWithOwnMembers } from '@proton/shared/lib/interfaces/calendar/Calendar';
import type { GetAddressKeys } from '@proton/shared/lib/interfaces/hooks/GetAddressKeys';
import { getPrimaryKey } from '@proton/shared/lib/keys/getPrimaryKey';

import { isCalendarSetupData } from './helpers';

export const setupCalendarKey = async ({
    calendarID,
    api,
    addressID,
    getAddressKeys,
}: {
    api: Api;
    getAddressKeys: GetAddressKeys;
    calendarID: string;
    addressID: string;
}) => {
    const { privateKey, publicKey } = getPrimaryKey(await getAddressKeys(addressID)) || {};

    if (!privateKey || !publicKey) {
        throw new Error(c('Error').t`Primary address key is not decrypted`);
    }

    const calendarKeyPayload = await generateCalendarKeyPayload({
        addressID,
        privateKey,
        publicKey,
    });

    if (!isCalendarSetupData(calendarKeyPayload)) {
        throw new Error(c('Error').t`Missing key packet`);
    }

    return api<CalendarSetupResponse>(setupCalendar(calendarID, calendarKeyPayload));
};

export const setupCalendarKeys = async ({
    api,
    calendars,
    getAddressKeys,
}: {
    api: Api;
    calendars: CalendarWithOwnMembers[];
    getAddressKeys: GetAddressKeys;
}) => {
    return Promise.all(
        calendars.map(async ({ ID: calendarID, Members }) => {
            const addressID = Members[0]?.AddressID;
            if (!addressID) {
                return;
            }
            return setupCalendarKey({ calendarID, api, getAddressKeys, addressID });
        })
    );
};
