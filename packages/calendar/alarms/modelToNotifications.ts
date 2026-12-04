import type { NotificationModel } from '@proton/shared/lib/interfaces/calendar/Notification';

import { toTriggerString } from '../vcal';
import { getValarmTrigger } from './getValarmTrigger';

export const modelToNotifications = (notifications: NotificationModel[] = []) => {
    return notifications.map((notificationModel) => ({
        Type: notificationModel.type,
        Trigger: toTriggerString(getValarmTrigger(notificationModel)),
    }));
};
