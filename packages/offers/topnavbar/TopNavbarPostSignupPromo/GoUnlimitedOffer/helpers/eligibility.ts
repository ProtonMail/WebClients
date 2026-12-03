import { CYCLE, PLANS } from '@proton/payments/core/constants';
import type { MultiSubscriptionContext } from '@proton/payments/core/subscription/multi-subscription-context';
import { canPurchasePlan } from '@proton/payments/core/subscription/purchase-eligibility';
import { APPS } from '@proton/shared/lib/constants';
import type { UserModel } from '@proton/shared/lib/interfaces/User';
import type { ProtonConfig } from '@proton/shared/lib/interfaces/config';

import {
    checkAppIsValid,
    checkCycleIsValid,
    checkTimeSubscribedIsValid,
    checksAllPass,
    findSubscriptionWithPlan,
    hasNoScheduledSubscription,
    hasSubscription,
    isWebSubscription,
    noPassLifetime,
    userCanPay,
    userNotDelinquent,
} from '../../common/helpers/eligibilityChecks';
import { POST_SIGNUP_GO_UNLIMITED_ACCOUNT_AGE } from './interface';

interface EligiblityProps {
    user: UserModel;
    multiSubscriptionContext: MultiSubscriptionContext;
    protonConfig: ProtonConfig;
    parentApp?: (typeof APPS)[keyof typeof APPS];
}

export const getIsEligible = ({ user, multiSubscriptionContext, protonConfig, parentApp }: EligiblityProps) => {
    const subscription = findSubscriptionWithPlan([PLANS.MAIL, PLANS.DRIVE], multiSubscriptionContext.subscriptions);

    return checksAllPass(
        hasSubscription(subscription),
        isWebSubscription(subscription),
        hasNoScheduledSubscription(subscription),
        userCanPay(user),
        userNotDelinquent(user),
        noPassLifetime(user),
        checkAppIsValid([APPS.PROTONMAIL, APPS.PROTONCALENDAR, APPS.PROTONDRIVE], protonConfig, parentApp),
        checkCycleIsValid([CYCLE.YEARLY, CYCLE.TWO_YEARS], subscription),
        checkTimeSubscribedIsValid(POST_SIGNUP_GO_UNLIMITED_ACCOUNT_AGE, subscription),
        canPurchasePlan(multiSubscriptionContext, PLANS.BUNDLE, [CYCLE.YEARLY])
    );
};
