import { usePlans } from '@proton/account/plans/hooks';
import { usePreferredPlansMap } from '@proton/payments-hooks/ui/hooks/usePreferredPlansMap';
import { CYCLE, PLANS } from '@proton/payments/core/constants';
import type { Currency } from '@proton/payments/core/interface';
import { getSimplePriceString } from '@proton/payments/core/price-format';
import { getPricePerCycle } from '@proton/payments/core/price-helpers';
import { FREE_PLAN } from '@proton/payments/core/subscription/freePlans';
import type { Plan } from '@proton/shared/lib/payments/plan/interface';

export interface FreeTrialPlan {
    currency: Currency;
    /** Already formatted in the currency the user would be billed in. */
    todayPrice: string;
    /** Undefined while the plans are loading or when the plan is not available. */
    monthlyPrice: string | undefined;
    plusStorageBytes: number | undefined;
    plusAddresses: number | undefined;
    freeStorageBytes: number;
}

/**
 * What the free trial shows about the plan: the prices in the currency the user would be billed in,
 * and the limits of the free plan and of the trial plan. The trial is for Mail Plus.
 * Everything comes from the plans data, so it follows the backend when the plans change.
 */
export const useFreeTrialPlan = (): FreeTrialPlan => {
    const { plansMap, preferredCurrency } = usePreferredPlansMap();
    const [plansData] = usePlans();

    // The plans map type has no undefined, but the plan is missing until the plans are loaded
    const plan: Plan | undefined = plansMap[PLANS.MAIL];
    const freePlan = plansData?.freePlan ?? FREE_PLAN;
    const monthlyPrice = getPricePerCycle(plan, CYCLE.MONTHLY);

    return {
        currency: preferredCurrency,
        todayPrice: getSimplePriceString(preferredCurrency, 0),
        monthlyPrice: monthlyPrice === undefined ? undefined : getSimplePriceString(preferredCurrency, monthlyPrice),
        plusStorageBytes: plan?.MaxSpace,
        plusAddresses: plan?.MaxAddresses,
        freeStorageBytes: freePlan.MaxBaseSpace,
    };
};
