import type { OrgPermissions } from '@proton/shared/lib/interfaces/UserPermission';

// The condition under which Account and VPN settings show the Admin roles page.
export const getAdminRolesPageAvailability = ({
    permissions,
    isAdminRolesUIShown,
    isCustomAdminRolesEnabled,
}: {
    // The backend still checks `account.user.read` on the roles endpoints; `account.role.read` is the permission meant
    // for it, and only the Organization Admin holds it for now.
    permissions: Pick<OrgPermissions, 'account.role.read'>;
    // `useAdminRolesUI()` is not `Hidden`. `Disabled` counts too: after a downgrade, roles keep applying and stay
    // visible, only changing them is locked.
    isAdminRolesUIShown: boolean;
    isCustomAdminRolesEnabled: boolean;
}) => ({
    adminRoles: isCustomAdminRolesEnabled && isAdminRolesUIShown && !!permissions['account.role.read'],
});
