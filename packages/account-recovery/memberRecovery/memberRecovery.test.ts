import type { RecoveryAuthDeviceData } from '@proton/account/sso/authDevice';
import { getRecoveryAuthDeviceKeyPassword } from '@proton/account/sso/authDevice';
import { changeSSOUserKeysPasswordHelper } from '@proton/account/sso/changeSSOUserKeysPassword';
import type { DeviceSecretData } from '@proton/account/sso/device';
import { deserializeAuthDeviceSecretData } from '@proton/account/sso/device';
import { AuthDeviceErrorCodes } from '@proton/shared/lib/api/authDevice';
import { API_CUSTOM_ERROR_CODES, HTTP_ERROR_CODES } from '@proton/shared/lib/errors';
import { wait } from '@proton/shared/lib/helpers/promise';
import type { Api } from '@proton/shared/lib/interfaces/Api';

import {
    changeMemberPasswordWithApprovedDevice,
    getSavedMemberResetRequest,
    hasSavedMemberResetRequest,
    removeSavedMemberResetRequest,
    resumeSavedMemberReset,
    saveMemberResetRequest,
    startMemberReset,
    waitForMemberDeviceApproval,
} from './memberRecovery';
import {
    MemberApprovalExpiredError,
    MemberDeviceRejectedError,
    MemberResetNotAvailableError,
} from './memberRecoveryErrors';

vi.mock('@proton/account/sso/authDevice', async (importOriginal) => ({
    ...(await importOriginal<object>()),
    getRecoveryAuthDeviceKeyPassword: vi.fn(),
}));

vi.mock('@proton/account/sso/device', async (importOriginal) => ({
    ...(await importOriginal<object>()),
    deserializeAuthDeviceSecretData: vi.fn(async (_deviceID: string, serializedData: string) => ({ serializedData })),
}));

vi.mock('@proton/shared/lib/helpers/promise', async (importOriginal) => ({
    ...(await importOriginal<object>()),
    wait: vi.fn(async () => {}),
}));

vi.mock('@proton/shared/lib/authentication/getUser', () => ({ getUser: vi.fn(async () => ({ ID: 'user-id' })) }));

vi.mock('@proton/shared/lib/keys/getDecryptedUserKeys', () => ({ getDecryptedUserKeysHelper: vi.fn(async () => []) }));

vi.mock('@proton/account/sso/changeSSOUserKeysPassword', () => ({ changeSSOUserKeysPasswordHelper: vi.fn() }));

const apiError = (status: number, code: number) => ({ status, data: { Code: code, Error: `error ${code}` } });

const deviceData = { deviceOutput: { ID: 'device-id', DeviceToken: 'device-token' } } as RecoveryAuthDeviceData;
const mockedGetKeyPassword = vi.mocked(getRecoveryAuthDeviceKeyPassword);

describe('startMemberReset', () => {
    it('takes the token, and returns the session it gave', async () => {
        const api = vi.fn(async () => ({ UID: 'uid', LocalID: 2, Scopes: ['self', 'reset'] })) as unknown as Api;

        await expect(
            startMemberReset({ api, username: 'member', token: 'token', persistent: true, ephemeral: false })
        ).resolves.toEqual({
            UID: 'uid',
            LocalID: 2,
        });
        expect(api).toHaveBeenCalledWith(
            expect.objectContaining({
                url: 'core/v4/member/reset',
                data: { Username: 'member', Token: 'token', PersistentCookies: 1 },
            })
        );
    });

    it('asks for session cookies only when the member doesn’t stay signed in', async () => {
        const api = vi.fn(async () => ({ UID: 'uid', LocalID: 2 })) as unknown as Api;

        await startMemberReset({ api, username: 'member', token: 'token', persistent: false, ephemeral: false });

        expect(api).toHaveBeenCalledWith(
            expect.objectContaining({ data: { Username: 'member', Token: 'token', PersistentCookies: 0 } })
        );
    });

    it('asks for an ephemeral session when the reset signs in for another app', async () => {
        const api = vi.fn(async () => ({ UID: 'uid', LocalID: 2 })) as unknown as Api;

        await startMemberReset({ api, username: 'member', token: 'token', persistent: true, ephemeral: true });

        expect(api).toHaveBeenCalledWith(
            expect.objectContaining({
                data: { Username: 'member', Token: 'token', PersistentCookies: 1, Ephemeral: 1 },
            })
        );
    });

    it('fails with a `MemberResetNotAvailableError` when the organization doesn’t have the reset', async () => {
        const error = apiError(HTTP_ERROR_CODES.UNPROCESSABLE_ENTITY, API_CUSTOM_ERROR_CODES.NOT_ALLOWED);
        const api = vi.fn(() => Promise.reject(error)) as unknown as Api;

        const failure = startMemberReset({
            api,
            username: 'member',
            token: 'token',
            persistent: true,
            ephemeral: false,
        });

        await expect(failure).rejects.toBeInstanceOf(MemberResetNotAvailableError);
        await expect(failure).rejects.toHaveProperty('cause', error);
    });

    it('fails with the API error for any other refusal', async () => {
        const error = apiError(HTTP_ERROR_CODES.UNPROCESSABLE_ENTITY, API_CUSTOM_ERROR_CODES.INVALID_VALUE);
        const api = vi.fn(() => Promise.reject(error)) as unknown as Api;

        await expect(
            startMemberReset({ api, username: 'member', token: 'token', persistent: true, ephemeral: false })
        ).rejects.toBe(error);
    });
});

describe('waitForMemberDeviceApproval', () => {
    const api = vi.fn() as unknown as Api;

    beforeEach(() => {
        mockedGetKeyPassword.mockReset();
        vi.mocked(wait).mockClear();
    });

    it('checks again while the device isn’t approved, then returns the key password', async () => {
        const notActive = apiError(HTTP_ERROR_CODES.UNPROCESSABLE_ENTITY, AuthDeviceErrorCodes.AUTH_DEVICE_NOT_ACTIVE);
        mockedGetKeyPassword
            .mockRejectedValueOnce(notActive)
            .mockRejectedValueOnce(notActive)
            .mockResolvedValueOnce('key-password');

        const keyPassword = await waitForMemberDeviceApproval({
            api,
            deviceData,
            signal: new AbortController().signal,
        });

        expect(keyPassword).toBe('key-password');
        expect(mockedGetKeyPassword).toHaveBeenCalledTimes(3);
        expect(wait).toHaveBeenCalledTimes(2);
    });

    it('fails with a `MemberDeviceRejectedError` when an administrator rejected the device', async () => {
        mockedGetKeyPassword.mockRejectedValueOnce(
            apiError(HTTP_ERROR_CODES.UNPROCESSABLE_ENTITY, AuthDeviceErrorCodes.AUTH_DEVICE_REJECTED)
        );

        await expect(
            waitForMemberDeviceApproval({ api, deviceData, signal: new AbortController().signal })
        ).rejects.toBeInstanceOf(MemberDeviceRejectedError);
    });

    it('fails with any other error, for the step to offer checking again', async () => {
        const error = new Error('network');
        mockedGetKeyPassword.mockRejectedValueOnce(error);

        await expect(
            waitForMemberDeviceApproval({ api, deviceData, signal: new AbortController().signal })
        ).rejects.toBe(error);
    });

    it('stops checking once the step is left', async () => {
        const controller = new AbortController();
        mockedGetKeyPassword.mockImplementation(async () => {
            controller.abort('left');
            throw apiError(HTTP_ERROR_CODES.UNPROCESSABLE_ENTITY, AuthDeviceErrorCodes.AUTH_DEVICE_NOT_ACTIVE);
        });

        await expect(waitForMemberDeviceApproval({ api, deviceData, signal: controller.signal })).rejects.toBe('left');
        expect(mockedGetKeyPassword).toHaveBeenCalledTimes(1);
    });
});

describe('saved member reset request', () => {
    const savedRequest = {
        session: { UID: 'uid', LocalID: 2 },
        deviceData: {
            deviceSecretData: { serializedData: 'device-secret' } as DeviceSecretData,
            deviceOutput: { ID: 'device-id', DeviceToken: 'device-token', ConfirmationCodeVersion: undefined },
        },
    };
    const api = vi.fn() as unknown as Api;
    const getApi = vi.fn(() => api);

    beforeEach(() => {
        mockedGetKeyPassword.mockReset();
    });

    afterEach(() => {
        window.localStorage.clear();
    });

    it('restores the session and device this browser saved', async () => {
        saveMemberResetRequest(savedRequest);

        expect(hasSavedMemberResetRequest()).toBe(true);
        await expect(getSavedMemberResetRequest()).resolves.toEqual(savedRequest);
        expect(deserializeAuthDeviceSecretData).toHaveBeenCalledWith('device-id', 'device-secret');
    });

    it('saves when the request was made', () => {
        vi.setSystemTime(new Date('2026-12-07T10:00:00Z'));
        saveMemberResetRequest(savedRequest);
        vi.useRealTimers();

        expect(JSON.parse(window.localStorage.getItem('member-reset') ?? '')).toMatchObject({
            savedAt: Date.parse('2026-12-07T10:00:00Z'),
        });
    });

    it('keeps one request: a new one replaces the one before', async () => {
        saveMemberResetRequest(savedRequest);
        const newRequest = {
            ...savedRequest,
            deviceData: {
                ...savedRequest.deviceData,
                deviceOutput: { ...savedRequest.deviceData.deviceOutput, ID: 'new-device-id' },
            },
        };
        saveMemberResetRequest(newRequest);

        await expect(getSavedMemberResetRequest()).resolves.toEqual(newRequest);
    });

    it('returns nothing once removed', async () => {
        saveMemberResetRequest(savedRequest);
        removeSavedMemberResetRequest();

        expect(hasSavedMemberResetRequest()).toBe(false);
        await expect(getSavedMemberResetRequest()).resolves.toBeUndefined();
    });

    it('removes the request once an administrator approves it while the member waits', async () => {
        saveMemberResetRequest(savedRequest);
        mockedGetKeyPassword.mockResolvedValueOnce('key-password');

        await waitForMemberDeviceApproval({ api, deviceData, signal: new AbortController().signal });

        expect(hasSavedMemberResetRequest()).toBe(false);
    });

    it('removes the request once an administrator rejects it while the member waits', async () => {
        saveMemberResetRequest(savedRequest);
        mockedGetKeyPassword.mockRejectedValueOnce(
            apiError(HTTP_ERROR_CODES.UNPROCESSABLE_ENTITY, AuthDeviceErrorCodes.AUTH_DEVICE_REJECTED)
        );

        await expect(
            waitForMemberDeviceApproval({ api, deviceData, signal: new AbortController().signal })
        ).rejects.toBeInstanceOf(MemberDeviceRejectedError);
        expect(hasSavedMemberResetRequest()).toBe(false);
    });

    describe('resumeSavedMemberReset', () => {
        it('returns nothing without a saved request', async () => {
            await expect(resumeSavedMemberReset({ getApi })).resolves.toBeUndefined();
            expect(mockedGetKeyPassword).not.toHaveBeenCalled();
        });

        it('removes a request whose secret can’t be read, and fails with the error', async () => {
            saveMemberResetRequest(savedRequest);
            const error = new Error('Unable to deserialize');
            vi.mocked(deserializeAuthDeviceSecretData).mockRejectedValueOnce(error);

            await expect(resumeSavedMemberReset({ getApi })).rejects.toBe(error);
            expect(hasSavedMemberResetRequest()).toBe(false);
        });

        it('returns the key password once approved, with the saved session’s API, and removes the request', async () => {
            saveMemberResetRequest(savedRequest);
            mockedGetKeyPassword.mockResolvedValueOnce('key-password');

            await expect(resumeSavedMemberReset({ getApi })).resolves.toEqual({
                ...savedRequest,
                keyPassword: 'key-password',
            });
            expect(getApi).toHaveBeenCalledWith(savedRequest.session);
            expect(hasSavedMemberResetRequest()).toBe(false);
        });

        it('returns the request without a key password while it waits for an administrator', async () => {
            saveMemberResetRequest(savedRequest);
            mockedGetKeyPassword.mockRejectedValueOnce(
                apiError(HTTP_ERROR_CODES.UNPROCESSABLE_ENTITY, AuthDeviceErrorCodes.AUTH_DEVICE_NOT_ACTIVE)
            );

            await expect(resumeSavedMemberReset({ getApi })).resolves.toEqual({
                ...savedRequest,
                keyPassword: undefined,
            });
            expect(hasSavedMemberResetRequest()).toBe(true);
        });

        it('removes a rejected request, and fails with a `MemberDeviceRejectedError`', async () => {
            saveMemberResetRequest(savedRequest);
            mockedGetKeyPassword.mockRejectedValueOnce(
                apiError(HTTP_ERROR_CODES.UNPROCESSABLE_ENTITY, AuthDeviceErrorCodes.AUTH_DEVICE_REJECTED)
            );

            await expect(resumeSavedMemberReset({ getApi })).rejects.toBeInstanceOf(MemberDeviceRejectedError);
            expect(hasSavedMemberResetRequest()).toBe(false);
        });

        it('removes a request that fails for any other reason, and fails with its error', async () => {
            saveMemberResetRequest(savedRequest);
            const error = new Error('offline');
            mockedGetKeyPassword.mockRejectedValueOnce(error);

            await expect(resumeSavedMemberReset({ getApi })).rejects.toBe(error);
            expect(hasSavedMemberResetRequest()).toBe(false);
        });
    });
});

describe('changeMemberPasswordWithApprovedDevice', () => {
    const change = () =>
        changeMemberPasswordWithApprovedDevice({
            api: vi.fn() as unknown as Api,
            newPassword: 'new password',
            keyPassword: 'key-password',
            deviceData,
        });

    it('fails with a `MemberApprovalExpiredError` once the approval no longer lets the password be set', async () => {
        vi.mocked(changeSSOUserKeysPasswordHelper).mockRejectedValueOnce(
            apiError(HTTP_ERROR_CODES.UNLOCK, API_CUSTOM_ERROR_CODES.SCOPE_REAUTH_LOCKED)
        );

        await expect(change()).rejects.toBeInstanceOf(MemberApprovalExpiredError);
    });

    it('fails with any other error as it is', async () => {
        const error = apiError(HTTP_ERROR_CODES.UNPROCESSABLE_ENTITY, API_CUSTOM_ERROR_CODES.NOT_ALLOWED);
        vi.mocked(changeSSOUserKeysPasswordHelper).mockRejectedValueOnce(error);

        await expect(change()).rejects.toBe(error);
    });
});
