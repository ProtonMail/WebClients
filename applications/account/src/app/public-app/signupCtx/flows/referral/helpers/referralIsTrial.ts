import type { EligibleTrials } from '@proton/account/eligibleTrials';
import type { PLANS } from '@proton/payments/core/constants';
import type { PlanIDs } from '@proton/payments/core/interface';
import { getPlanNameFromIDs } from '@proton/shared/lib/payments/plan/helpers';

/**
 * Whether the referral signup will create the plan as a trial.
 *
 * Plans the API marks as requiring a credit card are bought outright instead of starting as a trial.
 */
export const getReferralIsTrialForPlan = ({
    plan,
    eligibleTrials,
}: {
    plan: PLANS;
    eligibleTrials: EligibleTrials;
}) => {
    return eligibleTrials.trialPlans.includes(plan) && !eligibleTrials.creditCardRequiredPlans.includes(plan);
};

/**
 * Same answer as {@link getReferralIsTrialForPlan}, for the plan IDs the payments context reports events with.
 */
export const getReferralIsTrial = ({
    planIDs,
    eligibleTrials,
}: {
    planIDs: PlanIDs;
    eligibleTrials: EligibleTrials;
}) => {
    const plan = getPlanNameFromIDs(planIDs);
    if (!plan) {
        return false;
    }

    return getReferralIsTrialForPlan({ plan, eligibleTrials });
};
