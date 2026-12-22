import { hasOrganizationSetup, hasOrganizationSetupWithKeys } from '@proton/shared/lib/helpers/organization';
import type { Organization } from '@proton/shared/lib/interfaces/Organization';
import type { OrgPermissions } from '@proton/shared/lib/interfaces/UserPermission';

// The condition under which Account, VPN settings and Console show the Admin roles page.
export const getAdminRolesPageAvailability = ({
    organization,
    permissions,
    isAdminRolesUIShown,
    isCustomAdminRolesEnabled,
}: {
    organization: Pick<Organization, 'RequiresKey' | 'HasKeys' | 'Name'> | undefined;
    // The backend still checks `account.user.read` on the roles endpoints; `account.role.read` is the permission meant
    // for it, and only the Organization Admin holds it for now.
    permissions: Pick<OrgPermissions, 'account.role.read'>;
    // `useAdminRolesUI()` is not `Hidden`. `Disabled` (no admin roles entitlement) still shows the page while roles
    // other than Owner are assigned in the organization, for example after a downgrade.
    isAdminRolesUIShown: boolean;
    isCustomAdminRolesEnabled: boolean;
}) => {
    const isOrgConfigured = hasOrganizationSetupWithKeys(organization) || hasOrganizationSetup(organization);

    return {
        adminRoles:
            isCustomAdminRolesEnabled && isOrgConfigured && isAdminRolesUIShown && !!permissions['account.role.read'],
    };
};
