import { useEntitlementChecksForOrgAndUser } from '@proton/account/entitlementCatalog/hooks';
import type { APP_NAMES } from '@proton/shared/lib/constants';
import { APPS } from '@proton/shared/lib/constants';

export const useShowGenericDashboard = (appName: APP_NAMES) => {
    const [entitlements] = useEntitlementChecksForOrgAndUser();
    return appName === APPS.PROTONACCOUNT && !entitlements.isB2B;
};
