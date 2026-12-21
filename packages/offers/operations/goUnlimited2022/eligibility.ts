import { fromUnixTime, isBefore, subDays } from 'date-fns';

import { CYCLE, PLANS } from '@proton/payments/core/constants';
import { getPlan, isTrial } from '@proton/payments/core/subscription/helpers';
import type { Subscription } from '@proton/payments/core/subscription/interface';
import type { MultiSubscriptionContext } from '@proton/payments/core/subscription/multi-subscription-context';
import { canModify } from '@proton/payments/core/subscription/purchase-eligibility';
import { APPS } from '@proton/shared/lib/constants';
import type { UserModel } from '@proton/shared/lib/interfaces/User';
import type { ProtonConfig } from '@proton/shared/lib/interfaces/config';

import { isSubscriptionCheckAllowed } from '../../helpers/isSubscriptionCheckAllowed';
import type { OfferConfig } from '../../interface';

interface Props {
    user: UserModel;
    multiSubscriptionContext: MultiSubscriptionContext;
    protonConfig: ProtonConfig;
    offerConfig: OfferConfig;
}

const isOlderThanAWeek = (subscription: Subscription) =>
    !!subscription.CreateTime && isBefore(fromUnixTime(subscription.CreateTime), subDays(new Date(), 7));

const isOfferedForSubscription = (subscription: Subscription) => {
    if (isTrial(subscription) || !isOlderThanAWeek(subscription)) {
        return false;
    }

    const planName = getPlan(subscription)?.Name;

    if (planName === PLANS.MAIL) {
        return subscription.Cycle !== CYCLE.MONTHLY;
    }

    return planName === PLANS.VPN || planName === PLANS.VPN2024;
};

export const getIsEligible = ({ user, multiSubscriptionContext, protonConfig, offerConfig }: Props) => {
    const isValidApp = protonConfig?.APP_NAME === APPS.PROTONMAIL || protonConfig?.APP_NAME === APPS.PROTONACCOUNT;

    return (
        user.canPay &&
        isValidApp &&
        !user.isDelinquent &&
        canModify(multiSubscriptionContext) &&
        multiSubscriptionContext.subscriptions.some(isOfferedForSubscription) &&
        isSubscriptionCheckAllowed(multiSubscriptionContext, offerConfig)
    );
};
