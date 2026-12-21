import { useAllSubscriptions } from '@proton/account/allSubscriptions/hooks';
import { isEntitlementCatalogNeededFor } from '@proton/account/entitlementCatalog/helpers';
import { useEntitlementCatalogWhen } from '@proton/account/entitlementCatalog/hooks';
import type { EntitlementCatalog } from '@proton/payments/core/entitlements/interface';
import type { MaybeFreeSubscription } from '@proton/payments/core/subscription/interface';
import type { MultiSubscriptionContext } from '@proton/payments/core/subscription/multi-subscription-context';

import { useMultiSubscriptionContext } from './useMultiSubscriptionContext';

export const useMultiSubscriptionContextWithLoading = (
    subscription?: MaybeFreeSubscription,
    entitlementCatalog?: EntitlementCatalog
): [MultiSubscriptionContext, boolean] => {
    const [, loadingSubscriptions] = useAllSubscriptions();
    const multiSubscriptionContext = useMultiSubscriptionContext(subscription, entitlementCatalog);
    const { isLoading: isWaitingForEntitlementCatalog } = useEntitlementCatalogWhen(
        entitlementCatalog === undefined && isEntitlementCatalogNeededFor(multiSubscriptionContext.subscriptions)
    );

    const isWaitingForSubscription = subscription === undefined && loadingSubscriptions;

    return [multiSubscriptionContext, isWaitingForSubscription || isWaitingForEntitlementCatalog];
};
