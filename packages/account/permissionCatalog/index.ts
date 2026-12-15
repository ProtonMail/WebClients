import { createSlice } from '@reduxjs/toolkit';

import type { ProtonThunkArguments } from '@proton/redux-shared-store-types/interface';
import { createAsyncModelThunk, handleAsyncModel, previousSelector } from '@proton/redux-utilities/creator';
import { getInitialModelState } from '@proton/redux-utilities/initialModelState';
import type { ModelState } from '@proton/redux-utilities/initialModelState/interface';
import { getSilentApi } from '@proton/shared/lib/api/helpers/customConfig';
import { getPermissionCatalog } from '@proton/shared/lib/api/organizationRoles';
import type { PermissionCatalogEntry } from '@proton/shared/lib/interfaces/OrganizationRole';

import type { UserState } from '../user';

const name = 'permissionCatalog' as const;

export interface PermissionCatalogState extends UserState {
    [name]: ModelState<PermissionCatalogEntry[]>;
}

type SliceState = PermissionCatalogState[typeof name];
type Model = NonNullable<SliceState['value']>;

export const selectPermissionCatalog = (state: PermissionCatalogState) => state[name];

const modelThunk = createAsyncModelThunk<Model, PermissionCatalogState, ProtonThunkArguments>(`${name}/fetch`, {
    miss: async ({ extraArgument }) => {
        // Some environments don't serve the catalog yet: fail silently, an empty catalog means "unknown"
        return getSilentApi(extraArgument.api)<{ Catalog: PermissionCatalogEntry[] }>(getPermissionCatalog())
            .then(({ Catalog }) => Catalog)
            .catch(() => []);
    },
    previous: previousSelector(selectPermissionCatalog),
});

const initialState = getInitialModelState<Model>();
const slice = createSlice({
    name,
    initialState,
    reducers: {},
    extraReducers: (builder) => {
        handleAsyncModel(builder, modelThunk);
    },
});

export const permissionCatalogReducer = { [name]: slice.reducer };
export const permissionCatalogThunk = modelThunk.thunk;
