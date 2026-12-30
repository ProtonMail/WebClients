// @vitest-environment happy-dom
import { CryptoProxy } from '@protontech/crypto';

import '../testing/setupCryptoProxy';
import { parseArmoredKeys, parseKeys } from './parseKeys';

const INVALID_KEY = `-----BEGIN PGP PUBLIC KEY BLOCK-----
Version: OpenPGP.js v4.2.2
Comment: https://openpgpjs.org

=twTO
-----END PGP PUBLIC KEY BLOCK-----`;

const KEY_DATA2 = `-----BEGIN PGP PUBLIC KEY BLOCK-----
Version: OpenPGP.js v4.2.2
Comment: https://openpgpjs.org

=
-----END PGP PUBLIC KEY BLOCK-----`;

describe('parse keys', () => {
    it('should parse key', () => {
        const parsedKeys = parseArmoredKeys(INVALID_KEY);
        expect(parsedKeys).toEqual([INVALID_KEY]);
    });

    it('should parse multiple keys', () => {
        const parsedKeys = parseArmoredKeys(`
            ${INVALID_KEY}

            random data
            foo
            ${KEY_DATA2}
        `);
        expect(parsedKeys).toEqual([INVALID_KEY, KEY_DATA2]);
    });

    it('should handle invalid keys', async () => {
        const parsedKeys = await parseKeys([INVALID_KEY]);
        expect(parsedKeys).toEqual([]);
    });

    it('should handle valid keys', async () => {
        const privateKey = await CryptoProxy.generateKey({ userIDs: { name: 'UserID' } });
        const armoredKey = await CryptoProxy.exportPrivateKey({ privateKey, passphrase: 'passphrase' });

        const parsedKeys = await parseKeys([armoredKey]);
        expect(parsedKeys).toEqual([
            expect.objectContaining({
                armoredKey: armoredKey.trim(),
                fingerprint: privateKey.getFingerprint(),
                keyIsPrivate: true,
            }),
        ]);
    });
});
