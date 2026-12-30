import type { SessionKey } from '@protontech/crypto';

export const toSessionKey = (decryptedKeyPacket: string): SessionKey => {
    return { algorithm: 'aes256', data: Uint8Array.fromBase64(decryptedKeyPacket) };
};
