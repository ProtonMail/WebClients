import { usePreferredPlansMap } from '@proton/payments-hooks/ui/hooks/usePreferredPlansMap';
import { CYCLE, PLANS } from '@proton/payments/core/constants';
import type { Currency } from '@proton/payments/core/interface';
import { getSimplePriceString } from '@proton/payments/core/price-format';
import { getPricePerCycle } from '@proton/payments/core/price-helpers';
import type { Plan } from '@proton/shared/lib/payments/plan/interface';

interface FreeTrialPlan {
    currency: Currency;
    /** Already formatted in the currency the user would be billed in. */
    todayPrice: string;
    /** Undefined while the plans are loading or when the plan is not available. */
    monthlyPrice: string | undefined;
}

/**
 * Mail Plus trial prices in the currency the user would be billed in.
 */
export const useFreeTrialPlan = (): FreeTrialPlan => {
    const { plansMap, preferredCurrency } = usePreferredPlansMap();
    // The plans map type has no undefined, but the plan is missing until the plans are loaded
    const plan: Plan | undefined = plansMap[PLANS.MAIL];
    const monthlyPrice = getPricePerCycle(plan, CYCLE.MONTHLY);

    return {
        currency: preferredCurrency,
        todayPrice: getSimplePriceString(preferredCurrency, 0),
        monthlyPrice: monthlyPrice === undefined ? undefined : getSimplePriceString(preferredCurrency, monthlyPrice),
    };
};
