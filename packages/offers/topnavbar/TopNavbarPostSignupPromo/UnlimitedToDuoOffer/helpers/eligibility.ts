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
import { MINIMUM_DAYS_SUBSCRIBED_TO_UNLIMITED } from './interface';

interface EligibilityProps {
    user: UserModel;
    multiSubscriptionContext: MultiSubscriptionContext;
    protonConfig: ProtonConfig;
    parentApp?: (typeof APPS)[keyof typeof APPS];
}

export const getIsEligible = ({ user, multiSubscriptionContext, protonConfig, parentApp }: EligibilityProps) => {
    const subscription = findSubscriptionWithPlan([PLANS.BUNDLE], multiSubscriptionContext.subscriptions);

    return checksAllPass(
        userCanPay(user),
        userNotDelinquent(user),
        noPassLifetime(user),
        hasSubscription(subscription),
        isWebSubscription(subscription),
        hasNoScheduledSubscription(subscription),
        checkAppIsValid([APPS.PROTONMAIL, APPS.PROTONDRIVE], protonConfig, parentApp),
        checkCycleIsValid([CYCLE.YEARLY, CYCLE.TWO_YEARS], subscription),
        checkTimeSubscribedIsValid(MINIMUM_DAYS_SUBSCRIBED_TO_UNLIMITED, subscription),
        canPurchasePlan(multiSubscriptionContext, PLANS.DUO, [CYCLE.YEARLY])
    );
};
