// @vitest-environment happy-dom
import { combineReducers } from '@reduxjs/toolkit';
import { waitFor } from '@testing-library/react';
import type { Mock } from 'vitest';

import type { ProtonThunkArguments } from '@proton/redux-shared-store-types/interface';
import { getTestStore } from '@proton/redux-utilities/testing/getTestStore';
import { APPS, type APP_NAMES } from '@proton/shared/lib/constants';
import type { UserModel } from '@proton/shared/lib/interfaces/User';
import { buildUser } from '@proton/shared/testing/buildUser';

import { bootstrapEvent } from '../bootstrap/action';
import { getModelState } from '../testing/getModelState';
import { userReducer } from '../user';
import { getAvailableAppsFromResponse } from './apps';
import { availableAppsReducer, fetchAvailableApps, selectAvailableApps, selectHasFetchedAvailableApps } from './index';
import { availableAppsListener } from './listener';

const reducer = combineReducers({ ...userReducer, ...availableAppsReducer });

const setup = ({
    availableApps = [],
    api,
    user = {},
}: {
    availableApps?: APP_NAMES[];
    api: Mock;
    user?: Partial<UserModel>;
}) => {
    const extraThunkArguments = { api } as unknown as ProtonThunkArguments;
    return getTestStore({
        reducer,
        preloadedState: { user: getModelState(buildUser(user)), userAvailableApps: getModelState(availableApps) },
        extraThunkArguments,
    });
};

const toResponse = (products: string[]) => ({ Apps: products.map((Product) => ({ Product, Tier: null })) });

describe('getAvailableAppsFromResponse', () => {
    it('maps products to apps with their tier, leaving out unknown ones', () => {
        expect(
            getAvailableAppsFromResponse([
                { Product: 'VPN', Tier: null },
                { Product: 'Sheets', Tier: 'Plus' },
                { Product: 'Unknown', Tier: null },
                { Product: 'Mail', Tier: 'Professional' },
            ])
        ).toEqual([
            { app: APPS.PROTONVPN_SETTINGS, tier: null },
            { app: APPS.PROTONSHEETS, tier: 'Plus' },
            { app: APPS.PROTONMAIL, tier: 'Professional' },
        ]);
    });

    it('lists Translate with the tier of Lumo, which it comes with', () => {
        expect(getAvailableAppsFromResponse([{ Product: 'Lumo', Tier: 'Plus' }])).toEqual([
            { app: APPS.PROTONLUMO, tier: 'Plus' },
            { app: APPS.PROTONTRANSLATE, tier: 'Plus' },
        ]);
    });
});

describe('fetchAvailableApps', () => {
    it('stores the apps from the API, in app switcher order', async () => {
        const api = vi.fn(async () => toResponse(['Drive', 'Mail', 'Calendar']));
        const { store } = setup({ api });

        await store.dispatch(fetchAvailableApps());

        expect(selectAvailableApps(store.getState())).toEqual([APPS.PROTONMAIL, APPS.PROTONCALENDAR, APPS.PROTONDRIVE]);
        expect(api).toHaveBeenCalledWith(expect.objectContaining({ url: 'core/v4/users/apps', silence: true }));
    });

    it('keeps the app switcher order when the API lists Spaces first, leaving out unknown products', async () => {
        const api = vi.fn(async () => toResponse(['Spaces', 'Authenticator', 'Meet', 'Unknown', 'Mail']));
        const { store } = setup({ api });

        await store.dispatch(fetchAvailableApps());

        expect(selectAvailableApps(store.getState())).toEqual([APPS.PROTONMAIL, APPS.PROTONMEET, APPS.PROTONSPACES]);
    });

    it('lists Translate after Lumo, which it comes with, when Meet is not listed', async () => {
        const api = vi.fn(async () => toResponse(['Lumo', 'Mail']));
        const { store } = setup({ api });

        await store.dispatch(fetchAvailableApps());

        expect(selectAvailableApps(store.getState())).toEqual([APPS.PROTONMAIL, APPS.PROTONLUMO, APPS.PROTONTRANSLATE]);
    });

    it('lists Translate after Meet, before Spaces', async () => {
        const api = vi.fn(async () => toResponse(['Spaces', 'Meet', 'Lumo', 'Mail']));
        const { store } = setup({ api });

        await store.dispatch(fetchAvailableApps());

        expect(selectAvailableApps(store.getState())).toEqual([
            APPS.PROTONMAIL,
            APPS.PROTONLUMO,
            APPS.PROTONMEET,
            APPS.PROTONTRANSLATE,
            APPS.PROTONSPACES,
        ]);
    });

    it('does not list Translate without Lumo', async () => {
        const api = vi.fn(async () => toResponse(['Meet', 'Mail']));
        const { store } = setup({ api });

        await store.dispatch(fetchAvailableApps());

        expect(selectAvailableApps(store.getState())).toEqual([APPS.PROTONMAIL, APPS.PROTONMEET]);
    });

    it('stores no apps in an MSP session, without asking the API', async () => {
        const api = vi.fn(async () => toResponse(['Mail']));
        const { store } = setup({ api, user: { Flags: { ...buildUser().Flags, 'org-access': true } } });

        await store.dispatch(fetchAvailableApps());

        expect(selectAvailableApps(store.getState())).toEqual([]);
        expect(api).not.toHaveBeenCalled();
    });

    it('keeps the last list when the API fails', async () => {
        const api = vi.fn(async () => {
            throw new Error('Offline');
        });
        const { store } = setup({ api, availableApps: [APPS.PROTONMAIL, APPS.PROTONCALENDAR] });

        await expect(store.dispatch(fetchAvailableApps())).rejects.toThrow('Offline');

        expect(selectAvailableApps(store.getState())).toEqual([APPS.PROTONMAIL, APPS.PROTONCALENDAR]);
        expect(selectHasFetchedAvailableApps(store.getState())).toBe(false);
    });
});

describe('selectHasFetchedAvailableApps', () => {
    it('is false for a list restored from the cache, until it is fetched again', async () => {
        const api = vi.fn(async () => toResponse(['Mail']));
        // The cache never stores fetchedEphemeral
        const restored = {
            value: [APPS.PROTONMAIL],
            error: undefined,
            meta: { fetchedAt: 1, fetchedEphemeral: undefined },
        };
        const { store } = getTestStore({
            reducer,
            preloadedState: { user: getModelState(buildUser()), userAvailableApps: restored },
            extraThunkArguments: { api } as unknown as ProtonThunkArguments,
        });

        expect(selectHasFetchedAvailableApps(store.getState())).toBe(false);

        await store.dispatch(fetchAvailableApps());

        expect(selectHasFetchedAvailableApps(store.getState())).toBe(true);
    });

    it('ignores the bare array that caches from before the model hold', async () => {
        const api = vi.fn(async () => toResponse(['Mail']));
        const { store } = getTestStore({
            reducer,
            preloadedState: { user: getModelState(buildUser()), availableApps: [APPS.PROTONDRIVE] } as any,
            extraThunkArguments: { api } as unknown as ProtonThunkArguments,
        });

        expect(selectAvailableApps(store.getState())).toEqual([]);

        await store.dispatch(fetchAvailableApps());

        expect(selectAvailableApps(store.getState())).toEqual([APPS.PROTONMAIL]);
    });
});

describe('availableAppsListener', () => {
    it('fetches the apps at bootstrap', async () => {
        const api = vi.fn(async () => toResponse(['Mail', 'Drive']));
        const { store, startListening } = setup({ api });
        availableAppsListener(startListening);

        store.dispatch(bootstrapEvent({ type: 'complete' }));

        await waitFor(() => expect(selectAvailableApps(store.getState())).toEqual([APPS.PROTONMAIL, APPS.PROTONDRIVE]));
        expect(api).toHaveBeenCalledTimes(1);
    });
});
