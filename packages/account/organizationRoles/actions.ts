import type { ThunkAction, UnknownAction } from '@reduxjs/toolkit';

import type { ProtonThunkArguments } from '@proton/redux-shared-store-types/interface';
import { CacheType } from '@proton/redux-utilities/interface';
import type { OrganizationRole, OrganizationRoleDetail } from '@proton/shared/lib/interfaces/OrganizationRole';

import { type OrganizationRoleDetailsState, organizationRoleDetailsThunk } from '../organizationRoleDetails';
import { type PermissionCatalogState, permissionCatalogThunk } from '../permissionCatalog';
import { getOrgKeyRoleIDs, isOrgKeyRequired } from './helpers';

export type OrgKeyRolesState = OrganizationRoleDetailsState & PermissionCatalogState;

/** Whether any of the roles needs the organization key, by its permissions like the API. Throws rather than guess. */
export const getRolesRequireOrgKey = (
    roles: OrganizationRole[]
): ThunkAction<Promise<boolean>, OrgKeyRolesState, ProtonThunkArguments, UnknownAction> => {
    return async (dispatch, _, extra) => {
        if (!roles.length) {
            return false;
        }
        // TODO: remove with CustomAdminRoles, which gates the catalog and role details
        if (!extra.unleashClient?.isEnabled('CustomAdminRoles')) {
            return roles.some(isOrgKeyRequired);
        }

        const [cachedDetails, catalog] = await Promise.all([
            dispatch(organizationRoleDetailsThunk()),
            dispatch(permissionCatalogThunk()),
        ]);
        const hasEveryRole = (details: OrganizationRoleDetail[]) => {
            const loadedIDs = new Set(details.map(({ Role }) => Role.OrganizationRoleID));
            return roles.every(({ OrganizationRoleID }) => loadedIDs.has(OrganizationRoleID));
        };
        // Another admin may have created a role since the details were loaded
        const details = hasEveryRole(cachedDetails)
            ? cachedDetails
            : await dispatch(organizationRoleDetailsThunk({ cache: CacheType.None }));
        if (!hasEveryRole(details)) {
            throw new Error("Admin roles couldn't be loaded. Try again later.");
        }

        const orgKeyRoleIDs = getOrgKeyRoleIDs(details, catalog);
        return roles.some(({ OrganizationRoleID }) => orgKeyRoleIDs.has(OrganizationRoleID));
    };
};
