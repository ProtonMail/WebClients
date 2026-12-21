import { useEffect, useState } from 'react';

import { useSilentApi } from '@proton/app-context/useSilentApi';
import { getPaymentMethodStatus, queryPlans } from '@proton/payments/core/api/api';
import { CYCLE } from '@proton/payments/core/constants';
import { getPreferredCurrency } from '@proton/payments/core/currencies';
import type { Currency } from '@proton/payments/core/interface';
import { noSubscriptionContext } from '@proton/payments/core/subscription/multi-subscription-context';
import { getPlanByName } from '@proton/payments/core/subscription/plans-map-wrapper';
import type { Plan } from '@proton/shared/lib/payments/plan/interface';

import type { PlanOffer } from '../components/PlanCards';
import type { PlanPair } from '../lib/planPairs';
import { PLAN_PAIRS } from '../lib/planPairs';

/** Prices stay unavailable in this currency when the country's can't be loaded. */
const FALLBACK_CURRENCY: Currency = 'EUR';

const getUnpricedOffers = (pair: PlanPair): PlanOffer[] => PLAN_PAIRS[pair].map((name) => ({ name }));

interface GuestPlanOffers {
    isLoading: boolean;
    offers: PlanOffer[];
    currency: Currency;
}

/**
 * A pair of plans with their prices for a visitor, in the currency of their country: neither the plans nor the
 * payment status need a session. When they can't be loaded, the plans are still offered without prices.
 */
export const useGuestPlanOffers = (pair: PlanPair): GuestPlanOffers => {
    const api = useSilentApi();
    const [state, setState] = useState<GuestPlanOffers>({
        isLoading: true,
        offers: getUnpricedOffers(pair),
        currency: FALLBACK_CURRENCY,
    });

    useEffect(() => {
        let isCurrent = true;
        const load = async (): Promise<GuestPlanOffers> => {
            const paymentStatus = await getPaymentMethodStatus(api);
            const currency = getPreferredCurrency({ paymentStatus, multiSubscriptionContext: noSubscriptionContext });
            const { Plans: plans } = await api<{ Plans: Plan[] }>(queryPlans({ Currency: currency }));
            const offers = PLAN_PAIRS[pair].map((name) => ({
                name,
                plan: getPlanByName(plans, name, currency, CYCLE.YEARLY, true),
            }));
            return { isLoading: false, offers, currency };
        };
        load()
            .catch(() => ({ isLoading: false, offers: getUnpricedOffers(pair), currency: FALLBACK_CURRENCY }))
            .then((loaded) => {
                if (isCurrent) {
                    setState(loaded);
                }
            });
        return () => {
            isCurrent = false;
        };
    }, [api, pair]);

    return state;
};
