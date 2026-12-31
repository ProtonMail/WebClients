import { isAdmin } from '@proton/shared/lib/user/helpers';

import { useEntitlementChecksForOrgAndUser } from '../entitlementCatalog/hooks';
import { useUser } from './hooks';

export const useIsB2BAdmin = () => {
    const [user] = useUser();
    const [entitlements] = useEntitlementChecksForOrgAndUser();
    return isAdmin(user) && entitlements.isB2B;
};
