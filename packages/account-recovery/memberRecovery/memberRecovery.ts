import { c } from 'ttag';

import type { DeviceData, RecoveryAuthDeviceData } from '@proton/account/sso/authDevice';
import { createRecoveryAuthDevice, getRecoveryAuthDeviceKeyPassword } from '@proton/account/sso/authDevice';
import { changeSSOUserKeysPasswordHelper } from '@proton/account/sso/changeSSOUserKeysPassword';
import type { ConfirmationCodeVersion } from '@proton/account/sso/device';
import { deserializeAuthDeviceSecretData } from '@proton/account/sso/device';
import { AuthDeviceErrorCodes } from '@proton/shared/lib/api/authDevice';
import { getApiError } from '@proton/shared/lib/api/helpers/apiErrorHelper';
import type { ResetNonPrivateMemberResponse } from '@proton/shared/lib/api/reset';
import { resetNonPrivateMember } from '@proton/shared/lib/api/reset';
import { getUser } from '@proton/shared/lib/authentication/getUser';
import { API_CUSTOM_ERROR_CODES } from '@proton/shared/lib/errors';
import { getIsAddressEnabled } from '@proton/shared/lib/helpers/address';
import { wait } from '@proton/shared/lib/helpers/promise';
import { getItem, removeItem, setItem } from '@proton/shared/lib/helpers/storage';
import type { Address } from '@proton/shared/lib/interfaces/Address';
import type { Api } from '@proton/shared/lib/interfaces/Api';
import type { AddressKey } from '@proton/shared/lib/interfaces/Key';
import type { User } from '@proton/shared/lib/interfaces/User';
import { getDecryptedUserKeysHelper } from '@proton/shared/lib/keys/getDecryptedUserKeys';

import {
    MemberApprovalExpiredError,
    MemberDeviceRejectedError,
    MemberResetNotAvailableError,
} from './memberRecoveryErrors';

export type MemberResetSession = Pick<ResetNonPrivateMemberResponse, 'UID' | 'LocalID'>;

export interface MemberResetRequest {
    session: MemberResetSession;
    deviceData: RecoveryAuthDeviceData;
}

export const startMemberReset = async ({
    api,
    username,
    token,
    persistent,
    ephemeral,
}: {
    api: Api;
    username: string;
    token: string;
    persistent: boolean;
    ephemeral: boolean;
}): Promise<MemberResetSession> => {
    try {
        const { UID, LocalID } = await api<ResetNonPrivateMemberResponse>(
            resetNonPrivateMember({
                Username: username,
                Token: token,
                PersistentCookies: persistent ? 1 : 0,
                ...(ephemeral && { Ephemeral: 1 }),
            })
        );
        return { UID, LocalID };
    } catch (error) {
        if (getApiError(error).code === API_CUSTOM_ERROR_CODES.NOT_ALLOWED) {
            throw new MemberResetNotAvailableError(error);
        }
        throw error;
    }
};

export const createMemberRecoveryDevice = async ({
    api,
    addresses,
}: {
    api: Api;
    addresses: Address[];
}): Promise<DeviceData> => {
    // validate-token sends address keys without `PrivateKey`, with the API v3 `PublicKey` instead
    const primaryAddressKey: (AddressKey & { PublicKey?: string }) | undefined =
        addresses.find(getIsAddressEnabled)?.Keys?.[0];
    if (!primaryAddressKey?.PublicKey) {
        throw new Error(c('Error').t`Your organization manages your password. Contact your administrator to reset it.`);
    }
    return createRecoveryAuthDevice({ api, armoredPrimaryAddressPublicKey: primaryAddressKey.PublicKey });
};

const memberResetStorageKey = 'member-reset';

interface SerializedMemberResetRequest {
    deviceID: string;
    uid: string;
    localID: number;
    deviceToken: string;
    confirmationCodeVersion?: ConfirmationCodeVersion;
    secret: string;
    savedAt: number;
}

/** One request per browser: a new one replaces the one before. */
export const saveMemberResetRequest = ({ session, deviceData }: MemberResetRequest) => {
    const serialized: SerializedMemberResetRequest = {
        deviceID: deviceData.deviceOutput.ID,
        uid: session.UID,
        localID: session.LocalID,
        deviceToken: deviceData.deviceOutput.DeviceToken,
        confirmationCodeVersion: deviceData.deviceOutput.ConfirmationCodeVersion,
        secret: deviceData.deviceSecretData.serializedData,
        savedAt: Date.now(),
    };
    setItem(memberResetStorageKey, JSON.stringify(serialized));
};

export const hasSavedMemberResetRequest = () => !!getItem(memberResetStorageKey);

export const getSavedMemberResetRequest = async (): Promise<MemberResetRequest | undefined> => {
    let serialized: SerializedMemberResetRequest;
    try {
        serialized = JSON.parse(getItem(memberResetStorageKey) || '');
    } catch {
        return undefined;
    }
    if (!serialized.deviceID || !serialized.uid || !serialized.deviceToken || !serialized.secret) {
        return undefined;
    }
    return {
        session: { UID: serialized.uid, LocalID: serialized.localID },
        deviceData: {
            deviceSecretData: await deserializeAuthDeviceSecretData(serialized.deviceID, serialized.secret),
            deviceOutput: {
                ID: serialized.deviceID,
                DeviceToken: serialized.deviceToken,
                ConfirmationCodeVersion: serialized.confirmationCodeVersion,
            },
        },
    };
};

export const removeSavedMemberResetRequest = () => {
    removeItem(memberResetStorageKey);
};

/**
 * The key password once an administrator approved the device, or nothing while they haven't yet. Either answer ends the
 * request this browser saved: getting the key password drops the `reset` scope the device needs, so it can't be resumed.
 */
const getMemberDeviceApproval = async ({
    api,
    deviceData,
}: {
    api: Api;
    deviceData: RecoveryAuthDeviceData;
}): Promise<string | undefined> => {
    try {
        const keyPassword = await getRecoveryAuthDeviceKeyPassword({ api, deviceData });
        removeSavedMemberResetRequest();
        return keyPassword;
    } catch (error) {
        const { code } = getApiError(error);
        if (code === AuthDeviceErrorCodes.AUTH_DEVICE_REJECTED) {
            removeSavedMemberResetRequest();
            throw new MemberDeviceRejectedError(error);
        }
        if (code === AuthDeviceErrorCodes.AUTH_DEVICE_NOT_ACTIVE) {
            return undefined;
        }
        throw error;
    }
};

export interface ResumedMemberReset extends MemberResetRequest {
    /** Set once an administrator approved the device. */
    keyPassword: string | undefined;
}

/** The request this browser saved, checked again. Any failure removes it, so it isn't retried on every visit. */
export const resumeSavedMemberReset = async ({
    getApi,
}: {
    getApi: (session: MemberResetSession) => Api;
}): Promise<ResumedMemberReset | undefined> => {
    try {
        const request = await getSavedMemberResetRequest();
        if (!request) {
            removeSavedMemberResetRequest();
            return undefined;
        }
        const keyPassword = await getMemberDeviceApproval({
            api: getApi(request.session),
            deviceData: request.deviceData,
        });
        return { ...request, keyPassword };
    } catch (error) {
        removeSavedMemberResetRequest();
        throw error;
    }
};

const approvalPollInterval = 10_000;

export const waitForMemberDeviceApproval = async ({
    api,
    deviceData,
    signal,
}: {
    api: Api;
    deviceData: RecoveryAuthDeviceData;
    signal: AbortSignal;
}): Promise<string> => {
    while (!signal.aborted) {
        const keyPassword = await getMemberDeviceApproval({ api, deviceData });
        if (keyPassword) {
            return keyPassword;
        }
        await wait(approvalPollInterval);
    }
    throw signal.reason;
};

export const changeMemberPasswordWithApprovedDevice = async ({
    api,
    newPassword,
    keyPassword,
    deviceData,
}: {
    api: Api;
    newPassword: string;
    keyPassword: string;
    deviceData: RecoveryAuthDeviceData;
}): Promise<{ user: User; keyPassword: string }> => {
    const user = await getUser(api);
    const userKeys = await getDecryptedUserKeysHelper(user, keyPassword);
    try {
        const { keyPassword: newKeyPassword } = await changeSSOUserKeysPasswordHelper({
            api,
            user,
            userKeys,
            deviceSecretData: deviceData.deviceSecretData,
            newBackupPassword: newPassword,
        });
        return { user, keyPassword: newKeyPassword };
    } catch (error) {
        if (getApiError(error).code === API_CUSTOM_ERROR_CODES.SCOPE_REAUTH_LOCKED) {
            throw new MemberApprovalExpiredError(error);
        }
        throw error;
    }
};
