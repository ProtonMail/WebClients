import { useAllSubscriptions } from '@proton/account/allSubscriptions/hooks';
import { useConfig } from '@proton/app-context/useConfig';
import type { FeatureCode } from '@proton/features/interface';
import useFeature from '@proton/features/useFeature';
import { CYCLE, type PLANS } from '@proton/payments/core/constants';
import { hasMigrationDiscount, isManagedExternally } from '@proton/payments/core/subscription/helpers';
import { getAppFromPathnameSafe } from '@proton/shared/lib/apps/slugHelper';
import { APPS } from '@proton/shared/lib/constants';
import type { FeatureFlag } from '@proton/unleash/Flags';
import { useFlag } from '@proton/unleash/useFlag';

import { findSubscriptionWithPlan } from '../../common/helpers/eligibilityChecks';
import { HIDE_OFFER } from '../helpers/interface';
import { getSubscriptionAge, isInWindow } from '../helpers/paidUserNudgeHelper';

interface Props {
    eligiblePlan: PLANS;
    allowedApps: Set<string>;
    offerDisabledFlag: FeatureFlag;
    offerTimestampFlag: FeatureCode;
}

export const useMonthlyUpsellEligibility = ({
    eligiblePlan,
    allowedApps,
    offerDisabledFlag,
    offerTimestampFlag,
}: Props): boolean => {
    const config = useConfig();
    const [subscriptions = []] = useAllSubscriptions();
    const subscription = findSubscriptionWithPlan([eligiblePlan], subscriptions);
    const isNudgeDisabled = useFlag(offerDisabledFlag);

    const { feature } = useFeature<number>(offerTimestampFlag);

    if (feature?.Value === HIDE_OFFER || isNudgeDisabled || !subscription) {
        return false;
    }

    const parentApp = getAppFromPathnameSafe(window.location.pathname);

    const isValidApp =
        allowedApps.has(config?.APP_NAME) ||
        (config?.APP_NAME === APPS.PROTONACCOUNT && allowedApps.has(parentApp ?? ''));

    const isMonthlyBilled = subscription.Cycle === CYCLE.MONTHLY;
    const isNextSubscriptionYearly = subscription.UpcomingSubscription?.Cycle === CYCLE.YEARLY;

    const isMigratedUser = hasMigrationDiscount(subscription);

    const isWebSubscription = !isManagedExternally(subscription);
    const isInEligbilityWindow = isInWindow(getSubscriptionAge(subscription));

    return (
        isValidApp &&
        isMonthlyBilled &&
        isInEligbilityWindow &&
        isWebSubscription &&
        !isMigratedUser &&
        !isNextSubscriptionYearly
    );
};
