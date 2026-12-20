import { useMemo } from 'react';

import { useEntitlementCatalogWhen } from '@proton/account/entitlementCatalog/hooks';
import { useOrganization } from '@proton/account/organization/hooks';
import { useSubscription } from '@proton/account/subscription/hooks';
import { useUser } from '@proton/account/user/hooks';
import { toSubscriptionList } from '@proton/payments/core/subscription/multi-subscription-context';
import { useFlag } from '@proton/unleash/useFlag';

import { getLumoPlanState } from './lumoPlanState';

/**
 * Loads a signed-in user's Lumo plan (`getLumoPlanState`). `state` is undefined while the user, the subscription or
 * the organization loads.
 */
export const useLumoPlanState = ({ isNativeMobileApp }: { isNativeMobileApp: boolean }) => {
    const [user, isUserLoading] = useUser();
    const [subscription, isSubscriptionLoading] = useSubscription();
    const [organization, isOrganizationLoading] = useOrganization();
    const isLumoPlans2026 = useFlag('LumoPlans2026');
    const lumoMultiSubscriptions = useFlag('LumoMultiSubscriptions');
    // The multi-subscription purchase rules need the entitlement catalog, and only subscribers need those rules.
    const needsEntitlementCatalog = lumoMultiSubscriptions && toSubscriptionList(subscription).length > 0;
    const { entitlementCatalog, isLoading: isCatalogLoading } = useEntitlementCatalogWhen(needsEntitlementCatalog);

    const isLoading = isUserLoading || isSubscriptionLoading || isOrganizationLoading;

    const state = useMemo(() => {
        if (isLoading || !user || !subscription) {
            return undefined;
        }
        return getLumoPlanState({
            user,
            subscription,
            organization,
            isLumoPlans2026,
            lumoMultiSubscriptions,
            entitlementCatalog,
            isOfferLoading: needsEntitlementCatalog && isCatalogLoading,
            isNativeMobileApp,
        });
    }, [
        user,
        subscription,
        organization,
        isLoading,
        isLumoPlans2026,
        lumoMultiSubscriptions,
        needsEntitlementCatalog,
        isCatalogLoading,
        entitlementCatalog,
        isNativeMobileApp,
    ]);

    return { user, state };
};
