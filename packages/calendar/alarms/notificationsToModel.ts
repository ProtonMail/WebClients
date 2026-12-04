import type { CalendarNotificationSettings, CalendarSettings } from '@proton/shared/lib/interfaces/calendar/Calendar';
import type { Nullable } from '@proton/shared/lib/interfaces/utils';
import generateUID from '@proton/utils/generateUID';

import { filterFutureNotifications } from '../alarms';
import { fromTriggerString } from '../vcal';
import { triggerToModel } from './notificationModel';

export const notificationsToModel = (notifications: CalendarNotificationSettings[] = [], isAllDay: boolean) => {
    const modelNotifications = notifications.map(({ Type, Trigger }) => ({
        id: generateUID('notification'),
        ...triggerToModel({
            isAllDay,
            type: Type,
            trigger: fromTriggerString(Trigger),
        }),
    }));
    // Filter out future alarms
    return filterFutureNotifications(modelNotifications);
};

export const apiNotificationsToModel = ({
    notifications: apiNotifications,
    isAllDay,
    calendarSettings,
}: {
    notifications: Nullable<CalendarNotificationSettings[]>;
    isAllDay: boolean;
    calendarSettings: CalendarSettings;
}) => {
    const { DefaultPartDayNotifications, DefaultFullDayNotifications } = calendarSettings;
    const defaultNotifications = isAllDay ? DefaultFullDayNotifications : DefaultPartDayNotifications;

    return notificationsToModel(apiNotifications || defaultNotifications, isAllDay);
};
