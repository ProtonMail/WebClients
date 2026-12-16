import { useEntitlementChecksForOrgAndUser } from '@proton/account/entitlementCatalog/hooks';
import { useOrganization } from '@proton/account/organization/hooks';
import { useUser } from '@proton/account/user/hooks';
import { useUserPermissions } from '@proton/account/userPermissions/hooks';
import { useFlag } from '@proton/unleash/useFlag';

import { isOrganizationOLESEligible, isUserOLESEligible } from './eligibility';
import { isProviderSupported } from './providers';

const useOLESFeatureStatus = () => {
    const [user, userLoading] = useUser();
    const [organization, organizationLoading] = useOrganization();
    const [entitlements, entitlementsLoading] = useEntitlementChecksForOrgAndUser();
    const [{ permissions }, permissionsLoading] = useUserPermissions();
    const clientFlag: boolean = useFlag('OrganizationLevelEasySwitch');

    const featureSupported = isOrganizationOLESEligible({ organization, entitlements });
    const creatingEnabled = featureSupported && Boolean(clientFlag);
    const allowedForUser = isUserOLESEligible({
        user,
        organization,
        entitlements,
        hasOrgMigrationPermission: Boolean(permissions?.['account.easy_switch.update']),
    });
    const loading = userLoading || organizationLoading || entitlementsLoading || permissionsLoading;

    return {
        featureSupported,
        creatingEnabled,
        allowedForUser,
        isProviderEnabled: isProviderSupported,
        loading,
    } as const;
};

export default useOLESFeatureStatus;
