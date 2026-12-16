import type { ThunkAction, UnknownAction } from '@reduxjs/toolkit';

import type { ProtonThunkArguments } from '@proton/redux-shared-store-types/interface';
import { CacheType } from '@proton/redux-utilities/interface';
import {
    createOrganizationRole,
    deleteOrganizationRole as deleteOrganizationRoleConfig,
} from '@proton/shared/lib/api/organizationRoles';
import type { OrganizationRoleDetail, PermissionCatalogEntry } from '@proton/shared/lib/interfaces/OrganizationRole';

import { getCustomRolePermissions, getDuplicateRoleName } from '../organizationRoles/helpers';
import {
    type OrganizationRoleDetailsState,
    organizationRoleDetailsThunk,
    roleDetailCreated,
    roleDetailDeleted,
} from './index';

/** Creates a copy of the role and adds it to the list. */
export const duplicateOrganizationRole = ({
    detail,
    catalog,
}: {
    detail: OrganizationRoleDetail;
    catalog: PermissionCatalogEntry[];
}): ThunkAction<Promise<void>, OrganizationRoleDetailsState, ProtonThunkArguments, UnknownAction> => {
    return async (dispatch, _, extra) => {
        // A fresh list, so the name isn't taken by a role created elsewhere since the page loaded
        const roleDetails = await dispatch(organizationRoleDetailsThunk({ cache: CacheType.None }));
        const { RoleDetail } = await extra.api<{ RoleDetail: OrganizationRoleDetail }>(
            createOrganizationRole({
                Name: getDuplicateRoleName(
                    detail.Role,
                    roleDetails.map(({ Role }) => Role.Name)
                ),
                Description: detail.Role.Description,
                Permissions: getCustomRolePermissions(detail.Permissions, catalog),
            })
        );
        dispatch(roleDetailCreated(RoleDetail));
    };
};

export const deleteOrganizationRole = (
    roleID: string
): ThunkAction<Promise<void>, OrganizationRoleDetailsState, ProtonThunkArguments, UnknownAction> => {
    return async (dispatch, _, extra) => {
        await extra.api(deleteOrganizationRoleConfig(roleID));
        dispatch(roleDetailDeleted(roleID));
    };
};
