import { useMemo } from 'react';

import { useAllSubscriptions } from '@proton/account/allSubscriptions/hooks';
import { useEntitlementCatalogForSubscriptions } from '@proton/account/entitlementCatalog/hooks';
import { useConfig } from '@proton/app-context/useConfig';
import { FeatureCode } from '@proton/features/interface';
import useFeatures from '@proton/features/useFeatures';

import {
    getSubscriptionToRemindAbout,
    markSubscriptionRemindersAsSeen,
    markUserRemindersAsSeen,
} from './cancellationReminderHelper';

export const useCancellationReminder = () => {
    const [subscriptions, loadingSubscriptions] = useAllSubscriptions();
    const { entitlementCatalog, isLoading: loadingEntitlementCatalog } = useEntitlementCatalogForSubscriptions();
    const { APP_NAME } = useConfig();
    const {
        featuresFlags: [userRemindersFeature, subscriptionRemindersFeature],
    } = useFeatures([FeatureCode.AutoDowngradeReminder, FeatureCode.AutoDowngradeReminderPerSubscription]);

    const userReminders = userRemindersFeature.feature?.Value;
    const subscriptionReminders = subscriptionRemindersFeature.feature?.Value;

    const subscriptionToRemindAbout = useMemo(
        () =>
            getSubscriptionToRemindAbout({
                subscriptions: subscriptions ?? [],
                entitlementCatalog,
                appName: APP_NAME,
                userReminders,
                subscriptionReminders,
            }),
        [subscriptions, entitlementCatalog, APP_NAME, userReminders, subscriptionReminders]
    );

    const markAsSeen = () => {
        if (!subscriptionToRemindAbout) {
            return;
        }

        const seenUserReminders = markUserRemindersAsSeen(userReminders);
        if (seenUserReminders) {
            void userRemindersFeature.update(seenUserReminders);
        }

        const seenSubscriptionReminders = markSubscriptionRemindersAsSeen(
            subscriptionReminders,
            subscriptionToRemindAbout
        );
        if (seenSubscriptionReminders) {
            void subscriptionRemindersFeature.update(seenSubscriptionReminders);
        }
    };

    const loading =
        loadingSubscriptions ||
        loadingEntitlementCatalog ||
        !!userRemindersFeature.loading ||
        !!subscriptionRemindersFeature.loading;

    return { subscriptionToRemindAbout, loading, markAsSeen };
};
