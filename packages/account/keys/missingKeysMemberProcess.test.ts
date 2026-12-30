// @vitest-environment happy-dom
import { CryptoProxy } from '@protontech/crypto';

import { DEFAULT_KEYGEN_TYPE, KEYGEN_CONFIGS } from '@proton/shared/lib/constants';
import type { Address } from '@proton/shared/lib/interfaces/Address';
import type { Api } from '@proton/shared/lib/interfaces/Api';
import type { Member } from '@proton/shared/lib/interfaces/Member';

import '../testing/setupCryptoProxy';
import { missingKeysMemberProcess } from './missingKeysMemberProcess';

const migratedAddress = { Keys: [{ Token: 'token', Signature: 'signature' }] } as Address;

describe('missingKeysMemberProcess', () => {
    it.each([
        { name: 'migrated', ownerAddresses: [migratedAddress] },
        { name: 'legacy', ownerAddresses: [] },
    ])('only queues the signed key list the server accepted ($name keys)', async ({ ownerAddresses }) => {
        const [memberUserKey, organizationKey] = await Promise.all([
            CryptoProxy.generateKey({ userIDs: { name: 'member' } }),
            CryptoProxy.generateKey({ userIDs: { name: 'organization' } }),
        ]);
        const [successfulAddress, failedAddress] = [
            { ID: 'address-1', Email: 'one@proton.test', Keys: [], SignedKeyList: null },
            { ID: 'address-2', Email: 'two@proton.test', Keys: [], SignedKeyList: null },
        ] as unknown as Address[];
        const error = new Error('Failed address');
        const api = vi.fn(async ({ data }) => {
            if (data.AddressID === failedAddress.ID) {
                throw error;
            }
            return { MemberKey: { ID: 'key-1' } };
        });
        const keyTransparencyVerify = vi.fn(async () => {});

        const result = await missingKeysMemberProcess({
            api: api as Api,
            keyGenConfig: KEYGEN_CONFIGS[DEFAULT_KEYGEN_TYPE],
            organizationKey,
            ownerAddresses,
            member: { ID: 'member' } as Member,
            memberUserKey,
            memberAddresses: [successfulAddress, failedAddress],
            memberAddressesToGenerate: [successfulAddress, failedAddress],
            keyTransparencyVerify,
        });

        expect(result).toEqual([{ type: 'ok' }, { type: 'error', e: error }]);
        const sentRequest = api.mock.calls.find(([{ data }]) => data.AddressID === successfulAddress.ID)?.[0];
        expect(sentRequest.data.SignedKeyList).toEqual({ Data: expect.any(String), Signature: expect.any(String) });
        expect(keyTransparencyVerify).toHaveBeenCalledExactlyOnceWith(
            successfulAddress,
            sentRequest.data.SignedKeyList,
            expect.anything()
        );
    });
});
