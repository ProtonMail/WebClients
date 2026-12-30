import { CryptoProxy } from '@protontech/crypto';
import { Api as CryptoApi } from '@protontech/crypto/proxy/endpoint/api.ts';

import { API_KEY_SOURCE, RECIPIENT_TYPES } from '@proton/shared/lib/constants';
import { ExpiredPublicKey, SignOnlyPublicKey, ValidPublicKey } from '@proton/shared/tests/keys/keys.data';

import { getContactPublicKeyModel } from './contactPublicKeyModel';

CryptoProxy.setEndpoint(new CryptoApi(), (endpoint) => endpoint.clearKeyStore());

describe('get contact public key model', () => {
    const publicKeyConfig = {
        emailAddress: '',
        apiKeysConfig: {
            Keys: [],
            publicKeys: [],
            SignedKeyList: null,
        },
        preferV6Keys: false,
    };

    it('should mark valid key as capable of encryption', async () => {
        const publicKey = await CryptoProxy.importPublicKey({ armoredKey: ValidPublicKey });
        const contactModel = await getContactPublicKeyModel({
            ...publicKeyConfig,
            pinnedKeysConfig: {
                pinnedKeys: [publicKey],
                isContact: true,
            },
        });
        const fingerprint = publicKey.getFingerprint();
        expect(contactModel.encryptionCapableFingerprints.has(fingerprint)).toBe(true);
    });

    it('should mark expired key as incapable of encryption', async () => {
        const publicKey = await CryptoProxy.importPublicKey({ armoredKey: ExpiredPublicKey });
        const contactModel = await getContactPublicKeyModel({
            ...publicKeyConfig,
            pinnedKeysConfig: {
                pinnedKeys: [publicKey],
                isContact: true,
            },
        });
        const fingerprint = publicKey.getFingerprint();
        expect(contactModel.encryptionCapableFingerprints.has(fingerprint)).toBe(false);
    });

    it('should mark sign-only as incapable of encryption', async () => {
        const publicKey = await CryptoProxy.importPublicKey({ armoredKey: SignOnlyPublicKey });
        const contactModel = await getContactPublicKeyModel({
            ...publicKeyConfig,
            pinnedKeysConfig: {
                pinnedKeys: [publicKey],
                isContact: true,
            },
        });
        const fingerprint = publicKey.getFingerprint();
        expect(contactModel.encryptionCapableFingerprints.has(fingerprint)).toBe(false);
    });

    it('should determine encryption flag based on `encryptToPinned` when pinned keys are present', async () => {
        const publicKey = await CryptoProxy.importPublicKey({ armoredKey: ValidPublicKey });
        const contactModel = await getContactPublicKeyModel({
            ...publicKeyConfig,
            apiKeysConfig: {
                publicKeys: [{ publicKey, armoredKey: '', flags: 1, primary: 1, source: API_KEY_SOURCE.WKD }],
            },
            pinnedKeysConfig: {
                pinnedKeys: [publicKey],
                encryptToPinned: false,
                encryptToUntrusted: true,
                isContact: true,
            },
        });
        expect(contactModel.encrypt).toBe(false);
    });

    it('should determine encryption flag based on `encryptToUntrusted` when only API keys are present', async () => {
        const publicKey = await CryptoProxy.importPublicKey({ armoredKey: ValidPublicKey });
        const contactModel = await getContactPublicKeyModel({
            ...publicKeyConfig,
            apiKeysConfig: {
                publicKeys: [{ publicKey, armoredKey: '', flags: 1, primary: 1, source: API_KEY_SOURCE.WKD }],
            },
            pinnedKeysConfig: {
                pinnedKeys: [],
                encryptToPinned: false,
                encryptToUntrusted: true,
                isContact: true,
            },
        });
        expect(contactModel.encrypt).toBe(true);
    });

    it('should set the encryption flag when pinned keys are present and `encryptToPinned` is missing', async () => {
        const publicKey = await CryptoProxy.importPublicKey({ armoredKey: ValidPublicKey });
        const contactModel = await getContactPublicKeyModel({
            ...publicKeyConfig,
            apiKeysConfig: {
                publicKeys: [{ publicKey, armoredKey: '', flags: 1, primary: 1, source: API_KEY_SOURCE.WKD }],
            },
            pinnedKeysConfig: {
                pinnedKeys: [publicKey],
                // encryptToPinned: undefined,
                encryptToUntrusted: false,
                isContact: true,
            },
        });
        expect(contactModel.encrypt).toBe(true);
    });

    it('should not determine encryption flag based on `encryptToUntrusted` if API keys are missing', async () => {
        const contactModel = await getContactPublicKeyModel({
            ...publicKeyConfig,
            apiKeysConfig: {
                publicKeys: [],
            },
            pinnedKeysConfig: {
                pinnedKeys: [],
                // encryptToPinned: undefined,
                encryptToUntrusted: true,
                isContact: true,
            },
        });
        expect(contactModel.encrypt).toBeUndefined();
    });

    it('should not determine encryption flag based on `encryptToUntrusted` for internal users', async () => {
        const publicKey = await CryptoProxy.importPublicKey({ armoredKey: ValidPublicKey });
        const contactModel = await getContactPublicKeyModel({
            ...publicKeyConfig,
            apiKeysConfig: {
                ...publicKeyConfig,
                RecipientType: RECIPIENT_TYPES.TYPE_INTERNAL,
                publicKeys: [{ publicKey, armoredKey: '', flags: 1, primary: 1, source: API_KEY_SOURCE.PROTON }],
            },
            pinnedKeysConfig: {
                pinnedKeys: [publicKey],
                // encryptToPinned: undefined,
                encryptToUntrusted: false,
                isContact: true,
            },
        });
        expect(contactModel.encrypt).toBe(true);
    });
});
