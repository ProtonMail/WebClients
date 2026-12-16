import { useEligibleTrials } from '@proton/account/eligibleTrials/hooks';
import type { PLANS } from '@proton/payments/core/constants';

/**
 * Plans requiring a credit card are bought outright on the referral signup instead of starting as a trial.
 */
export const useIsVPNPlanWithoutTrialVariant = (plan: PLANS) => {
    const { eligibleTrials } = useEligibleTrials();

    return eligibleTrials.creditCardRequiredPlans.includes(plan);
};
