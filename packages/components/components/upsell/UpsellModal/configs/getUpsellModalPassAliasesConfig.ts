import { COUPON_CODES, PLANS } from '@proton/payments/core/constants';
import { hasPassLifetime } from '@proton/shared/lib/user/helpers';

import { getUpsellModalOneDollarOfferConfig } from '../helpers/getUpsellModalOneDollarOfferConfig';
import type { UpsellModalConfigCase } from '../interface';

export const getUpsellModalPassAliasesConfig: UpsellModalConfigCase = async (props) => {
    const { currency, paymentsApi, plans, hasHadSubscription, user } = props;

    // Intro offer, matching the backend's no payment history rule for DEGOOGLE (no past subscription, no Pass Lifetime)
    const isEligibleForOneDollarOffer = !hasHadSubscription && !hasPassLifetime(user);

    return getUpsellModalOneDollarOfferConfig({
        currency,
        paymentsApi,
        plans,
        planIDs: { [PLANS.BUNDLE]: 1 },
        // DEGOOGLE takes 11.99 off Unlimited's 12.99 monthly price in main currencies, matching the hardcoded 1.00
        coupon: isEligibleForOneDollarOffer ? COUPON_CODES.DEGOOGLE : undefined,
    });
};
