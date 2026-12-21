import { PLANS } from '@proton/payments/core/constants';
import type { MultiSubscriptionContext } from '@proton/payments/core/subscription/multi-subscription-context';
import { canModify } from '@proton/payments/core/subscription/purchase-eligibility';
import { getAppFromPathnameSafe } from '@proton/shared/lib/apps/slugHelper';
import { APPS } from '@proton/shared/lib/constants';
import type { UserModel } from '@proton/shared/lib/interfaces/User';
import type { ProtonConfig } from '@proton/shared/lib/interfaces/config';

import { isSubscriptionCheckAllowed } from '../../helpers/isSubscriptionCheckAllowed';
import type { OfferConfig } from '../../interface';
import { findSubscriptionWithPlan } from '../../topnavbar/TopNavbarPostSignupPromo/common/helpers/eligibilityChecks';

interface Props {
    multiSubscriptionContext: MultiSubscriptionContext;
    user: UserModel;
    protonConfig: ProtonConfig;
    offerConfig: OfferConfig;
}

export const getIsEligible = ({ multiSubscriptionContext, user, protonConfig, offerConfig }: Props): boolean => {
    const parentApp = getAppFromPathnameSafe(window.location.pathname);
    const hasValidApp = protonConfig.APP_NAME === APPS.PROTONACCOUNT && parentApp === APPS.PROTONPASS;

    const { canPay, isDelinquent, isFree } = user;
    const notDelinquent = !isDelinquent;
    const canModifySubscription = canModify(multiSubscriptionContext);
    const cohortPass2023 = findSubscriptionWithPlan([PLANS.PASS], multiSubscriptionContext.subscriptions) !== undefined;

    return (
        hasValidApp &&
        canPay &&
        notDelinquent &&
        canModifySubscription &&
        (isFree || cohortPass2023) &&
        isSubscriptionCheckAllowed(multiSubscriptionContext, offerConfig)
    );
};
