import { generateKey } from '@protontech/crypto/subtle/aesGcm.ts';

import logger from '../logger';
import type { StorageKeyAdapter } from './types';
import { StorageKeyError, StorageKeySource } from './types';

export const createFallbackAdapter = () => {
    const adapter: StorageKeyAdapter = {
        type: StorageKeySource.FALLBACK,
        upgrade: StorageKeySource.KEYRING,

        /** Asserts that the key reference holds the unsafe_key key data */
        read: async (ref) => {
            if (ref.unsafe_key === undefined) return { ok: false, retryable: false, error: StorageKeyError.CORRUPTED };
            return { ok: true, key: ref.unsafe_key };
        },

        generate: async () => {
            logger.info('[adapter::fallback] generating fallback key');
            return { ok: true, key: generateKey() };
        },

        /** The key lives in the IDB key reference, which is replaced on rotation */
        remove: async () => {},
    };

    return adapter;
};
