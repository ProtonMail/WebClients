import type { EntitlementCatalog } from '@proton/payments/core/entitlements/interface';
import { getSoonestEndingSubscription, isTrial, subscriptionExpires } from '@proton/payments/core/subscription/helpers';
import type { Subscription } from '@proton/payments/core/subscription/interface';
import { getSubscriptionsCoveringApp } from '@proton/payments/core/subscription/subscription-for-app';
import type { APP_NAMES } from '@proton/shared/lib/constants';

type ReminderFlag = Record<string, number>;
type SubscriptionReminderFlag = Record<string, ReminderFlag>;

const showReminder = 1 as const;
const reminderShowed = 2 as const;

export const markRemindersAsSeen = (feature: ReminderFlag): ReminderFlag => {
    return Object.entries(feature).reduce((newFeature, [key, value]) => {
        newFeature[key] = value === showReminder ? reminderShowed : value;
        return newFeature;
    }, {} as ReminderFlag);
};

export const shouldDisplayReminder = (feature: ReminderFlag): boolean => {
    return Object.values(feature).some((value) => value === showReminder);
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

const hasDueReminder = (reminders: unknown): reminders is ReminderFlag =>
    isRecord(reminders) && shouldDisplayReminder(reminders as ReminderFlag);

const getRemindersOfSubscription = (subscriptionReminders: unknown, subscription: Subscription): unknown =>
    isRecord(subscriptionReminders) ? subscriptionReminders[subscription.ID] : undefined;

const isCancelledPaidSubscription = (subscription: Subscription): boolean =>
    !isTrial(subscription) && subscriptionExpires(subscription).renewDisabled;

export const getSubscriptionToRemindAbout = ({
    subscriptions,
    entitlementCatalog,
    appName,
    userReminders,
    subscriptionReminders,
}: {
    subscriptions: Subscription[];
    entitlementCatalog: EntitlementCatalog | undefined;
    appName: APP_NAMES;
    userReminders: unknown;
    subscriptionReminders: unknown;
}): Subscription | undefined => {
    const cancelledSubscriptions = getSubscriptionsCoveringApp(subscriptions, entitlementCatalog, appName).filter(
        isCancelledPaidSubscription
    );

    const subscriptionWithDueReminder = getSoonestEndingSubscription(cancelledSubscriptions, (subscription) =>
        hasDueReminder(getRemindersOfSubscription(subscriptionReminders, subscription))
    );
    if (subscriptionWithDueReminder) {
        return subscriptionWithDueReminder;
    }

    // Transition: the per-user AutoDowngradeReminder flag can't name a subscription, so it is only trusted for users
    // with a single subscription. Remove this fallback two months after the backend writes
    // AutoDowngradeReminderPerSubscription in production (P2-3238).
    const [onlySubscription] = subscriptions;
    const isOnlySubscriptionReminded =
        subscriptions.length === 1 &&
        cancelledSubscriptions.includes(onlySubscription) &&
        hasDueReminder(userReminders);

    return isOnlySubscriptionReminded ? onlySubscription : undefined;
};

export const markUserRemindersAsSeen = (userReminders: unknown): ReminderFlag | undefined =>
    hasDueReminder(userReminders) ? markRemindersAsSeen(userReminders) : undefined;

export const markSubscriptionRemindersAsSeen = (
    subscriptionReminders: unknown,
    subscription: Subscription
): SubscriptionReminderFlag | undefined => {
    const reminders = getRemindersOfSubscription(subscriptionReminders, subscription);
    if (!isRecord(subscriptionReminders) || !hasDueReminder(reminders)) {
        return undefined;
    }

    return {
        ...(subscriptionReminders as SubscriptionReminderFlag),
        [subscription.ID]: markRemindersAsSeen(reminders),
    };
};
