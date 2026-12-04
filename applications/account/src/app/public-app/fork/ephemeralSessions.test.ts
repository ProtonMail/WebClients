// @vitest-environment jsdom
import type { Mock } from 'vitest';

import { type PersistedSession, SessionSource } from '@proton/shared/lib/authentication/SessionInterface';
import {
    getPersistedSessionByUID,
    getPersistedSessions,
    setPersistedSession,
} from '@proton/shared/lib/authentication/persistedSessionStorage';
import type { Api } from '@proton/shared/lib/interfaces/Api';

import { signOutEphemeralSession } from './ephemeralSessions';

/** Saves a session in this browser, as a sign-in does */
const saveSession = async (localID: number, UID: string, ephemeral?: true) => {
    const session: PersistedSession = {
        localID,
        UID,
        UserID: 'user',
        accessTypeMask: 0,
        persistent: true,
        ...(ephemeral && { ephemeral }),
        trusted: false,
        payloadVersion: 3,
        payloadType: 'default',
        persistedAt: 0,
        source: SessionSource.Proton,
    };
    await setPersistedSession(session);
    return getPersistedSessionByUID(UID)!;
};

const getApi = (fail = false) =>
    vi.fn(async () => {
        if (fail) {
            throw new Error('offline');
        }
        return {};
    });

/** The UIDs the API was asked to sign out of */
const getRevokedUIDs = (api: Mock) =>
    api.mock.calls
        .map(([config]) => config)
        .filter((config) => config.method === 'delete' && config.url === 'core/v4/auth')
        .map((config) => config.headers['x-pm-uid']);

describe('ephemeral sessions', () => {
    beforeEach(() => {
        localStorage.clear();
    });

    it('signs out of an ephemeral session and removes it from the browser', async () => {
        const session = await saveSession(1, 'browser', true);
        expect(session.ephemeral).toBe(true);
        const api = getApi();
        await signOutEphemeralSession(api as unknown as Api, session);

        expect(getRevokedUIDs(api)).toEqual(['browser']);
        expect(getPersistedSessions()).toEqual([]);
    });

    it('keeps a session it could not sign out of, for the API to end', async () => {
        const session = await saveSession(1, 'browser', true);
        await expect(signOutEphemeralSession(getApi(true) as unknown as Api, session)).rejects.toThrow();
        expect(getPersistedSessions()).toHaveLength(1);
    });
});
