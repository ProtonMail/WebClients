import type { ThunkAction, UnknownAction } from '@reduxjs/toolkit';

import {
    type OrganizationRoleDetailsState,
    organizationRoleDetailsThunk,
} from '@proton/account/organizationRoleDetails';
import type { ProtonThunkArguments } from '@proton/redux-shared-store-types/interface';
import { CacheType } from '@proton/redux-utilities/interface';
import { getSilentApi } from '@proton/shared/lib/api/helpers/customConfig';
import { type OrganizationRoleDetail, ROLE_SOURCE } from '@proton/shared/lib/interfaces/OrganizationRole';

import type { RoleGroup } from './AdminRoleGroupsTab';
import type { RoleUser } from './AdminRoleUsersTab';
import { getAllRoleHolders } from './helpers';

interface LoadedRole {
    detail: OrganizationRoleDetail;
    groups: RoleGroup[];
    users: RoleUser[];
}

/** Loads a role and who holds it as they are now, or undefined when the role no longer exists. */
export const loadOrganizationRole = (
    roleID: string
): ThunkAction<Promise<LoadedRole | undefined>, OrganizationRoleDetailsState, ProtonThunkArguments, UnknownAction> => {
    return async (dispatch, _, extra) => {
        const [roleDetails, holders] = await Promise.all([
            dispatch(organizationRoleDetailsThunk({ cache: CacheType.None })),
            getAllRoleHolders(getSilentApi(extra.api), roleID),
        ]);
        const detail = roleDetails.find(({ Role }) => Role.OrganizationRoleID === roleID);
        if (!detail) {
            return;
        }
        const getHolders = (source: ROLE_SOURCE) =>
            holders
                .filter(({ Source }) => Source === source)
                .map(({ SourceID, SourceDisplayName, SourceEmail, SourceGroupMemberCount }) => ({
                    ID: SourceID,
                    Name: SourceDisplayName ?? '',
                    Email: SourceEmail ?? '',
                    MemberCount: SourceGroupMemberCount ?? undefined,
                }));
        return { detail, groups: getHolders(ROLE_SOURCE.GROUP), users: getHolders(ROLE_SOURCE.USER) };
    };
};
