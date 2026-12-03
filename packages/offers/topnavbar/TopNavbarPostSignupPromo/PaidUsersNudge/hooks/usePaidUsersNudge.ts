import { useAllSubscriptions } from '@proton/account/allSubscriptions/hooks';
import useFeature from '@proton/features/useFeature';
import { domIsBusy } from '@proton/shared/lib/busy/busy';

import { findSubscriptionWithPlan } from '../../common/helpers/eligibilityChecks';
import type { OfferHookReturnValue } from '../../common/helpers/interface';
import type { SupportedPlans } from '../helpers/interface';
import { shouldOpenReminder } from '../helpers/paidUserNudgeHelper';
import { paidConfig } from '../monthlyPaidUserNudgeConfig';
import { useMonthlyUpsellEligibility } from './useMonthlyUpsellEligibility';

interface Props {
    plan: SupportedPlans;
}

export const usePaidUsersNudge = ({ plan }: Props): OfferHookReturnValue => {
    const [subscriptions = [], subscriptionsLoading] = useAllSubscriptions();
    const subscription = findSubscriptionWithPlan([paidConfig[plan].currentPlan], subscriptions);

    const { feature } = useFeature<number>(paidConfig[plan].offerTimestampFlag);

    const isEligible = useMonthlyUpsellEligibility({
        eligiblePlan: paidConfig[plan].currentPlan,
        allowedApps: paidConfig[plan].allowedApps,
        offerDisabledFlag: paidConfig[plan].offerDisabledFlag,
        offerTimestampFlag: paidConfig[plan].offerTimestampFlag,
    });

    if (!subscription) {
        return {
            isEligible: false,
            isLoading: false,
            openSpotlight: false,
        };
    }

    const shouldShowReminder = shouldOpenReminder(subscription.CreateTime, feature?.Value ?? 0);
    const isDomBusy = domIsBusy();

    return {
        isEligible,
        isLoading: subscriptionsLoading,
        openSpotlight: !isDomBusy && shouldShowReminder,
    };
};
