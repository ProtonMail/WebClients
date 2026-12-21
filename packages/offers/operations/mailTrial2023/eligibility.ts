import { PLANS } from '@proton/payments/core/constants';
import { isTrial } from '@proton/payments/core/subscription/helpers';
import type { Subscription } from '@proton/payments/core/subscription/interface';

export const getMailTrialSubscription = (subscriptions: Subscription[]): Subscription | undefined =>
    subscriptions.find((subscription) => isTrial(subscription, PLANS.MAIL));

export const getIsEligible = ({ subscriptions }: { subscriptions: Subscription[] }) => {
    return getMailTrialSubscription(subscriptions) !== undefined;
};
