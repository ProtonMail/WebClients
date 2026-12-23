import { useMemo } from 'react';

import { useAllSubscriptions } from '@proton/account/allSubscriptions/hooks';
import { isEntitlementCatalogNeededFor } from '@proton/account/entitlementCatalog/helpers';
import { useEntitlementCatalogWhen } from '@proton/account/entitlementCatalog/hooks';
import type { EntitlementCatalog } from '@proton/payments/core/entitlements/interface';
import type { MaybeFreeSubscription } from '@proton/payments/core/subscription/interface';
import {
    type MultiSubscriptionContext,
    createMultiSubscriptionContext,
    toSubscriptionList,
} from '@proton/payments/core/subscription/multi-subscription-context';
import { useFlag } from '@proton/unleash/useFlag';

export const useMultiSubscriptionContextWithLoading = (
    subscription?: MaybeFreeSubscription,
    entitlementCatalog?: EntitlementCatalog
): [MultiSubscriptionContext, boolean] => {
    const lumoMultiSubscriptions = useFlag('LumoMultiSubscriptions');
    const [storeSubscriptions, loadingSubscriptions] = useAllSubscriptions();
    const subscriptions = useMemo(
        () => (subscription === undefined ? storeSubscriptions : toSubscriptionList(subscription)),
        [subscription, storeSubscriptions]
    );
    const { entitlementCatalog: storeEntitlementCatalog, isLoading: loadingCatalog } = useEntitlementCatalogWhen(
        entitlementCatalog === undefined && isEntitlementCatalogNeededFor(subscriptions)
    );
    const accountEntitlementCatalog =
        subscriptions === undefined ? undefined : (entitlementCatalog ?? storeEntitlementCatalog);

    const context = useMemo(
        () =>
            createMultiSubscriptionContext({
                lumoMultiSubscriptions,
                subscriptions: subscriptions ?? [],
                entitlementCatalog: accountEntitlementCatalog,
            }),
        [lumoMultiSubscriptions, subscriptions, accountEntitlementCatalog]
    );

    return [context, (subscription === undefined && loadingSubscriptions) || loadingCatalog];
};
