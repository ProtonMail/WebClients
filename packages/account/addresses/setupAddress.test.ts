import { APPS } from '@proton/shared/lib/constants';
import type { Address } from '@proton/shared/lib/interfaces/Address';
import type { Api } from '@proton/shared/lib/interfaces/Api';
import type { User } from '@proton/shared/lib/interfaces/User';
import { getCachedOrganizationKey } from '@proton/shared/lib/keys/getDecryptedOrganizationKey';

import { createAddressKeyV2 } from '../keys/createAddressKey';
import { getDecryptedPrimaryMemberKey } from '../keys/memberKeys';
import { missingKeysMemberProcess } from '../keys/missingKeysMemberProcess';
import { handleSetupAddress } from '../keys/setupAddressKeys';
import { handleAddressGeneration } from './setupAddress';

vi.mock('@proton/shared/lib/keys/getDecryptedUserKeys', () => ({
    getDecryptedUserKeysHelper: vi.fn(async () => [{ privateKey: { isPrivateKeyV6: () => false } }]),
}));
// A legacy organization key, which the user has access to
const Key = { PrivateKey: 'armored' };
vi.mock('@proton/shared/lib/keys/getDecryptedOrganizationKey', async (importOriginal) => ({
    ...(await importOriginal<object>()),
    getCachedOrganizationKey: vi.fn(async () => ({ Key, privateKey: 'organization key' })),
}));
vi.mock('../keys/memberKeys', () => ({
    getDecryptedPrimaryMemberKey: vi.fn(async () => 'member key'),
}));
vi.mock('../keys/missingKeysMemberProcess', () => ({
    missingKeysMemberProcess: vi.fn(async () => [{ type: 'ok' }]),
}));
vi.mock('../keys/createAddressKey', () => ({
    createAddressKeyV2: vi.fn(async () => [undefined, { v4: [], v6: [] }]),
    createAddressKeyLegacy: vi.fn(),
}));
vi.mock('../keys/setupAddressKeys', () => ({ handleSetupAddress: vi.fn(async () => [{ ID: 'address' }]) }));

const member = { ID: 'member' };
const getApi = () =>
    vi.fn(async ({ url }: { url: string }) => {
        if (url === 'core/v4/organizations') {
            return { Organization: { HasKeys: 1 } };
        }
        if (url === 'core/v4/organizations/keys') {
            return Key;
        }
        if (url === 'core/v4/members/me') {
            return { Member: member };
        }
        return {};
    }) as unknown as Api;

const migratedAddresses = [{ Keys: [{ Token: 'token', Signature: 'signature' }] }] as unknown as Address[];

const generate = (api: Api, user: Partial<User>) =>
    handleAddressGeneration({
        username: 'name',
        domain: 'proton.me',
        setup: { mode: 'create', keyPassword: 'key password' },
        preAuthKTVerify: vi.fn(),
        api,
        productParam: APPS.PROTONMAIL,
        // A set username, so the test doesn't need the username requests
        user: { Name: 'name', Keys: [{}], ...user } as User,
        addresses: migratedAddresses,
    });

describe('handleAddressGeneration', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('creates the address key of a non-private user with the organization key, for the organization to read', async () => {
        await generate(getApi(), { Private: 0 });

        expect(missingKeysMemberProcess).toHaveBeenCalledWith(
            expect.objectContaining({
                member,
                memberUserKey: 'member key',
                organizationKey: 'organization key',
                memberAddressesToGenerate: [{ ID: 'address' }],
            })
        );
        expect(createAddressKeyV2).not.toHaveBeenCalled();
    });

    it('tells a non-private user why it cannot use the organization key, before creating the address', async () => {
        // A key it can't decrypt, such as after a password reset
        vi.mocked(getCachedOrganizationKey).mockResolvedValueOnce({
            Key,
            error: new Error('Decryption failed'),
        } as any);

        // An expected state, so it isn't reported to Sentry
        await expect(generate(getApi(), { Private: 0 })).rejects.toMatchObject({
            message: 'Permission denied, administrator privileges have been restricted.',
            trace: false,
        });
        expect(handleSetupAddress).not.toHaveBeenCalled();
    });

    it("doesn't create the address when the organization key can't decrypt the non-private user's key", async () => {
        vi.mocked(getDecryptedPrimaryMemberKey).mockRejectedValueOnce(new Error('Decryption failed'));

        await expect(generate(getApi(), { Private: 0 })).rejects.toThrow('Decryption failed');
        expect(handleSetupAddress).not.toHaveBeenCalled();
    });

    it("fails when the non-private user's address key can't be created", async () => {
        vi.mocked(missingKeysMemberProcess).mockResolvedValueOnce([
            { type: 'error', e: new Error('Invalid key token') },
        ]);

        await expect(generate(getApi(), { Private: 0 })).rejects.toThrow('Invalid key token');
    });

    it('creates the address key of a private user with its user keys only', async () => {
        const api = getApi();
        await generate(api, { Private: 1 });

        expect(createAddressKeyV2).toHaveBeenCalled();
        expect(missingKeysMemberProcess).not.toHaveBeenCalled();
        expect(api).not.toHaveBeenCalledWith(expect.objectContaining({ url: 'core/v4/organizations/keys' }));
    });

    it('refuses to set up keys without the login password, before creating anything', async () => {
        const api = vi.fn() as unknown as Api;

        await expect(
            handleAddressGeneration({
                username: 'name',
                domain: 'proton.me',
                setup: { mode: 'ask' },
                preAuthKTVerify: vi.fn(),
                api,
                productParam: APPS.PROTONMAIL,
                user: { Name: '' } as User,
                addresses: [] as Address[],
            })
        ).rejects.toThrow('Login password required to setup keys');
        expect(api).not.toHaveBeenCalled();
    });
});
