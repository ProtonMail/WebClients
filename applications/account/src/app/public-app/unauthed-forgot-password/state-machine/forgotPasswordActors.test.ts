import type { Mock } from 'vitest';
import {
    type AnyActorLogic,
    type EventObject,
    type InputFrom,
    type OutputFrom,
    createActor,
    setup,
    toPromise,
} from 'xstate';

import type { ValidateResetTokenResponse } from '@proton/shared/lib/api/reset';
import { requestLoginResetToken, validateResetToken } from '@proton/shared/lib/api/reset';
import type { AuthResponse } from '@proton/shared/lib/authentication/interface';
import { API_CUSTOM_ERROR_CODES } from '@proton/shared/lib/errors';
import type { Api } from '@proton/shared/lib/interfaces/Api';
import type { KeyTransparencyActivation } from '@proton/shared/lib/interfaces/KeyTransparency';
import type { RecoveryAuthDeviceData } from '@proton/shared/lib/keys/device';

import {
    DeviceRecoveryLevel,
    NoResetMethodsError,
    authMnemonicAndGetKeys,
    getDeviceRecoveryLevel,
    handleRequestRecoveryMethods,
    performMemberPasswordReset,
    performPasswordChangeViaMnemonic,
    performPasswordReset,
} from '../actions';
import {
    type ForgotPasswordServices,
    type MnemonicDataWithoutAPI,
    type ResetPasswordInput,
    createForgotPasswordActors,
} from './forgotPasswordActors';
import { InvalidResetCodeError, ResetMethodNotAllowedError, SignInAfterResetError } from './forgotPasswordErrors';

vi.mock('../actions', async () => ({
    ...(await vi.importActual<any>('../actions')),
    handleRequestRecoveryMethods: vi.fn(),
    authMnemonicAndGetKeys: vi.fn(),
    getDeviceRecoveryLevel: vi.fn(),
    performPasswordReset: vi.fn(),
    performPasswordChangeViaMnemonic: vi.fn(),
    performMemberPasswordReset: vi.fn(),
}));

const resetResponse = { UserID: 'user-id', UserKeys: [] } as unknown as ValidateResetTokenResponse;
const mnemonicData: MnemonicDataWithoutAPI = { authResponse: {} as AuthResponse, decryptedUserKeys: [] };
const session = { session: 'signed-in' } as unknown as Parameters<ForgotPasswordServices['onLogin']>[0];
const ktActivation = 'kt-activation' as unknown as KeyTransparencyActivation;
const apiError = (code: number) => ({ data: { Code: code, Error: `error ${code}` } });

/** The app's services, faked, with every call recorded in `calls` so a test can check what ran in which order. */
function makeServices() {
    const calls: string[] = [];
    const record = (name: string) => () => {
        calls.push(name);
    };
    const telemetry = {
        sendResetPasswordPageLoad: vi.fn(),
        sendResetPasswordPageExit: vi.fn(),
        sendResetPasswordStepLoad: vi.fn(),
        sendResetPasswordRecoveryMethodsRequested: vi.fn(record('telemetry')),
        sendResetPasswordCodeSent: vi.fn(record('telemetry')),
        sendResetPasswordMethodValidated: vi.fn(record('telemetry')),
        sendResetPasswordSuccess: vi.fn(record('telemetry')),
        sendResetPasswordFailure: vi.fn(record('telemetry')),
    };
    const services = {
        api: vi.fn(async () => {
            calls.push('api');
            return resetResponse;
        }) as unknown as Api & Mock,
        prepareAttempt: vi.fn(async () => {
            calls.push('prepareAttempt');
        }),
        onSessionExpired: vi.fn(() => () => {}),
        getPersistent: vi.fn(() => true),
        getKtActivation: vi.fn(async () => ktActivation),
        productParam: 'business' as const,
        setupVPN: true,
        ephemeral: false,
        onLogin: vi.fn(async () => {
            calls.push('onLogin');
            return { state: 'complete' as const };
        }),
        telemetry: telemetry as unknown as ForgotPasswordServices['telemetry'],
    } satisfies ForgotPasswordServices;
    return { services, telemetry, calls };
}

/** Runs a request to completion: its output, or its error. */
function run<TLogic extends AnyActorLogic>(logic: TLogic, input: InputFrom<TLogic>): Promise<OutputFrom<TLogic>> {
    return toPromise(createActor(logic, { input }).start());
}

const resetInput = (overrides: Partial<ResetPasswordInput> = {}): ResetPasswordInput => ({
    newPassword: 'new password',
    username: 'user@example.com',
    mnemonicData: undefined,
    resetResponse,
    ownershipVerificationCode: 'reset-token',
    ownershipVerificationMethod: 'email',
    deviceRecoveryLevel: DeviceRecoveryLevel.NONE,
    ...overrides,
});

beforeEach(() => {
    vi.mocked(handleRequestRecoveryMethods).mockReset();
    vi.mocked(authMnemonicAndGetKeys).mockReset().mockResolvedValue(mnemonicData);
    vi.mocked(getDeviceRecoveryLevel).mockReset().mockResolvedValue(DeviceRecoveryLevel.PARTIAL);
    vi.mocked(performPasswordReset).mockReset().mockResolvedValue(session);
    vi.mocked(performPasswordChangeViaMnemonic).mockReset().mockResolvedValue(session);
    vi.mocked(performMemberPasswordReset).mockReset().mockResolvedValue(session);
});

describe('createForgotPasswordActors', () => {
    it('tells the machine when the unauthenticated session expires, until it stops', () => {
        const unsubscribe = vi.fn();
        let expire = () => {};
        const services = {
            ...makeServices().services,
            onSessionExpired: (listener: () => void) => {
                expire = listener;
                return unsubscribe;
            },
        };
        const received: EventObject[] = [];
        const parent = setup({
            actors: { watchSession: createForgotPasswordActors(services).watchSession },
        }).createMachine({
            invoke: { src: 'watchSession' },
            on: { 'session.expired': { actions: ({ event }) => received.push(event) } },
        });
        const actor = createActor(parent).start();

        expire();
        expect(received).toEqual([{ type: 'session.expired' }]);
        actor.stop();
        expect(unsubscribe).toHaveBeenCalled();
    });

    describe('requestRecoveryMethods', () => {
        const methods = {
            username: 'user@example.com',
            accountType: 'internal' as const,
            redactedEmail: 'u***@example.com',
            redactedPhoneNumber: '+1***5678',
            hasEmergencyContacts: true,
        };

        it('prepares the attempt, then requests the methods, then reports what the account has', async () => {
            const { services, telemetry, calls } = makeServices();
            vi.mocked(handleRequestRecoveryMethods).mockImplementation(async () => {
                calls.push('request');
                return { ...methods, methods: ['email', 'mnemonic'] };
            });

            const output = await run(createForgotPasswordActors(services).requestRecoveryMethods, {
                username: 'user@example.com',
            });

            expect(calls).toEqual(['prepareAttempt', 'request', 'telemetry']);
            expect(handleRequestRecoveryMethods).toHaveBeenCalledWith({
                username: 'user@example.com',
                api: services.api,
            });
            expect(telemetry.sendResetPasswordRecoveryMethodsRequested).toHaveBeenCalledWith({
                hasPasswordResetMethod: true,
                hasDataRecoveryMethod: true,
            });
            expect(output).toEqual({ ...methods, methods: ['email', 'mnemonic'] });
        });

        it.each([
            { found: ['sms'], hasPasswordResetMethod: true, hasDataRecoveryMethod: false },
            { found: ['login'], hasPasswordResetMethod: true, hasDataRecoveryMethod: false },
            { found: ['mnemonic'], hasPasswordResetMethod: false, hasDataRecoveryMethod: true },
        ] as const)(
            'reports $found as a password reset method: $hasPasswordResetMethod, a data recovery method: $hasDataRecoveryMethod',
            async ({ found, hasPasswordResetMethod, hasDataRecoveryMethod }) => {
                const { services, telemetry } = makeServices();
                vi.mocked(handleRequestRecoveryMethods).mockResolvedValue({ ...methods, methods: [...found] });
                await run(createForgotPasswordActors(services).requestRecoveryMethods, {
                    username: 'user@example.com',
                });
                expect(telemetry.sendResetPasswordRecoveryMethodsRequested).toHaveBeenCalledWith({
                    hasPasswordResetMethod,
                    hasDataRecoveryMethod,
                });
            }
        );

        it('treats an account without any method as having none, not as a failure', async () => {
            const { services, telemetry } = makeServices();
            vi.mocked(handleRequestRecoveryMethods).mockRejectedValue(new NoResetMethodsError());

            const output = await run(createForgotPasswordActors(services).requestRecoveryMethods, {
                username: 'user@example.com',
            });

            expect(output).toEqual({
                methods: [],
                username: 'user@example.com',
                redactedEmail: '',
                redactedPhoneNumber: '',
                hasEmergencyContacts: false,
            });
            expect(telemetry.sendResetPasswordRecoveryMethodsRequested).toHaveBeenCalledWith({
                hasPasswordResetMethod: false,
                hasDataRecoveryMethod: false,
            });
        });

        it('fails on any other error, without reporting methods', async () => {
            const { services, telemetry } = makeServices();
            const error = new Error('network');
            vi.mocked(handleRequestRecoveryMethods).mockRejectedValue(error);

            await expect(
                run(createForgotPasswordActors(services).requestRecoveryMethods, { username: 'user@example.com' })
            ).rejects.toBe(error);
            expect(telemetry.sendResetPasswordRecoveryMethodsRequested).not.toHaveBeenCalled();
        });

        it('makes no request when preparing the attempt fails', async () => {
            const { services } = makeServices();
            const error = new Error('worker');
            services.prepareAttempt.mockRejectedValue(error);

            await expect(
                run(createForgotPasswordActors(services).requestRecoveryMethods, { username: 'user@example.com' })
            ).rejects.toBe(error);
            expect(handleRequestRecoveryMethods).not.toHaveBeenCalled();
        });
    });

    describe('validateResetLink', () => {
        it('prepares the attempt, then checks the token, which proves ownership', async () => {
            const { services, telemetry, calls } = makeServices();

            const output = await run(createForgotPasswordActors(services).validateResetLink, {
                username: 'user@example.com',
                token: 'link-token',
            });

            expect(calls).toEqual(['prepareAttempt', 'api', 'telemetry']);
            expect(services.api).toHaveBeenCalledWith(validateResetToken('user@example.com', 'link-token'));
            expect(telemetry.sendResetPasswordMethodValidated).toHaveBeenCalledWith({
                step: 'entry',
                method: 'mnemonic',
            });
            // A link doesn't look for a device recovery file
            expect(getDeviceRecoveryLevel).not.toHaveBeenCalled();
            expect(output).toEqual({
                ownershipVerificationCode: 'link-token',
                resetResponse,
                deviceRecoveryLevel: DeviceRecoveryLevel.NONE,
            });
        });

        it('fails when the token is refused, without reporting it as validated', async () => {
            const { services, telemetry } = makeServices();
            const error = new Error('expired');
            services.api.mockRejectedValue(error);

            await expect(
                run(createForgotPasswordActors(services).validateResetLink, {
                    username: 'user@example.com',
                    token: 'link-token',
                })
            ).rejects.toBe(error);
            expect(telemetry.sendResetPasswordMethodValidated).not.toHaveBeenCalled();
        });
    });

    describe('validateRecoveryLink', () => {
        it('prepares the attempt, then decrypts the keys with the phrase, in the session the user chose', async () => {
            const { services, telemetry, calls } = makeServices();
            vi.mocked(authMnemonicAndGetKeys).mockImplementation(async () => {
                calls.push('authMnemonic');
                return mnemonicData;
            });

            const output = await run(createForgotPasswordActors(services).validateRecoveryLink, {
                username: 'user@example.com',
                mnemonic: 'recovery phrase',
            });

            expect(calls).toEqual(['prepareAttempt', 'authMnemonic', 'telemetry']);
            expect(authMnemonicAndGetKeys).toHaveBeenCalledWith({
                username: 'user@example.com',
                mnemonic: 'recovery phrase',
                persistent: true,
                ephemeral: false,
                api: services.api,
            });
            expect(telemetry.sendResetPasswordMethodValidated).toHaveBeenCalledWith({
                step: 'entry',
                method: 'mnemonic',
            });
            expect(output).toBe(mnemonicData);
        });

        it('fails when the phrase is refused, without reporting it as validated', async () => {
            const { services, telemetry } = makeServices();
            const error = new Error('wrong phrase');
            vi.mocked(authMnemonicAndGetKeys).mockRejectedValue(error);

            await expect(
                run(createForgotPasswordActors(services).validateRecoveryLink, {
                    username: 'user@example.com',
                    mnemonic: 'recovery phrase',
                })
            ).rejects.toBe(error);
            expect(telemetry.sendResetPasswordMethodValidated).not.toHaveBeenCalled();
        });
    });

    describe('sendResetCode', () => {
        it.each([
            { method: 'email', Method: 'email' },
            { method: 'sms', Method: 'phone' },
        ] as const)('sends an $method code as Method: $Method, then reports it sent', async ({ method, Method }) => {
            const { services, telemetry, calls } = makeServices();

            await run(createForgotPasswordActors(services).sendResetCode, {
                username: 'user@example.com',
                method,
                step: 'some-step',
            });

            expect(services.api).toHaveBeenCalledWith(requestLoginResetToken({ Username: 'user@example.com', Method }));
            expect(telemetry.sendResetPasswordCodeSent).toHaveBeenCalledWith({ step: 'some-step', method });
            // Codes come after the attempt's first request, which prepared it
            expect(calls).toEqual(['api', 'telemetry']);
        });

        it('fails with a `ResetMethodNotAllowedError` when the API refuses the method, with its reason', async () => {
            const { services, telemetry } = makeServices();
            services.api.mockRejectedValue(apiError(API_CUSTOM_ERROR_CODES.NOT_ALLOWED));

            const sending = run(createForgotPasswordActors(services).sendResetCode, {
                username: 'user@example.com',
                method: 'sms',
                step: 'enterRecoverySms',
            });

            await expect(sending).rejects.toThrow(ResetMethodNotAllowedError);
            await expect(sending).rejects.toThrow(`error ${API_CUSTOM_ERROR_CODES.NOT_ALLOWED}`);
            expect(telemetry.sendResetPasswordCodeSent).not.toHaveBeenCalled();
        });

        it.each([
            { failure: 'a network error', error: new Error('network') },
            // A wrong code's, which only checking a code maps
            { failure: 'another code', error: apiError(API_CUSTOM_ERROR_CODES.INVALID_VALUE) },
        ])('fails with any other error as it is ($failure), without reporting it sent', async ({ error }) => {
            const { services, telemetry } = makeServices();
            services.api.mockRejectedValue(error);

            await expect(
                run(createForgotPasswordActors(services).sendResetCode, {
                    username: 'user@example.com',
                    method: 'email',
                    step: 'verifyRecoveryEmail',
                })
            ).rejects.toBe(error);
            expect(telemetry.sendResetPasswordCodeSent).not.toHaveBeenCalled();
        });
    });

    describe('validateResetCode', () => {
        it('checks the code, then the device recovery file, then reports it validated', async () => {
            const { services, telemetry, calls } = makeServices();
            vi.mocked(getDeviceRecoveryLevel).mockImplementation(async () => {
                calls.push('deviceRecovery');
                return DeviceRecoveryLevel.FULL;
            });

            const output = await run(createForgotPasswordActors(services).validateResetCode, {
                username: 'user@example.com',
                method: 'sms',
                step: 'verifyRecoverySms',
                code: '123456',
            });

            expect(calls).toEqual(['api', 'deviceRecovery', 'telemetry']);
            expect(services.api).toHaveBeenCalledWith(validateResetToken('user@example.com', '123456'));
            expect(getDeviceRecoveryLevel).toHaveBeenCalledWith(resetResponse);
            expect(telemetry.sendResetPasswordMethodValidated).toHaveBeenCalledWith({
                step: 'verifyRecoverySms',
                method: 'sms',
            });
            expect(output).toEqual({
                ownershipVerificationCode: '123456',
                resetResponse,
                deviceRecoveryLevel: DeviceRecoveryLevel.FULL,
            });
        });

        it('fails with an `InvalidResetCodeError` on a wrong code, without reporting it validated', async () => {
            const { services, telemetry } = makeServices();
            services.api.mockRejectedValue(apiError(API_CUSTOM_ERROR_CODES.INVALID_VALUE));

            const validating = run(createForgotPasswordActors(services).validateResetCode, {
                username: 'user@example.com',
                method: 'email',
                step: 'verifyRecoveryEmail',
                code: '000000',
            });

            await expect(validating).rejects.toThrow(InvalidResetCodeError);
            await expect(validating).rejects.toThrow(`error ${API_CUSTOM_ERROR_CODES.INVALID_VALUE}`);
            expect(getDeviceRecoveryLevel).not.toHaveBeenCalled();
            expect(telemetry.sendResetPasswordMethodValidated).not.toHaveBeenCalled();
        });

        it.each([
            { failure: 'a network error', error: new Error('network') },
            // A refused method's, which only sending a code maps
            { failure: 'another code', error: apiError(API_CUSTOM_ERROR_CODES.NOT_ALLOWED) },
        ])('fails with any other error as it is ($failure), without reporting it validated', async ({ error }) => {
            const { services, telemetry } = makeServices();
            services.api.mockRejectedValue(error);

            await expect(
                run(createForgotPasswordActors(services).validateResetCode, {
                    username: 'user@example.com',
                    method: 'email',
                    step: 'verifyRecoveryEmail',
                    code: '000000',
                })
            ).rejects.toBe(error);
            expect(getDeviceRecoveryLevel).not.toHaveBeenCalled();
            expect(telemetry.sendResetPasswordMethodValidated).not.toHaveBeenCalled();
        });
    });

    describe('validatePhrase', () => {
        it('decrypts the keys with the phrase, in the session the user chose, without preparing again', async () => {
            const { services } = makeServices();

            const output = await run(createForgotPasswordActors(services).validatePhrase, {
                username: 'user@example.com',
                mnemonic: 'recovery phrase',
            });

            expect(authMnemonicAndGetKeys).toHaveBeenCalledWith({
                username: 'user@example.com',
                mnemonic: 'recovery phrase',
                persistent: true,
                ephemeral: false,
                api: services.api,
            });
            expect(services.prepareAttempt).not.toHaveBeenCalled();
            expect(output).toBe(mnemonicData);
        });
    });

    describe('resetPassword', () => {
        it('with the recovery phrase’s keys, changes the password with them and signs in', async () => {
            const { services, telemetry, calls } = makeServices();

            // The phrase wins over a reset token the flow also has
            await run(createForgotPasswordActors(services).resetPassword, resetInput({ mnemonicData }));

            expect(performPasswordChangeViaMnemonic).toHaveBeenCalledWith({
                newPassword: 'new password',
                mnemonicData: { ...mnemonicData, api: services.api },
                persistent: true,
                ephemeral: false,
                api: services.api,
            });
            expect(performPasswordReset).not.toHaveBeenCalled();
            expect(telemetry.sendResetPasswordSuccess).toHaveBeenCalledWith({
                step: 'setNewPassword',
                method: 'mnemonic',
            });
            expect(services.onLogin).toHaveBeenCalledWith(session);
            expect(calls).toEqual(['telemetry', 'onLogin']);
        });

        it('with a reset token, resets the password with the app’s settings and signs in', async () => {
            const { services, telemetry, calls } = makeServices();

            await run(
                createForgotPasswordActors(services).resetPassword,
                resetInput({ ownershipVerificationMethod: 'sms' })
            );

            expect(performPasswordReset).toHaveBeenCalledWith({
                newPassword: 'new password',
                username: 'user@example.com',
                ownershipVerificationCode: 'reset-token',
                resetResponse,
                persistent: true,
                ephemeral: false,
                productParam: 'business',
                ktActivation,
                setupVPN: true,
                api: services.api,
            });
            expect(performPasswordChangeViaMnemonic).not.toHaveBeenCalled();
            expect(telemetry.sendResetPasswordSuccess).toHaveBeenCalledWith({
                step: 'setNewPassword',
                method: 'sms',
            });
            expect(services.onLogin).toHaveBeenCalledWith(session);
            expect(calls).toEqual(['telemetry', 'onLogin']);
        });

        it('reports a reset with a full device recovery as a device recovery', async () => {
            const { services, telemetry } = makeServices();
            await run(
                createForgotPasswordActors(services).resetPassword,
                resetInput({ deviceRecoveryLevel: DeviceRecoveryLevel.FULL })
            );
            expect(telemetry.sendResetPasswordSuccess).toHaveBeenCalledWith({
                step: 'setNewPassword',
                method: 'device-recovery',
            });
        });

        it('reports a member’s reset as an administrator approval, also when it was resumed', async () => {
            const { services, telemetry } = makeServices();
            await run(
                createForgotPasswordActors(services).resetPassword,
                resetInput({
                    ownershipVerificationMethod: undefined,
                    memberSession: { UID: 'member-uid', LocalID: 3 },
                    memberApproval: { deviceData: {} as RecoveryAuthDeviceData, keyPassword: 'key-password' },
                })
            );
            expect(performMemberPasswordReset).toHaveBeenCalled();
            expect(telemetry.sendResetPasswordSuccess).toHaveBeenCalledWith({
                step: 'setNewPassword',
                method: 'admin-approval',
            });
        });

        it('fails without a reset token or keys, and reports the failure', async () => {
            const { services, telemetry } = makeServices();

            await expect(
                run(createForgotPasswordActors(services).resetPassword, resetInput({ resetResponse: undefined }))
            ).rejects.toThrow('Missing reset token');
            expect(performPasswordReset).not.toHaveBeenCalled();
            expect(telemetry.sendResetPasswordFailure).toHaveBeenCalledWith({
                step: 'setNewPassword',
                method: 'email',
            });
            expect(services.onLogin).not.toHaveBeenCalled();
        });

        it.each([
            { recovered: 'a reset token', input: resetInput(), method: 'email', reset: performPasswordReset },
            {
                recovered: 'the recovery phrase’s keys',
                input: resetInput({ mnemonicData }),
                method: 'mnemonic',
                reset: performPasswordChangeViaMnemonic,
            },
        ])('reports a failed reset with $recovered, without signing in', async ({ input, method, reset }) => {
            const { services, telemetry } = makeServices();
            const error = new Error('reset failed');
            vi.mocked(reset).mockRejectedValue(error);

            await expect(run(createForgotPasswordActors(services).resetPassword, input)).rejects.toBe(error);
            expect(telemetry.sendResetPasswordSuccess).not.toHaveBeenCalled();
            expect(telemetry.sendResetPasswordFailure).toHaveBeenCalledWith({ step: 'setNewPassword', method });
            expect(services.onLogin).not.toHaveBeenCalled();
        });

        it.each([
            { recovered: 'a reset token', input: resetInput(), method: 'email' },
            { recovered: 'the recovery phrase’s keys', input: resetInput({ mnemonicData }), method: 'mnemonic' },
        ])(
            'fails with a `SignInAfterResetError` when the app doesn’t take the session after a reset with $recovered',
            async ({ input, method }) => {
                const { services, telemetry } = makeServices();
                const error = new Error('sign-in failed');
                services.onLogin.mockRejectedValue(error);

                const resetting = run(createForgotPasswordActors(services).resetPassword, input);

                await expect(resetting).rejects.toThrow(SignInAfterResetError);
                await expect(resetting).rejects.toHaveProperty('cause', error);
                expect(telemetry.sendResetPasswordFailure).toHaveBeenCalledWith({ step: 'setNewPassword', method });
            }
        );
    });
});
