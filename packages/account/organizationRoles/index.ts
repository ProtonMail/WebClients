import { createSlice } from '@reduxjs/toolkit';

import type { ProtonThunkArguments } from '@proton/redux-shared-store-types/interface';
import { createAsyncModelThunk, handleAsyncModel, previousSelector } from '@proton/redux-utilities/creator';
import { getInitialModelState } from '@proton/redux-utilities/initialModelState';
import type { ModelState } from '@proton/redux-utilities/initialModelState/interface';
import { getOrganizationRoles } from '@proton/shared/lib/api/organizationRoles';
import type { OrganizationRole } from '@proton/shared/lib/interfaces/OrganizationRole';

import { roleDetailCreated, roleDetailDeleted, roleDetailUpdated, roleDetailsLoaded } from '../organizationRoleDetails';
import type { UserState } from '../user';

const name = 'organizationRoles' as const;

export interface OrganizationRolesState extends UserState {
    [name]: ModelState<OrganizationRole[]>;
}

type SliceState = OrganizationRolesState[typeof name];
type Model = NonNullable<SliceState['value']>;

export const selectOrganizationRoles = (state: OrganizationRolesState) => state[name];

const modelThunk = createAsyncModelThunk<Model, OrganizationRolesState, ProtonThunkArguments>(`${name}/fetch`, {
    miss: async ({ extraArgument }) => {
        const { Roles } = await extraArgument.api<{ Roles: OrganizationRole[] }>(getOrganizationRoles());
        return Roles;
    },
    previous: previousSelector(selectOrganizationRoles),
});

const initialState = getInitialModelState<Model>();
const slice = createSlice({
    name,
    initialState,
    reducers: {},
    extraReducers: (builder) => {
        handleAsyncModel(builder, modelThunk);
        builder
            .addCase(roleDetailsLoaded, (state, { payload }) => {
                if (state.value) {
                    state.value = payload.map(({ Role }) => Role);
                }
            })
            .addCase(roleDetailCreated, (state, { payload: { Role } }) => {
                if (
                    state.value &&
                    !state.value.some(({ OrganizationRoleID }) => OrganizationRoleID === Role.OrganizationRoleID)
                ) {
                    state.value.push(Role);
                }
            })
            .addCase(roleDetailUpdated, (state, { payload: { Role } }) => {
                state.value = state.value?.map((role) =>
                    role.OrganizationRoleID === Role.OrganizationRoleID ? Role : role
                );
            })
            .addCase(roleDetailDeleted, (state, { payload: roleID }) => {
                state.value = state.value?.filter(({ OrganizationRoleID }) => OrganizationRoleID !== roleID);
            });
    },
});

export const organizationRolesReducer = { [name]: slice.reducer };
export const organizationRolesThunk = modelThunk.thunk;
