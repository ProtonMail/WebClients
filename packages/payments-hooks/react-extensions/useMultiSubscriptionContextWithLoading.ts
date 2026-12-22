import { useMemo } from 'react';

import { isEntitlementCatalogNeededFor } from '@proton/account/entitlementCatalog/helpers';
import { useEntitlementCatalogWhen } from '@proton/account/entitlementCatalog/hooks';
import { useSubscription } from '@proton/account/subscription/hooks';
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
    const [storeSubscription, loadingSubscription] = useSubscription();
    const accountSubscription = subscription ?? storeSubscription;
    const { entitlementCatalog: storeEntitlementCatalog, isLoading: loadingCatalog } = useEntitlementCatalogWhen(
        entitlementCatalog === undefined && isEntitlementCatalogNeededFor(toSubscriptionList(accountSubscription))
    );
    const accountEntitlementCatalog =
        accountSubscription === undefined ? undefined : (entitlementCatalog ?? storeEntitlementCatalog);

    const context = useMemo(
        () =>
            createMultiSubscriptionContext({
                lumoMultiSubscriptions,
                subscription: accountSubscription,
                entitlementCatalog: accountEntitlementCatalog,
            }),
        [lumoMultiSubscriptions, accountSubscription, accountEntitlementCatalog]
    );

    return [context, (subscription === undefined && loadingSubscription) || loadingCatalog];
};
