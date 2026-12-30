import { CryptoProxy } from '@protontech/crypto';
import { importKey, decryptData } from '@protontech/crypto/subtle/aesGcm.ts';
import { utf8StringToUint8Array, uint8ArrayToUtf8String } from '@protontech/crypto/utils';
import { c } from 'ttag';

import {
    addAuthDeviceConfig,
    addRecoveryAuthDeviceConfig,
    associateRecoveryAuthDeviceConfig,
    associateAuthDeviceConfig,
    AuthDeviceErrorCodes,
    getPendingMemberAuthDevicesConfig,
    getMemberAuthDeviceConfig,
    getAuthDeviceConfig,
    deleteAuthDeviceConfig,
} from '@proton/shared/lib/api/authDevice';
import { getApiError } from '@proton/shared/lib/api/helpers/apiErrorHelper';
import { getUser } from '@proton/shared/lib/api/user';
import { API_CODES } from '@proton/shared/lib/constants';
import { HTTP_ERROR_CODES } from '@proton/shared/lib/errors';
import { getBrowser, getOs } from '@proton/shared/lib/helpers/browser';
import { getItem, setItem, removeItem } from '@proton/shared/lib/helpers/storage';
import type { Api } from '@proton/shared/lib/interfaces/Api';
import type { AddressKey } from '@proton/shared/lib/interfaces/Key';
import type { User, User as tsUser } from '@proton/shared/lib/interfaces/User';
import noop from '@proton/utils/noop';

import {
    type DeviceSecretData,
    type AuthDeviceOutput,
    ConfirmationCodeVersion,
    getAuthDeviceConfirmationCodeVersion,
    getAuthDeviceSecretConfirmationCodes,
    AesContext,
    AuthDeviceInvalidError,
    deserializeAuthDeviceSecretData,
    type MemberAuthDeviceOutput,
    AuthDeviceState,
} from './device';

export interface DeviceDataSerialized {
    deviceSecretData: DeviceSecretData;
    serializedDeviceData: SerializedAuthDeviceData;
}

export interface DeviceData {
    deviceSecretData: DeviceSecretData;
    deviceOutput: AuthDeviceOutput;
}

export interface RecoveryAuthDeviceData {
    deviceSecretData: DeviceSecretData;
    deviceOutput: Pick<AuthDeviceOutput, 'ID' | 'DeviceToken' | 'ConfirmationCodeVersion'>;
}

export interface DeviceSecretUser {
    deviceSecretData: DeviceSecretData;
    keyPassword: string;
    user: User;
    serializedDeviceData: SerializedAuthDeviceData;
}

export class AuthDeviceInactiveError extends Error {
    deviceDataSerialized: DeviceDataSerialized;

    constructor(deviceDataSerialized: DeviceDataSerialized) {
        super('AuthDeviceInactiveError');
        this.deviceDataSerialized = deviceDataSerialized;
        Object.setPrototypeOf(this, AuthDeviceInactiveError.prototype);
    }
}

export class AuthDeviceNonExistingError extends Error {}

interface AssociateAuthDeviceOutput {
    ID: string;
    EncryptedSecret: string;
}

const serializeAuthDeviceSecret = (value: Uint8Array<ArrayBuffer>) => {
    return value.toBase64();
};

// Move to V2 once every client that verifies a device reads `ConfirmationCodeVersion` back off the API.
export const producedConfirmationCodeVersion = ConfirmationCodeVersion.V1;

export const getDisplayedAuthDeviceConfirmationCode = ({
    deviceOutput,
    deviceSecretData,
}: {
    deviceOutput: Pick<AuthDeviceOutput, 'ConfirmationCodeVersion'>;
    deviceSecretData: DeviceSecretData;
}) => {
    return deviceSecretData.confirmationCodes[getAuthDeviceConfirmationCodeVersion(deviceOutput)];
};

export const generateAuthDeviceSecretData = async (): Promise<DeviceSecretData> => {
    const data = crypto.getRandomValues(new Uint8Array(32));
    const serializedData = serializeAuthDeviceSecret(data);
    const key = await importKey(data);

    return {
        data,
        serializedData,
        key,
        confirmationCodes: await getAuthDeviceSecretConfirmationCodes(serializedData),
    };
};

const getDeviceName = () => {
    const browserVendor = getBrowser();
    const osVendor = getOs();
    let osVendorName = osVendor.name;
    if (osVendorName === 'Mac OS') {
        osVendorName = 'macOS';
    }
    return [browserVendor.name, osVendorName].filter(Boolean).join(', ') || 'Browser';
};

export const createAuthDevice = async ({ api }: { api: Api }): Promise<DeviceData> => {
    const deviceSecretData = await generateAuthDeviceSecretData();
    const name = getDeviceName();
    const deviceOutput = await api<{
        AuthDevice: AuthDeviceOutput;
    }>(addAuthDeviceConfig({ Name: name, ConfirmationCodeVersion: producedConfirmationCodeVersion })).then(
        ({ AuthDevice }) => AuthDevice
    );
    return {
        deviceSecretData,
        deviceOutput,
    };
};

const encryptAuthDeviceActivationToken = async ({
    armoredKey,
    deviceSecretData,
}: {
    armoredKey: string;
    deviceSecretData: DeviceSecretData;
}) => {
    const publicKey = await CryptoProxy.importPublicKey({ armoredKey });
    const { message } = await CryptoProxy.encryptMessage({
        encryptionKeys: [publicKey],
        textData: deviceSecretData.serializedData,
    });
    await CryptoProxy.clearKey({ key: publicKey });
    return message;
};

const createAuthDeviceWithActivationToken = async ({
    api,
    armoredKey,
    getAddAuthDeviceConfig,
}: {
    api: Api;
    armoredKey: string;
    getAddAuthDeviceConfig: typeof addAuthDeviceConfig | typeof addRecoveryAuthDeviceConfig;
}): Promise<DeviceData> => {
    const deviceSecretData = await generateAuthDeviceSecretData();
    const name = getDeviceName();
    const activationToken = await encryptAuthDeviceActivationToken({ armoredKey, deviceSecretData });

    const deviceOutput = await api<{ AuthDevice: AuthDeviceOutput }>(
        getAddAuthDeviceConfig({
            Name: name,
            ActivationToken: activationToken,
            ConfirmationCodeVersion: producedConfirmationCodeVersion,
        })
    ).then(({ AuthDevice }) => AuthDevice);

    return {
        deviceSecretData,
        deviceOutput,
    };
};

export const createAuthDeviceToActivate = ({ api, primaryAddressKey }: { api: Api; primaryAddressKey: AddressKey }) =>
    createAuthDeviceWithActivationToken({
        api,
        armoredKey: primaryAddressKey.PrivateKey,
        getAddAuthDeviceConfig: addAuthDeviceConfig,
    });

export const createRecoveryAuthDevice = ({
    api,
    armoredPrimaryAddressPublicKey,
}: {
    api: Api;
    armoredPrimaryAddressPublicKey: string;
}) =>
    createAuthDeviceWithActivationToken({
        api,
        armoredKey: armoredPrimaryAddressPublicKey,
        getAddAuthDeviceConfig: addRecoveryAuthDeviceConfig,
    });

const decryptAuthDeviceSecret = async ({ key, encryptedSecret }: { key: CryptoKey; encryptedSecret: string }) => {
    const decryptedSecret = await decryptData(
        key,
        Uint8Array.fromBase64(encryptedSecret),
        utf8StringToUint8Array(AesContext.deviceSecret)
    );
    return uint8ArrayToUtf8String(decryptedSecret);
};

export const getRecoveryAuthDeviceKeyPassword = async ({
    api,
    deviceData,
}: {
    api: Api;
    deviceData: RecoveryAuthDeviceData;
}) => {
    const {
        AuthDevice: { EncryptedSecret },
    } = await api<{ AuthDevice: AssociateAuthDeviceOutput }>(
        associateRecoveryAuthDeviceConfig({
            DeviceID: deviceData.deviceOutput.ID,
            DeviceToken: deviceData.deviceOutput.DeviceToken,
        })
    );
    return decryptAuthDeviceSecret({ key: deviceData.deviceSecretData.key, encryptedSecret: EncryptedSecret });
};

const getDecryptedAuthDeviceSecret = async ({
    encryptedSecret,
    deviceDataSerialized,
}: {
    encryptedSecret: string;
    deviceDataSerialized: DeviceDataSerialized;
}) => {
    try {
        return await decryptAuthDeviceSecret({ key: deviceDataSerialized.deviceSecretData.key, encryptedSecret });
    } catch {
        throw new AuthDeviceInvalidError(deviceDataSerialized.serializedDeviceData.id, 'Unable to decrypt');
    }
};

const getStorageKey = (userID: string) => {
    return `ds-${userID}`;
};

interface SerializedAuthDeviceData {
    id: string;
    token: string;
    secret: string;
    persistedAt: number;
}

const serializeAuthDeviceData = (deviceData: DeviceData): string => {
    const serializedData: SerializedAuthDeviceData = {
        id: deviceData.deviceOutput.ID,
        token: deviceData.deviceOutput.DeviceToken,
        secret: deviceData.deviceSecretData.serializedData,
        persistedAt: Date.now(),
    };
    return JSON.stringify(serializedData);
};

const deserializeAuthDeviceData = (data: string | null | undefined): SerializedAuthDeviceData | undefined => {
    if (!data) {
        return;
    }
    try {
        const parsedJson: SerializedAuthDeviceData = JSON.parse(data);
        if (parsedJson.token && parsedJson.secret && parsedJson.id) {
            return {
                id: parsedJson.id,
                token: parsedJson.token,
                secret: parsedJson.secret,
                persistedAt: Number(parsedJson.persistedAt),
            };
        }
    } catch {}
};

const getEncryptedAuthDeviceSecret = async ({
    api,
    deviceDataSerialized,
}: {
    api: Api;
    deviceDataSerialized: DeviceDataSerialized;
}) => {
    try {
        const {
            AuthDevice: { EncryptedSecret },
        } = await api<{ AuthDevice: AssociateAuthDeviceOutput }>(
            associateAuthDeviceConfig({
                DeviceID: deviceDataSerialized.serializedDeviceData.id,
                DeviceToken: deviceDataSerialized.serializedDeviceData.token,
            })
        );
        return EncryptedSecret;
    } catch (e) {
        const { status, code } = getApiError(e);
        if (
            code === AuthDeviceErrorCodes.AUTH_DEVICE_NOT_FOUND ||
            code === AuthDeviceErrorCodes.AUTH_DEVICE_TOKEN_INVALID ||
            code === AuthDeviceErrorCodes.AUTH_DEVICE_REJECTED ||
            (status === HTTP_ERROR_CODES.UNPROCESSABLE_ENTITY && code === API_CODES.NOT_ALLOWED_ERROR)
        ) {
            throw new AuthDeviceInvalidError(deviceDataSerialized.serializedDeviceData.id, 'API invalid');
        }

        if (code === AuthDeviceErrorCodes.AUTH_DEVICE_NOT_ACTIVE) {
            throw new AuthDeviceInactiveError(deviceDataSerialized);
        }

        throw e;
    }
};

export const getPersistedAuthDeviceDataByUser = ({ user }: { user: User }) => {
    try {
        return deserializeAuthDeviceData(getItem(getStorageKey(user.ID)));
    } catch {}
};

export const setPersistedAuthDeviceDataByUser = async ({
    user,
    deviceData,
}: {
    user: User;
    deviceData: DeviceData;
}) => {
    setItem(getStorageKey(user.ID), serializeAuthDeviceData(deviceData));
};

const removePersistedAuthDeviceDataByUser = ({ user, deviceID }: { user: User; deviceID: string }) => {
    const persistedAuthDevice = getPersistedAuthDeviceDataByUser({ user });
    // We're only storing one device per user, and to avoid race conditions we need to verify that the persisted device id
    // is the same one (or missing) that we want to remove.
    if (!persistedAuthDevice || persistedAuthDevice.id === deviceID) {
        removeItem(getStorageKey(user.ID));
    }
};

const getDeserializedDeviceSecretData = async (
    serializedDeviceData: SerializedAuthDeviceData
): Promise<DeviceDataSerialized> => {
    const deviceSecretData = await deserializeAuthDeviceSecretData(
        serializedDeviceData.id,
        serializedDeviceData.secret
    );
    return {
        deviceSecretData,
        serializedDeviceData,
    };
};

export const getDeviceSecretDataByUser = async ({ user }: { user: User }) => {
    const serializedDeviceData = getPersistedAuthDeviceDataByUser({ user });
    if (!serializedDeviceData) {
        throw new AuthDeviceNonExistingError();
    }
    const deviceDataSerialized = await getDeserializedDeviceSecretData(serializedDeviceData);
    return deviceDataSerialized.deviceSecretData;
};

export const getAuthDeviceDataByUser = async ({
    user: cachedUser,
    api,
    refreshUser,
}: {
    user: User;
    api: Api;
    refreshUser?: boolean;
}): Promise<DeviceSecretUser> => {
    const serializedDeviceData = getPersistedAuthDeviceDataByUser({ user: cachedUser });
    if (!serializedDeviceData) {
        throw new AuthDeviceNonExistingError();
    }

    const deviceDataSerialized = await getDeserializedDeviceSecretData(serializedDeviceData);
    const { deviceSecretData } = deviceDataSerialized;
    const encryptedSecret = await getEncryptedAuthDeviceSecret({ api, deviceDataSerialized });
    const keyPassword = await getDecryptedAuthDeviceSecret({ encryptedSecret, deviceDataSerialized });

    const user = !refreshUser ? cachedUser : await api<{ User: tsUser }>(getUser()).then(({ User }) => User);
    const armoredPrimaryPrivateKey = user.Keys[0]?.PrivateKey;
    const primaryPrivateKey = await CryptoProxy.importPrivateKey({
        armoredKey: armoredPrimaryPrivateKey,
        passphrase: keyPassword,
    }).catch(noop);

    if (!primaryPrivateKey) {
        throw new AuthDeviceInvalidError(deviceDataSerialized.serializedDeviceData.id, 'Unable to decrypt primary key');
    }

    return {
        serializedDeviceData,
        deviceSecretData,
        keyPassword,
        user,
    };
};

export const getPendingMemberAuthDevices = async ({ api }: { api: Api }) => {
    const { MemberAuthDevices } = await api<{
        MemberAuthDevices: MemberAuthDeviceOutput[];
    }>(getPendingMemberAuthDevicesConfig());
    return MemberAuthDevices;
};

export const getMemberAuthDevice = async ({ api, deviceID }: { api: Api; deviceID: string }) => {
    const { MemberAuthDevice } = await api<{
        MemberAuthDevice: MemberAuthDeviceOutput;
    }>(getMemberAuthDeviceConfig(deviceID));
    return MemberAuthDevice;
};

export const getLocalizedDeviceState = (state: AuthDeviceState) => {
    switch (state) {
        case AuthDeviceState.Active:
            return c('sso: auth device state').t`Active`;
        case AuthDeviceState.Inactive:
            return c('sso: auth device state').t`Inactive`;
        case AuthDeviceState.NoSession:
            return c('sso: auth device state').t`Signed out`;
        case AuthDeviceState.PendingActivation:
            return c('sso: auth device state').t`Pending activation`;
        case AuthDeviceState.PendingAdminActivation:
            return c('sso: auth device state').t`Pending admin activation`;
        case AuthDeviceState.Rejected:
            return c('sso: auth device state').t`Rejected`;
    }
    return c('sso: auth device state').t`Unknown`;
};

export const getAuthDevice = async ({ api, deviceID }: { api: Api; deviceID: string }) => {
    const { AuthDevice } = await api<{ AuthDevice: AuthDeviceOutput }>(getAuthDeviceConfig(deviceID));
    return AuthDevice;
};

export const deleteAuthDevice = async ({
    user,
    api,
    deviceID,
}: {
    // If the deletion of this auth device should happen locally too
    user?: User;
    api: Api;
    deviceID: string;
}) => {
    if (user) {
        removePersistedAuthDeviceDataByUser({ user, deviceID });
    }
    return api(deleteAuthDeviceConfig(deviceID));
};
