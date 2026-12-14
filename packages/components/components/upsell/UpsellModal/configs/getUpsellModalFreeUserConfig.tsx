import { COUPON_CODES, PLANS } from '@proton/payments/core/constants';

import { getUpsellModalOneDollarOfferConfig } from '../helpers/getUpsellModalOneDollarOfferConfig';
import type { UpsellModalConfigCase } from '../interface';

export const getUpsellModalFreeUserConfig: UpsellModalConfigCase = async (props) => {
    const { currency, paymentsApi, plans, hasHadSubscription } = props;

    return getUpsellModalOneDollarOfferConfig({
        currency,
        paymentsApi,
        plans,
        planIDs: { [PLANS.MAIL]: 1 },
        // The 1$ promo is an intro offer, so it can only be redeemed by users who never subscribed before
        coupon: hasHadSubscription ? undefined : COUPON_CODES.TRYMAILPLUS0724,
    });
};
