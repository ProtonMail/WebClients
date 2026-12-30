import { handleAddressGeneration } from '@proton/account/addresses/setupAddress';
import { getAllAddresses } from '@proton/shared/lib/api/addresses';
import { ADDRESS_STATUS } from '@proton/shared/lib/constants';
import { API_CUSTOM_ERROR_CODES } from '@proton/shared/lib/errors';
import type { Address } from '@proton/shared/lib/interfaces/Address';
import type { Api } from '@proton/shared/lib/interfaces/Api';
import { type User, UserType } from '@proton/shared/lib/interfaces/User';

import { upgradeKeysAndFinalize } from './accountKeys';
import { UnavailableUsernameError, createClaimedAddressAndFinalize, loadClaimedAddressSetup } from './claimedAddress';
import { finalizeSignIn } from './finalizeSignIn';
import type { LoginFlowContext } from './loginFlowContext';

vi.mock('@proton/shared/lib/api/addresses', () => ({ getAllAddresses: vi.fn() }));
vi.mock('@proton/account/addresses/setupAddress', async () => ({
    ...(await vi.importActual<any>('@proton/account/addresses/setupAddress')),
    handleAddressGeneration: vi.fn(),
}));
vi.mock('./accountKeys', () => ({ upgradeKeysAndFinalize: vi.fn() }));
vi.mock('./finalizeSignIn', () => ({ finalizeSignIn: vi.fn() }));

const apiError = (code: number) => ({ status: 422, data: { Code: code, Error: `error ${code}` } });

describe('loadClaimedAddressSetup', () => {
    const load = (user: Partial<User>) => {
        const api = vi.fn(() => Promise.resolve({ Domains: ['proton.me'] })) as unknown as Api;
        return { api, setup: loadClaimedAddressSetup({ api, user: user as User, claimedEmail: 'me@example.com' }) };
    };

    beforeEach(() => vi.clearAllMocks());

    it('tells where the data lives when the account still has an enabled address', async () => {
        vi.mocked(getAllAddresses).mockResolvedValue([
            { Email: 'me@example.com', Status: ADDRESS_STATUS.STATUS_DISABLED },
            { Email: 'me@proton.me', Status: ADDRESS_STATUS.STATUS_ENABLED },
        ] as Address[]);

        await expect(load({ Type: UserType.MANAGED }).setup).resolves.toEqual({
            type: 'migrated',
            address: 'me@proton.me',
        });
    });

    it("doesn't offer an organization member to create an address, which its organization manages", async () => {
        vi.mocked(getAllAddresses).mockResolvedValue([
            { Email: 'me@example.com', Status: ADDRESS_STATUS.STATUS_DISABLED },
        ] as Address[]);

        const { api, setup } = load({ Type: UserType.MANAGED, Name: 'me' });

        await expect(setup).resolves.toEqual({ type: 'managed' });
        // Nor looks for where one could be created
        expect(api).not.toHaveBeenCalled();
    });

    it('offers an account of its own to create an address', async () => {
        vi.mocked(getAllAddresses).mockResolvedValue([
            { Email: 'me@example.com', Status: ADDRESS_STATUS.STATUS_DISABLED },
        ] as Address[]);

        await expect(load({ Type: UserType.EXTERNAL, Name: '' }).setup).resolves.toMatchObject({ type: 'create' });
    });
});

describe('createClaimedAddressAndFinalize', () => {
    const create = (api: Api) =>
        createClaimedAddressAndFinalize(
            { api, preAuthKTVerifier: { preAuthKTVerify: vi.fn() } } as unknown as LoginFlowContext,
            {
                user: { Name: '' } as User,
                loginPassword: 'secret',
                unlocked: { keyPassword: 'key-password', clearKeyPassword: 'secret', isOnePasswordMode: true },
                username: 'new',
                domain: 'proton.me',
                checkAvailability: true,
            }
        );

    beforeEach(() => {
        vi.clearAllMocks();
        vi.mocked(getAllAddresses).mockResolvedValue([] as Address[]);
    });

    it.each([
        API_CUSTOM_ERROR_CODES.USERNAME_ALREADY_USED,
        API_CUSTOM_ERROR_CODES.ALREADY_USED,
        API_CUSTOM_ERROR_CODES.NOT_ALLOWED,
    ])(
        'fails with an UnavailableUsernameError, before creating anything, when the check rejects it (%s)',
        async (code) => {
            const error = apiError(code);
            const api = vi.fn(() => Promise.reject(error)) as unknown as Api;

            const failure = await create(api).catch((e: unknown) => e);

            expect(failure).toBeInstanceOf(UnavailableUsernameError);
            expect(failure).toMatchObject({ message: `error ${code}`, cause: error });
            expect(handleAddressGeneration).not.toHaveBeenCalled();
        }
    );

    it('fails with a later error as it is, whatever its code: something may have been created by then', async () => {
        const error = apiError(API_CUSTOM_ERROR_CODES.ALREADY_USED);
        const api = vi.fn(() => Promise.resolve({})) as unknown as Api;
        vi.mocked(handleAddressGeneration).mockRejectedValue(error);

        await expect(create(api)).rejects.toBe(error);
    });
});

describe('createClaimedAddressAndFinalize key passwords', () => {
    const fetchedUser = { ID: 'user', Name: 'new' } as User;
    const run = (unlocked: Parameters<typeof createClaimedAddressAndFinalize>[1]['unlocked']) =>
        createClaimedAddressAndFinalize(
            {
                api: vi.fn(() => Promise.resolve({ User: fetchedUser })),
                preAuthKTVerifier: { preAuthKTVerify: vi.fn() },
                productParam: 'mail',
            } as unknown as LoginFlowContext,
            {
                user: { Name: '' } as User,
                loginPassword: 'login-password',
                unlocked,
                username: 'new',
                domain: 'proton.me',
                checkAvailability: false,
            }
        );

    beforeEach(() => {
        vi.clearAllMocks();
        vi.mocked(getAllAddresses).mockResolvedValue([] as Address[]);
        // As the helper does: the key password the keys are protected with after the step
        vi.mocked(handleAddressGeneration).mockImplementation(async ({ setup }) =>
            setup.mode === 'create' ? setup.keyPassword : 'new-key-password'
        );
    });

    it('protects the new address key with the unlocked key password, and signs in with the unlocked passwords', async () => {
        await run({ keyPassword: 'key-password', clearKeyPassword: 'second-password', isOnePasswordMode: false });

        expect(handleAddressGeneration).toHaveBeenCalledWith(
            expect.objectContaining({ setup: { mode: 'create', keyPassword: 'key-password' } })
        );
        expect(upgradeKeysAndFinalize).toHaveBeenCalledWith(
            expect.anything(),
            expect.objectContaining({
                user: fetchedUser,
                loginPassword: 'login-password',
                keyPassword: 'key-password',
                clearKeyPassword: 'second-password',
                isOnePasswordMode: false,
            })
        );
        expect(finalizeSignIn).not.toHaveBeenCalled();
    });

    it('sets up keys with the login password, and signs in with their new key password', async () => {
        await run(undefined);

        expect(handleAddressGeneration).toHaveBeenCalledWith(
            expect.objectContaining({ setup: { mode: 'setup', loginPassword: 'login-password' } })
        );
        expect(finalizeSignIn).toHaveBeenCalledWith(
            expect.anything(),
            expect.objectContaining({
                loginPassword: 'login-password',
                keyPassword: 'new-key-password',
                clearKeyPassword: 'login-password',
            })
        );
        expect(upgradeKeysAndFinalize).not.toHaveBeenCalled();
    });
});
