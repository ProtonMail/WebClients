import { type PayloadAction, createSlice } from '@reduxjs/toolkit';

import type { ProtonThunkArguments } from '@proton/redux-shared-store-types/interface';
import { createAsyncModelThunk, handleAsyncModel, previousSelector } from '@proton/redux-utilities/creator';
import { getInitialModelState } from '@proton/redux-utilities/initialModelState';
import type { ModelState } from '@proton/redux-utilities/initialModelState/interface';
import { getOrganizationRoleDetails } from '@proton/shared/lib/api/organizationRoles';
import type { Api } from '@proton/shared/lib/interfaces/Api';
import type { OrganizationRoleDetail } from '@proton/shared/lib/interfaces/OrganizationRole';

import type { UserState } from '../user';

const name = 'organizationRoleDetails' as const;

export const ROLE_DETAILS_PAGE_SIZE = 50;

export interface OrganizationRoleDetailsState extends UserState {
    [name]: ModelState<OrganizationRoleDetail[]>;
}

type SliceState = OrganizationRoleDetailsState[typeof name];
type Model = NonNullable<SliceState['value']>;

export const selectOrganizationRoleDetails = (state: OrganizationRoleDetailsState) => state[name];

export const getAllOrganizationRoleDetails = async (api: Api): Promise<OrganizationRoleDetail[]> => {
    const result: OrganizationRoleDetail[] = [];
    for (let page = 0; ; page++) {
        const { RoleDetails, Total } = await api<{ RoleDetails: OrganizationRoleDetail[]; Total: number }>(
            getOrganizationRoleDetails({ Page: page, PageSize: ROLE_DETAILS_PAGE_SIZE })
        );
        result.push(...RoleDetails);
        if (!RoleDetails.length || result.length >= Total) {
            return result;
        }
    }
};

const modelThunk = createAsyncModelThunk<Model, OrganizationRoleDetailsState, ProtonThunkArguments>(`${name}/fetch`, {
    miss: ({ extraArgument }) => getAllOrganizationRoleDetails(extraArgument.api),
    previous: previousSelector(selectOrganizationRoleDetails),
});

const initialState = getInitialModelState<Model>();
const slice = createSlice({
    name,
    initialState,
    reducers: {
        roleDetailCreated: (state, action: PayloadAction<OrganizationRoleDetail>) => {
            const id = action.payload.Role.OrganizationRoleID;
            // The API lists roles by ascending ID, so a new role goes last
            if (state.value && !state.value.some(({ Role }) => Role.OrganizationRoleID === id)) {
                state.value.push(action.payload);
            }
        },
        roleDetailUpdated: (state, action: PayloadAction<OrganizationRoleDetail>) => {
            const id = action.payload.Role.OrganizationRoleID;
            if (state.value) {
                state.value = state.value.map((detail) =>
                    detail.Role.OrganizationRoleID === id ? action.payload : detail
                );
            }
        },
        roleDetailDeleted: (state, action: PayloadAction<string>) => {
            if (state.value) {
                state.value = state.value.filter(({ Role }) => Role.OrganizationRoleID !== action.payload);
            }
        },
    },
    extraReducers: (builder) => {
        handleAsyncModel(builder, modelThunk);
    },
});

export const organizationRoleDetailsReducer = { [name]: slice.reducer };
export const organizationRoleDetailsThunk = modelThunk.thunk;
export const roleDetailsLoaded = modelThunk.fulfilled;
export const { roleDetailCreated, roleDetailUpdated, roleDetailDeleted } = slice.actions;
