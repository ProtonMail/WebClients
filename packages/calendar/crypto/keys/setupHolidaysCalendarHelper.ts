import { joinHolidaysCalendar } from '@proton/shared/lib/api/calendars';
import type { Address } from '@proton/shared/lib/interfaces/Address';
import type { Api } from '@proton/shared/lib/interfaces/Api';
import type { JoinHolidayCalendarResponse } from '@proton/shared/lib/interfaces/calendar/Api';
import type {
    CalendarNotificationSettings,
    HolidaysDirectoryCalendar,
} from '@proton/shared/lib/interfaces/calendar/Calendar';
import type { GetAddressKeys } from '@proton/shared/lib/interfaces/hooks/GetAddressKeys';

import { getJoinHolidaysCalendarData } from '../../holidaysCalendar/holidaysCalendar';

interface Props {
    holidaysCalendar: HolidaysDirectoryCalendar;
    color: string;
    notifications: CalendarNotificationSettings[];
    addresses: Address[];
    getAddressKeys: GetAddressKeys;
    priority?: number;
    api: Api;
}
const setupHolidaysCalendarHelper = async ({
    holidaysCalendar,
    color,
    notifications,
    addresses,
    getAddressKeys,
    priority,
    api,
}: Props) => {
    const { calendarID, addressID, payload } = await getJoinHolidaysCalendarData({
        holidaysCalendar,
        addresses,
        getAddressKeys,
        color,
        notifications,
        priority,
    });
    return api<JoinHolidayCalendarResponse>(joinHolidaysCalendar(calendarID, addressID, payload));
};

export default setupHolidaysCalendarHelper;
