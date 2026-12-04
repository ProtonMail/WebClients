import { createActor, toPromise } from 'xstate';

import type { AuthResponse, InfoResponse } from '@proton/shared/lib/authentication/interface';
import { handleExternalSSOLogin } from '@proton/shared/lib/authentication/ssoExternalLogin';
import { API_CUSTOM_ERROR_CODES } from '@proton/shared/lib/errors';

import { ClaimedAddressNoMatchError, loginWithClaimedAddress, loginWithPassword } from '../../../auth/passwordLogin';
import type { SignInActorServices } from '../../../state-machine/signInActors';
import { createCredentialsActors } from './credentialsActors';
import {
    InvalidLoginError,
    InvalidUsernameError,
    SSOSignInRejectedError,
    SwitchToSRPError,
    SwitchToSSOError,
} from './credentialsErrors';

vi.mock('../../../auth/passwordLogin', async () => ({
    ...(await vi.importActual<any>('../../../auth/passwordLogin')),
    loginWithPassword: vi.fn(),
    loginWithClaimedAddress: vi.fn(),
}));
const mockLoginWithPassword = vi.mocked(loginWithPassword);
const mockLoginWithClaimedAddress = vi.mocked(loginWithClaimedAddress);

vi.mock('@proton/shared/lib/authentication/ssoExternalLogin', async () => ({
    ...(await vi.importActual<any>('@proton/shared/lib/authentication/ssoExternalLogin')),
    handleExternalSSOLogin: vi.fn(),
}));
const mockHandleExternalSSOLogin = vi.mocked(handleExternalSSOLogin);

/** A promise the test settles by hand, to control when the preparation finishes. */
const deferred = () => {
    let resolve!: () => void;
    const promise = new Promise<void>((res) => {
        resolve = res;
    });
    return { promise, resolve };
};

const makeServices = (preparePage: () => Promise<void>) => {
    const services = {
        api: vi.fn((): Promise<unknown> => Promise.resolve({ Modulus: 'm' })),
        prepareAttempt: vi.fn(() => Promise.resolve()),
        preparePage,
    };
    return services;
};

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('createCredentialsActors', () => {
    it('waits for the preparation before the first request of an attempt', async () => {
        const preparation = deferred();
        const services = makeServices(() => preparation.promise);
        const actors = createCredentialsActors(services as unknown as SignInActorServices);
        const actor = createActor(actors.fetchAccountType, { input: { username: 'user@example.com' } }).start();
        await flush();
        expect(services.prepareAttempt).not.toHaveBeenCalled();
        expect(services.api).not.toHaveBeenCalled();
        preparation.resolve();
        await toPromise(actor);
        expect(services.prepareAttempt).toHaveBeenCalledTimes(1);
        expect(services.api).toHaveBeenCalledTimes(1);
    });

    it('tells an SSO account from a password account, and fails on anything else', async () => {
        const services = makeServices(() => Promise.resolve());
        const actors = createCredentialsActors(services as unknown as SignInActorServices);
        const run = () => toPromise(createActor(actors.fetchAccountType, { input: { username: 'user' } }).start());

        services.api.mockResolvedValueOnce({ SSOChallengeToken: 'challenge' });
        await expect(run()).resolves.toEqual({ type: 'sso', ssoInfo: { SSOChallengeToken: 'challenge' } });
        services.api.mockResolvedValueOnce({ Modulus: 'm' });
        await expect(run()).resolves.toEqual({ type: 'srp', info: { Modulus: 'm' } });
        services.api.mockResolvedValueOnce({});
        await expect(run()).rejects.toThrow('Invalid response from server');
    });

    it("throws the API's answers the machine acts on as their own errors, with the API's message", async () => {
        const services = makeServices(() => Promise.resolve());
        const actors = createCredentialsActors(services as unknown as SignInActorServices);
        const apiError = (code: number) => ({ data: { Code: code, Error: `error ${code}` } });

        services.api.mockRejectedValueOnce(apiError(API_CUSTOM_ERROR_CODES.AUTH_SWITCH_TO_SSO));
        const switchToSSO = toPromise(createActor(actors.fetchAccountType, { input: { username: 'user' } }).start());
        await expect(switchToSSO).rejects.toThrow(SwitchToSSOError);
        await expect(switchToSSO).rejects.toThrow(`error ${API_CUSTOM_ERROR_CODES.AUTH_SWITCH_TO_SSO}`);

        services.api.mockRejectedValueOnce(apiError(API_CUSTOM_ERROR_CODES.AUTH_SWITCH_TO_SRP));
        await expect(
            toPromise(createActor(actors.fetchSSOInfo, { input: { username: 'user' } }).start())
        ).rejects.toThrow(SwitchToSRPError);

        // Any other error stays as it is
        const other = { data: { Code: 2000, Error: 'Something else' } };
        services.api.mockRejectedValueOnce(other);
        await expect(
            toPromise(createActor(actors.fetchAccountType, { input: { username: 'user' } }).start())
        ).rejects.toBe(other);
    });

    it('waits for the preparation before exchanging the identity provider token', async () => {
        const preparation = deferred();
        const services = makeServices(() => preparation.promise);
        const actors = createCredentialsActors(services as unknown as SignInActorServices);
        const actor = createActor(actors.authenticateWithSSOToken, {
            input: { uid: undefined, token: 'redirect-token', username: '', persistent: false },
        }).start();
        await flush();
        expect(services.api).not.toHaveBeenCalled();
        preparation.resolve();
        await toPromise(actor);
        expect(services.api).toHaveBeenCalledTimes(1);
    });

    it("throws the API's refusal of the token exchange as SSOSignInRejectedError, other errors as they are", async () => {
        const services = makeServices(() => Promise.resolve());
        const actors = createCredentialsActors(services as unknown as SignInActorServices);
        const run = () =>
            toPromise(
                createActor(actors.authenticateWithSSOToken, {
                    input: { uid: 'uid', token: 'token', username: '', persistent: false },
                }).start()
            );

        const message = 'There is an error in the configuration of single sign-on';
        services.api.mockRejectedValueOnce({ status: 422, data: { Code: 2011, Error: message } });
        const rejected = run();
        await expect(rejected).rejects.toThrow(SSOSignInRejectedError);
        await expect(rejected).rejects.toThrow(message);

        // Another code (the sign-in handles a disabled account itself), or another status
        const disabled = { status: 422, data: { Code: API_CUSTOM_ERROR_CODES.AUTH_ACCOUNT_DISABLED, Error: 'x' } };
        services.api.mockRejectedValueOnce(disabled);
        await expect(run()).rejects.toBe(disabled);
        const serverError = { status: 500, data: { Code: 2011, Error: 'x' } };
        services.api.mockRejectedValueOnce(serverError);
        await expect(run()).rejects.toBe(serverError);
    });

    it('asks the API for an ephemeral session only when the sign-in hands a session to another app', async () => {
        const ssoInput = { uid: undefined, token: 'token', username: '', persistent: false };
        const passwordInput = { username: 'eric@domain.com', password: 'secret', persistent: false, payload: {} };
        mockLoginWithPassword.mockResolvedValue({
            result: {} as AuthResponse,
            authVersion: 4,
            claimedAddressID: undefined,
        });

        for (const ephemeral of [true, false]) {
            const services = { ...makeServices(() => Promise.resolve()), ephemeral };
            const actors = createCredentialsActors(services as unknown as SignInActorServices);

            await toPromise(createActor(actors.authenticateWithSSOToken, { input: ssoInput }).start());
            expect(services.api).toHaveBeenCalledWith(
                expect.objectContaining({
                    url: 'core/v4/auth',
                    data: ephemeral
                        ? expect.objectContaining({ Ephemeral: 1 })
                        : expect.not.objectContaining({ Ephemeral: expect.anything() }),
                })
            );

            await toPromise(createActor(actors.authenticateWithPassword, { input: passwordInput }).start());
            expect(mockLoginWithPassword).toHaveBeenLastCalledWith(expect.objectContaining({ ephemeral }));
        }
        mockLoginWithPassword.mockReset();
    });

    it('fails the provider window without the challenge token, rather than open it empty', async () => {
        const actors = createCredentialsActors(makeServices(() => Promise.resolve()) as unknown as SignInActorServices);
        const actor = createActor(actors.authorizeWithSSOProvider, {
            input: { token: undefined, persistent: true },
        }).start();
        await expect(toPromise(actor)).rejects.toThrow('Missing SSO challenge token');
    });

    it.each([
        ['succeeds', () => Promise.resolve({ uid: 'uid', token: 'token' })],
        ['fails', () => Promise.reject(new Error('closed'))],
    ])(
        'saves "Keep me signed in" for the provider tab while it is open, and clears it when it %s',
        async (_, result) => {
            let storedWhileOpen: string | null = null;
            mockHandleExternalSSOLogin.mockImplementation(() => {
                storedWhileOpen = window.sessionStorage.getItem('sso-persistent');
                return result();
            });
            const actors = createCredentialsActors(
                makeServices(() => Promise.resolve()) as unknown as SignInActorServices
            );
            const actor = createActor(actors.authorizeWithSSOProvider, {
                input: { token: 'challenge', persistent: false },
            }).start();
            await toPromise(actor).catch(() => {});
            expect(storedWhileOpen).toBe('0');
            expect(window.sessionStorage.getItem('sso-persistent')).toBeNull();
        }
    );

    it('fails the token exchange without a token, before any request', async () => {
        const services = makeServices(() => Promise.resolve());
        const actors = createCredentialsActors(services as unknown as SignInActorServices);
        const actor = createActor(actors.authenticateWithSSOToken, {
            input: { uid: undefined, token: undefined, username: '', persistent: false },
        }).start();
        await expect(toPromise(actor)).rejects.toThrow('Missing SSO token');
        expect(services.api).not.toHaveBeenCalled();
    });

    describe('proving ownership of a claimed address', () => {
        const run = () => {
            const actors = createCredentialsActors(
                makeServices(() => Promise.resolve()) as unknown as SignInActorServices
            );
            const input = {
                claimedAddresses: ['a1x9k2'],
                email: 'eric@domain.com',
                password: 'secret',
                persistent: false,
                payload: {},
            };
            return toPromise(createActor(actors.authenticateWithClaimedAddress, { input }).start());
        };

        it('signs in with the typed email, marking the account as reached through the matching candidate', async () => {
            mockLoginWithClaimedAddress.mockResolvedValueOnce({
                id: 'a1x9k2',
                result: {} as AuthResponse,
                authVersion: 4,
            });

            await expect(run()).resolves.toEqual(
                expect.objectContaining({ username: 'eric@domain.com', claimedAddress: { id: 'a1x9k2' } })
            );
            expect(mockLoginWithClaimedAddress).toHaveBeenCalledWith(
                expect.objectContaining({ email: 'eric@domain.com', claimedAddressIDs: ['a1x9k2'] })
            );
        });

        it('fails with a wrong password when no candidate matches', async () => {
            mockLoginWithClaimedAddress.mockRejectedValueOnce(
                new ClaimedAddressNoMatchError({
                    data: { Code: API_CUSTOM_ERROR_CODES.INVALID_LOGIN, Error: 'Incorrect login credentials' },
                })
            );

            await expect(run()).rejects.toThrow(InvalidLoginError);
        });

        it('fails with why the candidates could not be tried when none could', async () => {
            const unusable = { data: { Code: 2011, Error: 'Invalid input' } };
            mockLoginWithClaimedAddress.mockRejectedValueOnce(new ClaimedAddressNoMatchError(unusable));

            await expect(run()).rejects.toBe(unusable);
        });
    });

    describe('the password sign-in', () => {
        const invalidLogin = {
            data: { Code: API_CUSTOM_ERROR_CODES.INVALID_LOGIN, Error: 'Incorrect login credentials' },
        };
        const run = (info?: InfoResponse) => {
            const actors = createCredentialsActors(
                makeServices(() => Promise.resolve()) as unknown as SignInActorServices
            );
            const input = { username: 'eric@domain.com', password: 'secret', persistent: false, payload: {}, info };
            return toPromise(createActor(actors.authenticateWithPassword, { input }).start());
        };

        it('keeps the typed email when it signs in to the account a claimed address belonged to', async () => {
            mockLoginWithPassword.mockResolvedValueOnce({
                result: {} as AuthResponse,
                authVersion: 4,
                claimedAddressID: 'b7q4m0',
            });

            await expect(run()).resolves.toEqual(
                expect.objectContaining({ username: 'eric@domain.com', claimedAddress: { id: 'b7q4m0' } })
            );
        });

        it('signs in to the account of the typed username otherwise', async () => {
            mockLoginWithPassword.mockResolvedValueOnce({
                result: {} as AuthResponse,
                authVersion: 4,
                claimedAddressID: undefined,
            });

            const result = await run();
            expect(result.username).toBe('eric@domain.com');
            expect(result.claimedAddress).toBeUndefined();
        });

        it('fails with a wrong password as its own error', async () => {
            mockLoginWithPassword.mockRejectedValueOnce(invalidLogin);

            await expect(run()).rejects.toThrow(InvalidLoginError);
        });

        it('fails with a username the API cannot accept as its own error, with its message', async () => {
            mockLoginWithPassword.mockRejectedValueOnce({
                status: 422,
                data: { Code: API_CUSTOM_ERROR_CODES.INVALID_VALUE, Error: 'Invalid username' },
            });

            const signIn = run();
            await expect(signIn).rejects.toThrow(InvalidUsernameError);
            await expect(signIn).rejects.toThrow('Invalid username');
        });

        it.each([
            ['it does not allow to sign in', API_CUSTOM_ERROR_CODES.NOT_ALLOWED, 'Account setup incomplete'],
            [
                'at its device limit',
                API_CUSTOM_ERROR_CODES.SESSION_LIMIT_REACHED,
                'You have reached the maximum number of active sessions',
            ],
        ])(
            'fails with an account %s as a refusal of the right password, with its message',
            async (_, code, message) => {
                mockLoginWithPassword.mockRejectedValueOnce({ status: 422, data: { Code: code, Error: message } });

                const signIn = run();
                await expect(signIn).rejects.toThrow(InvalidLoginError);
                await expect(signIn).rejects.toEqual(expect.objectContaining({ name: 'AccountRefusedError', message }));
            }
        );

        it('fails with its other invalid values as they are', async () => {
            const invalidInput = {
                status: 400,
                data: { Code: API_CUSTOM_ERROR_CODES.INVALID_VALUE, Error: 'Invalid input' },
            };
            mockLoginWithPassword.mockRejectedValueOnce(invalidInput);

            await expect(run()).rejects.toBe(invalidInput);
        });

        it('signs in again on the new session, with its own auth info, when the session expired under it', async () => {
            const info = { Modulus: 'm' } as InfoResponse;
            mockLoginWithPassword.mockClear();
            mockLoginWithPassword.mockRejectedValueOnce({ status: 401 }).mockResolvedValueOnce({
                result: {} as AuthResponse,
                authVersion: 4,
                claimedAddressID: undefined,
            });

            await expect(run(info)).resolves.toEqual(expect.objectContaining({ username: 'eric@domain.com' }));
            expect(mockLoginWithPassword.mock.calls.map(([args]) => args.info)).toEqual([info, undefined]);
        });

        it('fails when the session expires again under the second try', async () => {
            const expired = { status: 401 };
            mockLoginWithPassword.mockRejectedValueOnce(expired).mockRejectedValueOnce(expired);

            await expect(run()).rejects.toBe(expired);
        });
    });
});
