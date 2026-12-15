import type { PrivateKeyReference, SessionKey } from '@protontech/crypto';
import { CryptoProxy } from '@protontech/crypto';
import { computeKeyPassword as computeBcryptHash, generateKeySalt as generateBcryptSalt } from '@protontech/crypto/srp';
import { decryptData, deriveKey, encryptData } from '@protontech/crypto/subtle/aesGcm.ts';
import { uint8ArrayToUtf8String, utf8StringToUint8Array } from '@protontech/crypto/utils';
import { c } from 'ttag';

import type { Api } from '@proton/shared/lib/interfaces/Api';
import type { DecryptedKey } from '@proton/shared/lib/interfaces/Key';
import { BASE_PASSWORD_LENGTH } from '@proton/shared/lib/meet/parseMeetingLink';
import { srpGetVerify } from '@proton/shared/lib/srp';
import getRandomString from '@proton/utils/getRandomString';

export const PASSWORD_SEPARATOR = '_';

const MEET_SESSION_KEY_ALGORITHM = 'aes256';

export const deriveEncryptionKeyFromSessionKey = async (sessionKey: SessionKey) => {
    if (sessionKey.algorithm !== MEET_SESSION_KEY_ALGORITHM) {
        throw new Error('Unexpected session key algorithm');
    }

    const encryptionKey = await deriveKey(
        sessionKey.data,
        new Uint8Array(32),
        utf8StringToUint8Array('aeskey.link.meet.proton'),
        { keyUsage: ['decrypt', 'encrypt'] }
    );

    return encryptionKey;
};

const encryptStringWithKey = async (key: CryptoKey, data: string, context: string) => {
    const encryptedData = await encryptData(key, utf8StringToUint8Array(data), utf8StringToUint8Array(context));

    return encryptedData.toBase64();
};

const decryptStringWithKey = async (key: CryptoKey, encryptedData: string, context: string) => {
    const decryptedData = await decryptData(key, Uint8Array.fromBase64(encryptedData), utf8StringToUint8Array(context));

    return uint8ArrayToUtf8String(decryptedData);
};

export const encryptMetadataWithKey = (key: CryptoKey, data: string) =>
    encryptStringWithKey(key, data, 'metadata.meet.proton');

export const decryptMetadataWithKey = (key: CryptoKey, encryptedData: string) =>
    decryptStringWithKey(key, encryptedData, 'metadata.meet.proton');

// Breakout labels and announcements each get their own context, so the server can't show one as the other or as the meeting name
export const encryptBreakoutLabelWithKey = (key: CryptoKey, label: string) =>
    encryptStringWithKey(key, label, 'breakoutlabel.meet.proton');

export const decryptBreakoutLabelWithKey = (key: CryptoKey, encryptedLabel: string) =>
    decryptStringWithKey(key, encryptedLabel, 'breakoutlabel.meet.proton');

export const encryptBreakoutAnnouncementWithKey = (key: CryptoKey, message: string) =>
    encryptStringWithKey(key, message, 'breakoutannouncement.meet.proton');

export const decryptBreakoutAnnouncementWithKey = (key: CryptoKey, encryptedMessage: string) =>
    decryptStringWithKey(key, encryptedMessage, 'breakoutannouncement.meet.proton');

export const encryptDisplayNameWithKey = async (key: CryptoKey, data: string) => {
    const encryptedData = await encryptData(
        key,
        utf8StringToUint8Array(data),
        utf8StringToUint8Array('displayname.meet.proton')
    );

    return encryptedData.toBase64();
};

export const decryptDisplayNameWithKey = async (key: CryptoKey, encryptedData: string) => {
    const encryptedDataUint8Array = Uint8Array.fromBase64(encryptedData);

    const decryptedData = await decryptData(
        key,
        encryptedDataUint8Array,
        utf8StringToUint8Array('displayname.meet.proton')
    );

    return uint8ArrayToUtf8String(decryptedData);
};

interface DecryptSessionKeyParams {
    encryptedSessionKey: string;
    password: string;
    salt: string;
}

let lastSessionKeyPassphrase: { password: string; salt: string; passphrase: Promise<string> } | undefined;

// A join decrypts the same meeting's session key several times, and bcrypt makes each one slow
const computeSessionKeyPassphrase = (password: string, salt: string) => {
    if (lastSessionKeyPassphrase?.password === password && lastSessionKeyPassphrase.salt === salt) {
        return lastSessionKeyPassphrase.passphrase;
    }

    const passphrase = computeBcryptHash(password, salt);
    lastSessionKeyPassphrase = { password, salt, passphrase };

    passphrase.catch(() => {
        if (lastSessionKeyPassphrase?.passphrase === passphrase) {
            lastSessionKeyPassphrase = undefined;
        }
    });

    return passphrase;
};

export const decryptSessionKey = async ({ encryptedSessionKey, password, salt }: DecryptSessionKeyParams) => {
    const sessionKeyPassphrase = await computeSessionKeyPassphrase(password, salt);

    const encryptedSessionKeyData = Uint8Array.fromBase64(encryptedSessionKey);

    const result = await CryptoProxy.decryptSessionKey({
        binaryMessage: encryptedSessionKeyData,
        passwords: [sessionKeyPassphrase],
    });

    return result;
};

interface DecryptMeetingNameParams {
    encryptedSessionKey: string;
    encryptedMeetingName: string;
    salt: string;
    password: string;
}

export const decryptMeetingName = async ({
    encryptedSessionKey,
    encryptedMeetingName,
    salt,
    password,
}: DecryptMeetingNameParams) => {
    const sessionKey = await decryptSessionKey({
        encryptedSessionKey,
        password,
        salt,
    });

    if (!sessionKey) {
        throw new Error(c('Error').t`Failed to decrypt session key`);
    }

    const decryptionKey = await deriveEncryptionKeyFromSessionKey(sessionKey);

    const decryptedMeetingName = await decryptMetadataWithKey(decryptionKey, encryptedMeetingName);

    return decryptedMeetingName;
};

export const encryptMeetingName = async (meetingName: string, sessionKey: SessionKey) => {
    const meetingNameEncryptionKey = await deriveEncryptionKeyFromSessionKey(sessionKey);

    const encryptedMeetingName = await encryptMetadataWithKey(meetingNameEncryptionKey, meetingName);

    return encryptedMeetingName;
};

const encryptMeetingPassword = async (password: string, primaryUserKey: PrivateKeyReference) => {
    const result = await CryptoProxy.encryptMessage({
        textData: password,
        encryptionKeys: [primaryUserKey],
        format: 'armored',
        signingKeys: [primaryUserKey],
        signatureContext: {
            value: 'pw.link.meet.proton',
            critical: true,
        },
    });

    return result.message;
};

export const decryptMeetingPassword = async (
    encryptedPassword: string,
    userKeys: DecryptedKey<PrivateKeyReference>[]
) => {
    const keys = userKeys.map((key) => key.privateKey);

    const result = await CryptoProxy.decryptMessage({
        armoredMessage: encryptedPassword,
        decryptionKeys: keys,
        verificationKeys: keys,
        signatureContext: {
            value: 'pw.link.meet.proton',
            required: true,
        },
        expectSigned: true,
    });

    return result.data;
};

const encryptSessionKey = async (sessionKey: SessionKey, passwordHash: string) => {
    const result = await CryptoProxy.encryptSessionKey({
        ...sessionKey,
        passwords: [passwordHash],
        format: 'binary',
    });

    return result.toBase64();
};

const hashPasswordWithSalt = async (password: string, salt?: string) => {
    const saltForHash = salt || generateBcryptSalt();

    const passwordHash = await computeSessionKeyPassphrase(password, saltForHash);

    return { salt: saltForHash, passwordHash };
};

interface PrepareMeetingCryptoDataParams {
    primaryUserKey?: PrivateKeyReference;
    meetingName: string;
    api: Api;
    noEncryptedPasswordReturn?: boolean;
}

export const prepareMeetingCryptoData = async ({
    primaryUserKey,
    meetingName,
    api,
    noEncryptedPasswordReturn = false,
}: PrepareMeetingCryptoDataParams) => {
    const password = getRandomString(BASE_PASSWORD_LENGTH);

    const { passwordHash, salt } = await hashPasswordWithSalt(password);

    const sessionKey: SessionKey = {
        data: await CryptoProxy.generateSessionKeyForAlgorithm(MEET_SESSION_KEY_ALGORITHM),
        algorithm: MEET_SESSION_KEY_ALGORITHM,
    };

    const encryptedSessionKey = await encryptSessionKey(sessionKey, passwordHash);

    let encryptedPassword = null;

    if (primaryUserKey && !noEncryptedPasswordReturn) {
        encryptedPassword = await encryptMeetingPassword(password, primaryUserKey);
    }

    const {
        Auth: { Salt: urlPasswordSalt, Verifier: srpVerifier, ModulusID: srpModulusID },
    } = await srpGetVerify({ api, credentials: { password: password } });

    const encryptedMeetingName = await encryptMeetingName(meetingName, sessionKey);

    return {
        encryptedMeetingName,
        encryptedSessionKey,
        encryptedPassword,
        urlPasswordSalt,
        srpVerifier,
        srpModulusID,
        salt,
        passwordBase: password,
    };
};
