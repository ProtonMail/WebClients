import { useMemo } from 'react';

import { useAllSubscriptions } from '@proton/account/allSubscriptions/hooks';
import { useEntitlementCatalogForSubscriptions } from '@proton/account/entitlementCatalog/hooks';
import { useConfig } from '@proton/app-context/useConfig';
import type { Subscription } from '@proton/payments/core/subscription/interface';
import { getSettingsApp, getSubscriptionForApp } from '@proton/payments/core/subscription/subscription-for-app';
import type { APP_NAMES } from '@proton/shared/lib/constants';

export const useSubscriptionForApp = (app?: APP_NAMES): [Subscription | undefined, boolean] => {
    const [allSubscriptions, loadingAllSubscriptions] = useAllSubscriptions();
    const { entitlementCatalog, isLoading: loadingEntitlementCatalog } = useEntitlementCatalogForSubscriptions();
    const { APP_NAME } = useConfig();
    const appName = app ?? getSettingsApp(APP_NAME, window.location.pathname);

    const subscription = useMemo(
        () => getSubscriptionForApp(allSubscriptions ?? [], entitlementCatalog, appName),
        [allSubscriptions, entitlementCatalog, appName]
    );

    return [subscription, loadingAllSubscriptions || loadingEntitlementCatalog];
};
