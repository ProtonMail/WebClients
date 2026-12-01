import type { MultiSubscriptionContext } from '@proton/payments/core/subscription/multi-subscription-context';
import { isSubscriptionCheckForbidden } from '@proton/payments/core/subscription/purchase-eligibility';

import type { OfferConfig } from '../interface';

export const isSubscriptionCheckAllowed = (
    multiSubscriptionContext: MultiSubscriptionContext,
    offerConfig: OfferConfig
) => {
    return offerConfig.deals.some(
        (deal) =>
            !isSubscriptionCheckForbidden(multiSubscriptionContext, {
                planIDs: deal.planIDs,
                cycle: deal.cycle,
                coupon: deal.couponCode,
            })
    );
};
