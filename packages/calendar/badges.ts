import { c } from 'ttag';

import type { VisualCalendar } from '@proton/shared/lib/interfaces/calendar/Calendar';
import type { SubscribedCalendar } from '@proton/shared/lib/interfaces/calendar/Subscription';

import { getIsCalendarDisabled, getIsCalendarProbablyActive, getIsSubscribedCalendar } from './calendar';
import { getCalendarHasSubscriptionParameters, getCalendarIsNotSyncedInfo } from './subscribe/helpers';

export enum CALENDAR_STATUS_TYPE {
    DEFAULT = 0,
    ACTIVE = 1,
    DISABLED = 2,
    //SYNCING = 3,
    NOT_SYNCED = 4,
}

/** Must stay a subset of the `BadgeType` of `@proton/components` `Badge`. */
type CalendarBadgeType = 'primary' | 'success' | 'light' | 'warning';

export interface CalendarStatusBadge {
    statusType: CALENDAR_STATUS_TYPE;
    badgeType: CalendarBadgeType;
    text: string;
    tooltipText?: string;
    className?: string;
}

const getDefaultCalendarBadge = (): CalendarStatusBadge => ({
    statusType: CALENDAR_STATUS_TYPE.DEFAULT,
    badgeType: 'primary',
    text: c('Calendar status').t`Default`,
});

const getActiveCalendarBadge = (): CalendarStatusBadge => ({
    statusType: CALENDAR_STATUS_TYPE.ACTIVE,
    badgeType: 'success',
    text: c('Calendar status').t`Active`,
});

export const getDisabledCalendarBadge = (): CalendarStatusBadge => ({
    statusType: CALENDAR_STATUS_TYPE.DISABLED,
    badgeType: 'light',
    text: c('Calendar status').t`Disabled`,
});

const getNotSyncedCalendarBadge = ({
    text,
    tooltipText,
}: {
    text: string;
    tooltipText: string;
}): CalendarStatusBadge => ({
    statusType: CALENDAR_STATUS_TYPE.NOT_SYNCED,
    badgeType: 'warning',
    text,
    tooltipText,
});

export const getCalendarStatusBadges = (calendar: VisualCalendar | SubscribedCalendar, defaultCalendarID?: string) => {
    const isDisabled = getIsCalendarDisabled(calendar);
    const isActive = getIsCalendarProbablyActive(calendar);
    const isDefault = calendar.ID === defaultCalendarID;
    const isSubscribed = getIsSubscribedCalendar(calendar);
    const isNotSyncedInfo = getCalendarHasSubscriptionParameters(calendar)
        ? getCalendarIsNotSyncedInfo(calendar)
        : undefined;

    const badges: CalendarStatusBadge[] = [];

    if (isDefault) {
        badges.push(getDefaultCalendarBadge());
    }

    if (isActive) {
        badges.push(getActiveCalendarBadge());
    }

    if (isDisabled) {
        badges.push(getDisabledCalendarBadge());
    }

    if (isSubscribed && isNotSyncedInfo) {
        badges.push(getNotSyncedCalendarBadge({ text: isNotSyncedInfo.label, tooltipText: isNotSyncedInfo.text }));
    }

    return { isDisabled, isActive, isDefault, isSubscribed, isNotSyncedInfo, badges };
};
