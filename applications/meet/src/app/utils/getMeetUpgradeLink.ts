import { getCheckoutPath } from '@proton/payments/core/checkout';
import { PLANS } from '@proton/payments/core/constants';

export const getMeetUpgradeLink = (hasSubscriptionWithoutMeet: boolean) => {
    return getCheckoutPath(
        hasSubscriptionWithoutMeet
            ? {
                  totalMeet: 1,
              }
            : {
                  plan: PLANS.MEET_BUSINESS,
              }
    );
};
