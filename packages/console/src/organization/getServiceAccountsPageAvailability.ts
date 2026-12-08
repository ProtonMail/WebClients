import type { EntitlementChecksForOrgAndUser } from '@proton/payments/core/entitlements/interface';
import { hasOrganizationSetup, hasOrganizationSetupWithKeys } from '@proton/shared/lib/helpers/organization';
import type { OrganizationExtended } from '@proton/shared/lib/interfaces/Organization';
import type { OrgPermissions } from '@proton/shared/lib/interfaces/UserPermission';

// The condition under which Account and Console show the Service accounts page.
export const getServiceAccountsPageAvailability = ({
    organization,
    entitlements,
    permissions,
    isServiceAccountsEnabled,
}: {
    organization: OrganizationExtended | undefined;
    entitlements: Pick<EntitlementChecksForOrgAndUser, 'hasServiceAccounts'>;
    permissions: Pick<OrgPermissions, 'account.service_account.read'>;
    isServiceAccountsEnabled: boolean;
}) => {
    const isOrgConfigured = hasOrganizationSetupWithKeys(organization) || hasOrganizationSetup(organization);

    return {
        serviceAccounts:
            isServiceAccountsEnabled &&
            isOrgConfigured &&
            entitlements.hasServiceAccounts &&
            !!permissions['account.service_account.read'],
    };
};
