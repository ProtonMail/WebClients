import { getEntitlementsPerSubscription } from '../entitlements/entitlement-grants';
import { EntitlementName } from '../entitlements/entitlement-names';
import { hasGrantedEntitlement } from '../entitlements/helpers';
import type { EntitlementCatalog } from '../entitlements/interface';
import type { Subscription } from './interface';

export const getBusinessSubscription = (
    subscriptions: Subscription[],
    entitlementCatalog: EntitlementCatalog | undefined
): Subscription | undefined =>
    subscriptions.find((subscription) =>
        hasGrantedEntitlement(
            getEntitlementsPerSubscription(entitlementCatalog, subscription),
            EntitlementName.Business
        )
    );
