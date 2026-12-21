// @vitest-environment happy-dom
import { utf8StringToUint8Array } from '@protontech/crypto/utils';

import type { ApiWithListener } from '@proton/shared/lib/api/createApi';
import type { PersistedSession } from '@proton/shared/lib/authentication/SessionInterface';
import createAuthenticationStore from '@proton/shared/lib/authentication/createAuthenticationStore';
import { InvalidPersistentSessionError } from '@proton/shared/lib/authentication/error';
import { consumeFork } from '@proton/shared/lib/authentication/fork/consume';
import { resumeSession } from '@proton/shared/lib/authentication/persistedSessionHelper';
import type { User } from '@proton/shared/lib/interfaces/User';

import { InvalidSessionError, loadSession } from './index';
import { removeLastUsedLocalID, setLastUsedLocalID } from './lastUsedLocalID';

vi.mock('@proton/shared/lib/authentication/persistedSessionHelper', async () => ({
    ...(await vi.importActual('@proton/shared/lib/authentication/persistedSessionHelper')),
    resumeSession: vi.fn(),
}));

vi.mock('@proton/shared/lib/authentication/fork/consume', async () => ({
    ...(await vi.importActual('@proton/shared/lib/authentication/fork/consume')),
    consumeFork: vi.fn(),
}));

const mockedResumeSession = vi.mocked(resumeSession);
const mockedConsumeFork = vi.mocked(consumeFork);

const setAccountLocalIDs = (localIDs: number[]) => {
    const value = utf8StringToUint8Array(JSON.stringify(localIDs)).toBase64({
        alphabet: 'base64url',
        omitPadding: true,
    });
    document.cookie = `iaas=${value}; path=/`;
};

const missingSessionError = new InvalidPersistentSessionError('Missing persisted session or UID');

const mockResumeSession = ({ resumable, error = missingSessionError }: { resumable: number[]; error?: unknown }) => {
    mockedResumeSession.mockImplementation(async ({ localID }) => {
        if (!resumable.includes(localID)) {
            throw error;
        }
        return {
            UID: `uid-${localID}`,
            localID,
            keyPassword: '',
            clientKey: '',
            offlineKey: undefined,
            User: undefined,
            persistedSession: { localID, persistent: true, trusted: false } as PersistedSession,
        };
    });
};

const getResumedLocalIDs = () => mockedResumeSession.mock.calls.map(([{ localID }]) => localID);

const setup = (url: string) => {
    window.history.replaceState(null, '', url);
    const values = new Map<string, any>();
    const authentication = createAuthenticationStore({
        mode: 'sso',
        store: {
            set: (key, value) => values.set(key, value),
            get: (key) => values.get(key),
            flush: () => {},
        },
    });
    const api = {} as ApiWithListener;
    const run = (localID?: number, forkEntryPath?: string) =>
        loadSession({
            authentication,
            api,
            pathname: window.location.pathname,
            searchParams: new URLSearchParams(window.location.search),
            localID,
            forkEntryPath,
        });
    return { authentication, api, run };
};

beforeEach(() => {
    document.cookie = 'iaas=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/';
    removeLastUsedLocalID();
    mockedResumeSession.mockReset();
    mockedConsumeFork.mockReset();
});

describe('loadSession', () => {
    it.each([
        ['is missing', missingSessionError],
        ['is revoked', Object.assign(new Error('Unauthorized'), { status: 401 })],
    ])('resumes the last used session when the requested one %s and account does not list it', async (_, error) => {
        setAccountLocalIDs([0]);
        setLastUsedLocalID(0);
        mockResumeSession({ resumable: [0], error });
        const { authentication, api, run } = setup('/u/2/inbox?a=1#b');

        await expect(run()).resolves.toMatchObject({
            session: { localID: 0 },
            basename: '/u/0',
            url: '/inbox?a=1#b',
        });
        expect(getResumedLocalIDs()).toEqual([2, 0]);
        expect(authentication.localID).toBe(0);
        expect(api.UID).toBe('uid-0');
    });

    it('redirects to account to fork the requested session when account lists it', async () => {
        setAccountLocalIDs([0, 2]);
        setLastUsedLocalID(0);
        mockResumeSession({ resumable: [0] });

        const error = await setup('/u/2/inbox')
            .run()
            .catch((e) => e);

        expect(error).toBeInstanceOf(InvalidSessionError);
        expect(error.extra.localID).toBe(2);
        expect(getResumedLocalIDs()).toEqual([2]);
    });

    it('redirects to account with the requested local id when the last used session cannot be resumed either', async () => {
        setAccountLocalIDs([0]);
        setLastUsedLocalID(0);
        mockResumeSession({ resumable: [] });

        const error = await setup('/u/2/inbox')
            .run()
            .catch((e) => e);

        expect(error).toBeInstanceOf(InvalidSessionError);
        expect(error.extra.localID).toBe(2);
        expect(getResumedLocalIDs()).toEqual([2, 0]);
    });

    it('redirects to account when an email is specified, since the last used session may not have it', async () => {
        setAccountLocalIDs([0]);
        setLastUsedLocalID(0);
        mockResumeSession({ resumable: [0] });

        const error = await setup('/u/2/inbox?email=user@proton.me')
            .run()
            .catch((e) => e);

        expect(error).toBeInstanceOf(InvalidSessionError);
        expect(getResumedLocalIDs()).toEqual([2]);
    });

    it('redirects to account when the app passes the local id, even one from the URL, since it asks for that account', async () => {
        setAccountLocalIDs([0]);
        setLastUsedLocalID(0);
        mockResumeSession({ resumable: [0] });

        const error = await setup('/u/2/inbox')
            .run(2)
            .catch((e) => e);

        expect(error).toBeInstanceOf(InvalidSessionError);
        expect(error.extra.localID).toBe(2);
        expect(getResumedLocalIDs()).toEqual([2]);
    });

    it('does not fall back when the session fails to resume for any other reason', async () => {
        setAccountLocalIDs([0]);
        setLastUsedLocalID(0);
        const offlineError = Object.assign(new Error('Offline'), { name: 'OfflineError' });
        mockResumeSession({ resumable: [0], error: offlineError });

        await expect(setup('/u/2/inbox').run()).rejects.toBe(offlineError);
        expect(getResumedLocalIDs()).toEqual([2]);
    });
});

describe('loadSession with a fork', () => {
    const forkHash = '#selector=selector&sk=AAAA&state=state.secret';

    beforeEach(() => {
        mockedConsumeFork.mockResolvedValue({
            session: {
                User: { ID: 'user-3' } as User,
                UID: 'uid-3',
                localID: 3,
                keyPassword: '',
                clientKey: '',
                offlineKey: undefined,
                persistedSession: { localID: 3, persistent: true, trusted: false } as PersistedSession,
            },
            forkState: { url: '/bookings#booking', roundTripSecret: 'secret' },
        });
    });

    it('consumes the fork on /login', async () => {
        await expect(setup(`/login${forkHash}`).run()).resolves.toMatchObject({ basename: '/u/3' });
        expect(mockedConsumeFork).toHaveBeenCalledTimes(1);
    });

    it('consumes the fork on the entry path the app asked account for', async () => {
        await expect(setup(`/bookings${forkHash}`).run(undefined, '/bookings')).resolves.toMatchObject({
            basename: '/u/3',
            url: '/bookings#booking',
            roundTripSecret: 'secret',
        });
        expect(mockedConsumeFork).toHaveBeenCalledTimes(1);
    });

    it('does not consume a fork outside of the entry path', async () => {
        mockResumeSession({ resumable: [] });

        await setup(`/bookings${forkHash}`)
            .run()
            .catch(() => {});

        expect(mockedConsumeFork).not.toHaveBeenCalled();
    });
});
