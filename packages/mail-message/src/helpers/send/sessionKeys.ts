import type { PublicKeyReference, SessionKey } from '@protontech/crypto';
import { CryptoProxy } from '@protontech/crypto';

import type { Attachment } from '@proton/shared/lib/interfaces/mail/Message';

export interface AttachmentKeys {
    Attachment: Attachment;
    SessionKey: SessionKey;
}

export const packToBase64 = ({ data, algorithm: Algorithm = 'aes256' }: SessionKey) => {
    return { Key: data.toBase64(), Algorithm };
};

export const encryptKeyPacket = async ({
    sessionKeys = [],
    publicKeys = [],
    passwords = [],
}: {
    sessionKeys?: SessionKey[];
    publicKeys?: PublicKeyReference[];
    passwords?: string[];
}) =>
    Promise.all(
        sessionKeys.map(async (sessionKey) => {
            const encryptedSessionKey = await CryptoProxy.encryptSessionKey({
                data: sessionKey.data,
                algorithm: sessionKey.algorithm,
                encryptionKeys: publicKeys,
                passwords,
                format: 'binary',
            });
            return encryptedSessionKey.toBase64();
        })
    );

export const generateAES256SessionKey = async (): Promise<SessionKey> => ({
    algorithm: 'aes256',
    data: await CryptoProxy.generateSessionKeyForAlgorithm('aes256'),
});
