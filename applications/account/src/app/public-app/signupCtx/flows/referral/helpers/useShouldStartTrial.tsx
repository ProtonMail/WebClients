import { useEligibleTrials } from '@proton/account/eligibleTrials/hooks';
import type { PLANS } from '@proton/payments/core/constants';

import { getReferralIsTrialForPlan } from './referralIsTrial';

export const useShouldStartTrial = (plan: PLANS) => {
    const { eligibleTrials } = useEligibleTrials();

    return getReferralIsTrialForPlan({ plan, eligibleTrials });
};
