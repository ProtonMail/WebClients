import { CYCLE } from '@proton/payments/core/constants';
import type { MultiSubscriptionContext } from '@proton/payments/core/subscription/multi-subscription-context';
import { getSubscriptionsCoveringApp } from '@proton/payments/core/subscription/subscription-for-app';
import { APPS } from '@proton/shared/lib/constants';

const YEARLY_OR_TWO_YEAR_CYCLES: CYCLE[] = [CYCLE.YEARLY, CYCLE.TWO_YEARS];

export const hasMailSubscriptionOnYearlyOrTwoYearCycle = ({
    subscriptions,
    entitlementCatalog,
}: Pick<MultiSubscriptionContext, 'subscriptions' | 'entitlementCatalog'>): boolean => {
    const mailSubscriptions = entitlementCatalog
        ? getSubscriptionsCoveringApp(subscriptions, entitlementCatalog, APPS.PROTONMAIL)
        : subscriptions;

    return mailSubscriptions.some((subscription) => YEARLY_OR_TWO_YEAR_CYCLES.includes(subscription.Cycle));
};
