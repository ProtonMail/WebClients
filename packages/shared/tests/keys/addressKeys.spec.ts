import { generateAddressKey } from '../../lib/keys/addressKeys';

describe('address keys', () => {
    it('should throw if generated key cannot decrypt', async () => {
        await expect(
            generateAddressKey({
                passphrase: '123',
                keyGenConfig: {
                    // @ts-expect-error option not declared, only needed for this test
                    subkeys: [],
                },
            })
        ).rejects.toThrow(/Unexpected key generation issue/);
    });
});
