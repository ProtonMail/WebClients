import { createSlice } from '@reduxjs/toolkit';

import type { ProtonThunkArguments } from '@proton/redux-shared-store-types/interface';
import { createAsyncModelThunk, handleAsyncModel, previousSelector } from '@proton/redux-utilities/creator';
import { getInitialModelState } from '@proton/redux-utilities/initialModelState';
import type { ModelState } from '@proton/redux-utilities/initialModelState/interface';
import { getUserPermissions } from '@proton/shared/lib/api/userPermissions';
import { USER_ROLES } from '@proton/shared/lib/constants';
import type { User } from '@proton/shared/lib/interfaces/User';
import {
    type OrgPermissions,
    PERMISSIONS,
    type Permission,
    type UserPermission,
} from '@proton/shared/lib/interfaces/UserPermission';

import { serverEvent } from '../eventLoop';
import { canFetchOrganization } from '../organization/helper';
import { isOwnerRole } from '../organizationRoles/helpers';
import { type UserState, userFulfilled, userThunk } from '../user';

const name = 'userPermissions';

export interface ExtendedUserPermission extends UserPermission {
    permissions: OrgPermissions | null;
    role: USER_ROLES;
    /** Can read the organization's domains: has a domain read permission, is the owner, or is a self-admin whose permissions endpoint failed. */
    canReadDomains: boolean;
    /** Can read the organization's members: has the user read permission, is the owner, or is a self-admin whose permissions endpoint failed. */
    canReadMembers: boolean;
    /** Has the organization's predefined Owner role. */
    isOrganizationOwner: boolean;
}

export interface UserPermissionsState extends UserState {
    [name]: ModelState<ExtendedUserPermission>;
}

type SliceState = UserPermissionsState[typeof name];
type Model = NonNullable<SliceState['value']>;

export const selectUserPermissions = (state: UserPermissionsState) => state[name];

export const getOrgPermissions = (
    permissions: UserPermission['Permissions'],
    grantAllPermissions: boolean
): OrgPermissions => {
    const permissionsSet = new Set(permissions);
    // @todo: remove the dependency of user state when legacy permission system is retired
    const entries = PERMISSIONS.map((p) => [p, grantAllPermissions || permissionsSet.has(p)] as const);
    return Object.fromEntries(entries) as OrgPermissions;
};

export const EMPTY_ORG_PERMISSIONS: OrgPermissions = getOrgPermissions([], false);

const domainReadPermissions: Permission[] = ['account.sso_config.read', 'account.domain.read'];

// The `canRead*` fields read the resolved org permission map rather than the raw `Permissions` array, because
// only the map carries the grant-all shortcuts: the org owner role, and the self-admin fallback when the endpoint fails
const withDerivedPermissions = (
    model: Omit<Model, 'canReadDomains' | 'canReadMembers' | 'isOrganizationOwner'>
): Model => ({
    ...model,
    canReadDomains: domainReadPermissions.some((permission) => model.permissions?.[permission] === true),
    canReadMembers: model.permissions?.['account.user.read'] === true,
    isOrganizationOwner: model.Roles.some(isOwnerRole),
});

const modelThunk = createAsyncModelThunk<Model, UserPermissionsState, ProtonThunkArguments>(`${name}/fetch`, {
    miss: async ({ extraArgument, dispatch }) => {
        const user = await dispatch(userThunk());
        const isLegacyAdmin = user.isAdmin && user.isSelf;
        const permissions = getOrgPermissions([], isLegacyAdmin);
        const defaultValue = withDerivedPermissions({
            Roles: [],
            Permissions: [],
            ShowAdminRolesUI: false,
            permissions,
            role: user.Role,
        });
        if (!canFetchOrganization(user)) {
            return defaultValue;
        }
        try {
            const Permission = await extraArgument.api<UserPermission>(getUserPermissions());
            const isOwner = Permission.Roles.some(isOwnerRole);
            const permissions = getOrgPermissions(Permission.Permissions, isOwner);
            return withDerivedPermissions({ ...Permission, permissions, role: user.Role });
        } catch {
            // If the endpoint fails, fall back to the safe legacy-admin default rather than leaving
            // `permissions` at null forever, which would make every `permissions === null` loading
            // guard spin indefinitely.
            return defaultValue;
        }
    },
    previous: previousSelector(selectUserPermissions),
});

const defaultUserPermissions: Model = {
    permissions: null,
    role: USER_ROLES.FREE_ROLE,
    Roles: [],
    Permissions: [],
    ShowAdminRolesUI: false,
    canReadDomains: false,
    canReadMembers: false,
    isOrganizationOwner: false,
};

const initialState = getInitialModelState<Model>(defaultUserPermissions);

const slice = createSlice({
    name,
    initialState,
    reducers: {},
    extraReducers: (builder) => {
        handleAsyncModel(builder, modelThunk);

        const clearState = (state: SliceState, user: User) => {
            // If there's no current value or if the role didn't change, we don't need to trigger a refetch.
            if (!state.value || state.value.role === user.Role) {
                return;
            }
            // Invalidate the cache so the permissions are refetched: clearing fetchedEphemeral is what
            // makes the hook re-enqueue the thunk, and resetting fetchedAt makes cacheHelper treat the
            // cache as expired so thunk consumers await the fresh value instead of being served this one.
            // The previous value is deliberately left in place until that refetch lands. Consumers gate on
            // `permissions === null` as their loading signal, so blanking it here would drop the org
            // entries from the sidebar and swap the settings area for a spinner on every role change. The
            // trade-off is that a demoted user keeps seeing entries they no longer have access to until
            // the refetch resolves; the API rejects the underlying calls in the meantime.
            state.meta.fetchedEphemeral = undefined;
            state.meta.fetchedAt = 0;
        };

        // NOTE: Since there's no event loop updates for self permissions, we currently rely on the user role to know when to refetch.
        builder.addCase(userFulfilled, (state, action) => {
            clearState(state, action.payload);
        });
        builder.addCase(serverEvent, (state, action) => {
            if (!state.value) {
                return;
            }
            if (action.payload.User) {
                clearState(state, action.payload.User);
            }
        });
    },
});

export const userPermissionsReducer = { [name]: slice.reducer };
export const userPermissionsThunk = modelThunk.thunk;
export const userPermissionsFulfilled = modelThunk.fulfilled;
