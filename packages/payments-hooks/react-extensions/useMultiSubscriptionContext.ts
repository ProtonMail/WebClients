import type { EntitlementCatalog } from '@proton/payments/core/entitlements/interface';
import type { MaybeFreeSubscription } from '@proton/payments/core/subscription/interface';
import type { MultiSubscriptionContext } from '@proton/payments/core/subscription/multi-subscription-context';

import { useMultiSubscriptionContextWithLoading } from './useMultiSubscriptionContextWithLoading';

export const useMultiSubscriptionContext = (
    subscription?: MaybeFreeSubscription,
    entitlementCatalog?: EntitlementCatalog
): MultiSubscriptionContext => {
    const [context] = useMultiSubscriptionContextWithLoading(subscription, entitlementCatalog);

    return context;
};
