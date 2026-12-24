import { createSelector } from '@reduxjs/toolkit';

import { selectOrganizationRoleDetails } from '../organizationRoleDetails';
import { selectPermissionCatalog } from '../permissionCatalog';
import { selectUserPermissions } from '../userPermissions';
import { canAssignRole, getOrgKeyRoleIDs } from './helpers';

/** The roles that need the organization key, or `undefined` until the role details and the catalog are loaded. */
export const selectOrgKeyRoleIDs = createSelector(
    [selectOrganizationRoleDetails, selectPermissionCatalog],
    ({ value: details }, { value: catalog }) => details && catalog && getOrgKeyRoleIDs(details, catalog)
);

/** The roles the current user may assign with admin roles enabled, or `undefined` until the role details are loaded. */
export const selectAssignableRoleIDs = createSelector(
    [selectOrganizationRoleDetails, selectUserPermissions],
    ({ value: details }, { value: userPermissions }) =>
        details &&
        new Set(
            details
                .filter(({ Permissions }) =>
                    canAssignRole({
                        rolePermissions: Permissions,
                        actorPermissions: userPermissions?.Permissions ?? [],
                        isAdminRolesEnabled: true,
                    })
                )
                .map(({ Role }) => Role.OrganizationRoleID)
        )
);
