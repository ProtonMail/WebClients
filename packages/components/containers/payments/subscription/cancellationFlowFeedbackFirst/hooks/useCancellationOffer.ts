import { useEffect, useState } from 'react';

import { usePlans } from '@proton/account/plans/hooks';
import { useUser } from '@proton/account/user/hooks';
import { FeatureCode } from '@proton/features/interface';
import useFeature from '@proton/features/useFeature';
import useLoading from '@proton/hooks/useLoading';
import { useMultiSubscriptionContext } from '@proton/payments-hooks/react-extensions/useMultiSubscriptionContext';
import { usePaymentsApiWithCheckFallback } from '@proton/payments-hooks/react-extensions/usePaymentsApi';
import type { PaymentsCheckoutUI } from '@proton/payments/core/checkout';
import { getCheckoutUi } from '@proton/payments/core/checkout';
import { COUPON_CODES, CYCLE, PLANS } from '@proton/payments/core/constants';
import type { Currency } from '@proton/payments/core/interface';
import { getPrice } from '@proton/payments/core/price-helpers';
import { getPlanName } from '@proton/payments/core/subscription/helpers';
import type { Subscription } from '@proton/payments/core/subscription/interface';
import { getPlansMap } from '@proton/payments/core/subscription/plans-map-wrapper';
import { isDangerouslyAllowedSubscriptionEstimation } from '@proton/payments/core/subscription/purchase-eligibility';

const SUPPORTED_PLANS = new Set([PLANS.MAIL, PLANS.BUNDLE]);

export interface OfferCheckResult {
    offerIsAvailable: boolean;
    isLoading: boolean;
    checkout: PaymentsCheckoutUI | undefined;
    yearlyRenewalPrice: number | undefined;
    planName: PLANS | undefined;
    cycle: CYCLE;
    currency: Currency;
    coupon: string;
}

export const useCancellationOffer = (subscription: Subscription): OfferCheckResult => {
    const multiSubscriptionContext = useMultiSubscriptionContext();
    const [plans] = usePlans();
    const [user] = useUser();
    const { paymentsApi } = usePaymentsApiWithCheckFallback();
    const [isLoading, withIsLoading] = useLoading(true);
    const [offerIsAvailable, setOfferIsAvailable] = useState(false);
    const [checkout, setCheckout] = useState<PaymentsCheckoutUI | undefined>();
    const [yearlyRenewalPrice, setYearlyRenewalPrice] = useState<number | undefined>();
    const { feature, loading } = useFeature(FeatureCode.CanUseFeedbackFirstCancellationOffer);

    const planName = getPlanName(subscription);
    const plansData = plans?.plans;
    const cycle = subscription.Cycle;
    const isYearly = cycle === CYCLE.YEARLY;
    const currency = subscription.Currency;
    const coupon = isYearly ? COUPON_CODES.RENEWANDSAVE12M26 : COUPON_CODES.RENEWANDSAVE1M26;
    const isSupported = !!planName && SUPPORTED_PLANS.has(planName);
    // Buying the discount does not pay an open invoice, so the payment is only held and later released
    const isDelinquent = !!user?.isDelinquent;

    useEffect(() => {
        if (!isSupported || !planName || !plansData || !feature?.Value || loading || isDelinquent) {
            return;
        }

        const planIDs = { [planName]: 1 };

        const isAllowed = isDangerouslyAllowedSubscriptionEstimation(multiSubscriptionContext, {
            planIDs,
            cycle,
            coupon,
        });

        if (!isAllowed) {
            setOfferIsAvailable(false);
            return;
        }

        const fetchOffer = async () => {
            try {
                const result = await paymentsApi.checkSubscription(
                    {
                        Plans: planIDs,
                        CouponCode: coupon,
                        Currency: currency,
                        Cycle: cycle,
                    },
                    { silence: true }
                );

                if (result.error) {
                    setOfferIsAvailable(false);
                    return;
                }

                const plansMap = getPlansMap(plans.plans, currency, false);
                const checkoutResult = getCheckoutUi({
                    planIDs,
                    plansMap,
                    checkResult: result,
                });

                setOfferIsAvailable(true);
                setCheckout(checkoutResult);
                setYearlyRenewalPrice(getPrice(planIDs, CYCLE.YEARLY, plansMap));
            } catch {
                setOfferIsAvailable(false);
            }
        };

        void withIsLoading(fetchOffer);
    }, [planName, cycle, currency, plansData, loading, isDelinquent]);

    return {
        offerIsAvailable: offerIsAvailable && !isDelinquent,
        isLoading,
        checkout,
        yearlyRenewalPrice,
        planName,
        cycle,
        currency,
        coupon,
    };
};
