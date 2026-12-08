import type { MockedFunction } from 'vitest';

import { getAllAddresses } from '@proton/shared/lib/api/addresses';
import { SessionSource } from '@proton/shared/lib/authentication/SessionInterface';
import { getUser } from '@proton/shared/lib/authentication/getUser';
import { sendPasswordChangeMessageToTabs } from '@proton/shared/lib/authentication/passwordChangeMessage';
import { persistSession } from '@proton/shared/lib/authentication/persistedSessionHelper';
import { APPS } from '@proton/shared/lib/constants';
import type { Api } from '@proton/shared/lib/interfaces/Api';
import type { KeyTransparencyActivation } from '@proton/shared/lib/interfaces/KeyTransparency';
import type { User } from '@proton/shared/lib/interfaces/User';
import { handleAddressGeneration } from '@proton/shared/lib/keys/setupAddress';

import type { AuthSession } from '../authSession';
import { createAddress } from './createAddress';

vi.mock('@proton/shared/lib/api/addresses', () => ({ getAllAddresses: vi.fn(async () => []) }));
vi.mock('@proton/shared/lib/authentication/getUser', () => ({ getUser: vi.fn() }));
vi.mock('@proton/shared/lib/authentication/passwordChangeMessage', () => ({
    sendPasswordChangeMessageToTabs: vi.fn(),
}));
vi.mock('@proton/shared/lib/authentication/persistedSessionHelper', () => ({ persistSession: vi.fn() }));
vi.mock('@proton/shared/lib/keys/setupAddress', () => ({
    handleAddressGeneration: vi.fn(async ({ setup }) =>
        setup.mode === 'create' ? setup.keyPassword : 'new-key-password'
    ),
}));
const preAuthKTCommit = vi.fn(async () => {});
vi.mock('@proton/key-transparency/shared/createPreAuthKTVerifier', () => ({
    createPreAuthKTVerifier: () => ({ preAuthKTVerify: vi.fn(), preAuthKTCommit }),
}));

const mockGetUser = getUser as MockedFunction<typeof getUser>;
const mockPersistSession = persistSession as MockedFunction<typeof persistSession>;

const user = { ID: 'user', Keys: [] } as unknown as User;
const updatedUser = { ID: 'user', Name: 'name' } as unknown as User;
const api = vi.fn() as unknown as Api;

const session = {
    flow: 'login',
    loginPassword: 'password',
    interruptions: ['reauth'],
    data: {
        UID: 'uid',
        localID: 2,
        User: user,
        keyPassword: 'key-password',
        persistedSession: { persistent: false, trusted: false, source: SessionSource.Proton, ephemeral: true },
    },
} as unknown as AuthSession;

const run = (setup: Parameters<typeof createAddress>[0]['payload']['setup']) =>
    createAddress({
        api,
        session,
        app: APPS.PROTONMAIL,
        payload: { username: 'name', domain: 'proton.me', setup },
        ktActivation: {} as KeyTransparencyActivation,
    });

describe('createAddress', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockGetUser.mockResolvedValue(updatedUser);
    });

    it('creates the address with the key password of an account with keys, and signs in with the updated user', async () => {
        const result = await run({ mode: 'create', keyPassword: 'key-password' });

        expect(getAllAddresses).toHaveBeenCalledWith(api);
        expect(handleAddressGeneration).toHaveBeenCalledWith(
            expect.objectContaining({
                username: 'name',
                domain: 'proton.me',
                setup: { mode: 'create', keyPassword: 'key-password' },
                api,
                user,
                addresses: [],
            })
        );
        expect(preAuthKTCommit).toHaveBeenCalledWith('user', api);
        expect(mockPersistSession).not.toHaveBeenCalled();
        expect(sendPasswordChangeMessageToTabs).not.toHaveBeenCalled();
        expect(result).toEqual({ ...session, data: { ...session.data, User: updatedUser } });
    });

    it('sets up keys with the login password, and saves the same session again with the new key password', async () => {
        const saved = { localID: 2, UID: 'uid', User: updatedUser, keyPassword: 'new-key-password' };
        mockPersistSession.mockResolvedValue(saved as Awaited<ReturnType<typeof persistSession>>);

        const result = await run({ mode: 'setup', loginPassword: 'password' });

        expect(handleAddressGeneration).toHaveBeenCalledWith(
            expect.objectContaining({
                setup: { mode: 'setup', loginPassword: 'password' },
                productParam: APPS.PROTONMAIL,
                user,
            })
        );
        // The same local ID and UID, so that it keeps the session's ephemeral flag
        expect(mockPersistSession).toHaveBeenCalledWith(
            expect.objectContaining({
                LocalID: 2,
                UID: 'uid',
                User: updatedUser,
                keyPassword: 'new-key-password',
                clearKeyPassword: 'password',
                persistent: false,
            })
        );
        expect(sendPasswordChangeMessageToTabs).toHaveBeenCalledWith({ localID: 2, status: true });
        expect(preAuthKTCommit).toHaveBeenCalledWith('user', api);
        // The interruptions the session went through stay, so the fork doesn't ask for them again
        expect(result).toEqual({ ...session, data: saved });
    });
});
