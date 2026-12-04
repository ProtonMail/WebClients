import { c } from 'ttag';

import { createCalendar, updateCalendarUserSettings } from '@proton/shared/lib/api/calendars';
import { DEFAULT_CALENDAR } from '@proton/shared/lib/calendar/constants';
import { getRandomAccentColor } from '@proton/shared/lib/colors';
import { getTimezone } from '@proton/shared/lib/date/timezone';
import { getActiveAddresses } from '@proton/shared/lib/helpers/address';
import type { Address } from '@proton/shared/lib/interfaces/Address';
import type { Api } from '@proton/shared/lib/interfaces/Api';
import type { CalendarWithOwnMembers } from '@proton/shared/lib/interfaces/calendar/Calendar';
import type { GetAddressKeys } from '@proton/shared/lib/interfaces/hooks/GetAddressKeys';
import { getPrimaryKey } from '@proton/shared/lib/keys/getPrimaryKey';

import { setupCalendarKey } from './setupCalendarKeys';

interface Args {
    addresses: Address[];
    api: Api;
    getAddressKeys: GetAddressKeys;
}

const setupCalendarHelper = async ({ addresses, api, getAddressKeys }: Args) => {
    const activeAddresses = getActiveAddresses(addresses);
    if (!activeAddresses.length) {
        throw new Error(c('Error').t`No valid address found`);
    }

    const [{ ID: addressID }] = activeAddresses;
    const { privateKey: primaryAddressKey } = getPrimaryKey(await getAddressKeys(addressID)) || {};
    if (!primaryAddressKey) {
        throw new Error(c('Error').t`Primary address key is not decrypted.`);
    }

    const { Calendar } = await api<{ Calendar: CalendarWithOwnMembers }>(
        createCalendar({
            Name: DEFAULT_CALENDAR.name,
            Color: getRandomAccentColor(),
            Description: DEFAULT_CALENDAR.description,
            Display: 1,
            AddressID: addressID,
        })
    );
    const updatedCalendarUserSettings = {
        PrimaryTimezone: getTimezone(),
        AutoDetectPrimaryTimezone: 1,
    };

    const [
        {
            Passphrase: { Flags },
        },
    ] = await Promise.all([
        setupCalendarKey({
            api,
            calendarID: Calendar.ID,
            addressID,
            getAddressKeys,
        }),
        api(updateCalendarUserSettings(updatedCalendarUserSettings)),
    ]);

    // There is only one member in the calendar at this point
    const calendarWithUpdatedFlags = {
        ...Calendar,
        Members: [
            {
                ...Calendar.Members[0],
                Flags,
            },
        ],
    };

    return {
        calendar: calendarWithUpdatedFlags,
        updatedCalendarUserSettings,
    };
};

export default setupCalendarHelper;
