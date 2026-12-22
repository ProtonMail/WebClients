import { createSlice } from '@reduxjs/toolkit';

import type { ProtonThunkArguments } from '@proton/redux-shared-store-types/interface';
import { createAsyncModelThunk, handleAsyncModel, previousSelector } from '@proton/redux-utilities/creator';
import { getInitialModelState } from '@proton/redux-utilities/initialModelState';
import type { ModelState } from '@proton/redux-utilities/initialModelState/interface';
import { CacheType } from '@proton/redux-utilities/interface';
import type { APP_NAMES } from '@proton/shared/lib/constants';

import { type UserState, userThunk } from '../user';
import { queryAvailableApps } from './apps';

// Not `availableApps`: caches from before this was a model hold a bare array under that key, which the store drops
const name = 'userAvailableApps' as const;

export interface AvailableAppsState extends UserState {
    [name]: ModelState<APP_NAMES[]>;
}

type SliceState = AvailableAppsState[typeof name];
type Model = NonNullable<SliceState['value']>;

const selectAvailableAppsModel = (state: AvailableAppsState) => state[name];

const noApps: APP_NAMES[] = [];
export const selectAvailableApps = (state: AvailableAppsState) => state[name].value ?? noApps;

/** False while the list is the one restored from the cache of an earlier page load, until it's fetched again successfully */
export const selectHasFetchedAvailableApps = (state: AvailableAppsState) =>
    !!state[name].meta.fetchedEphemeral && !state[name].error;

const modelThunk = createAsyncModelThunk<Model, AvailableAppsState, ProtonThunkArguments>(`${name}/fetch`, {
    miss: async ({ dispatch, extraArgument }) => {
        const user = await dispatch(userThunk());
        return queryAvailableApps({ api: extraArgument.api, user });
    },
    previous: previousSelector(selectAvailableAppsModel),
});

const slice = createSlice({
    name,
    initialState: getInitialModelState<Model>(),
    reducers: {},
    extraReducers: (builder) => {
        handleAsyncModel(builder, modelThunk);
    },
});

export const availableAppsReducer = { [name]: slice.reducer };
export const availableAppsActions = { set: modelThunk.fulfilled };

/**
 * Fetches the available apps and stores them. The listener does it at bootstrap; dispatch it to refresh them.
 * When the request fails, the stored list stays and the promise rejects.
 */
export const fetchAvailableApps = () => modelThunk.thunk({ cache: CacheType.None });
