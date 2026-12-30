import type { KeyTransparencyVerify } from '@proton/key-transparency/interfaces';
import { getActiveAddressKeys } from '@proton/key-transparency/signedKeyList/getActiveKeys';
import type { Address } from '@proton/shared/lib/interfaces/Address';
import type { Api } from '@proton/shared/lib/interfaces/Api';
import type { DecryptedAddressKey, DecryptedKey } from '@proton/shared/lib/interfaces/Key';
import type { KeyGenConfig, KeyGenConfigV6 } from '@proton/shared/lib/interfaces/KeyGenConfig';
import { isKeyGenConfigV6 } from '@proton/shared/lib/keys/keyAlgorithm';

import { createAddressKeyLegacy, createAddressKeyV2 } from '../keys/createAddressKey';
import { getHasMigratedAddressKeys } from '../keys/keyMigration';

interface AddAddressKeysProcessArguments {
    api: Api;
    addressKeys: DecryptedAddressKey[];
    userKeys: DecryptedKey[];
    address: Address;
    addresses: Address[];
    keyGenConfig: KeyGenConfig | KeyGenConfigV6;
    keyPassword: string;
    keyTransparencyVerify: KeyTransparencyVerify;
}

export const addAddressKeysProcess = async ({
    api,
    keyGenConfig,
    addresses,
    address,
    addressKeys,
    userKeys,
    keyPassword,
    keyTransparencyVerify,
}: AddAddressKeysProcessArguments) => {
    const hasMigratedAddressKeys = getHasMigratedAddressKeys(addresses);

    const activeKeys = await getActiveAddressKeys(address.SignedKeyList, addressKeys);

    if (hasMigratedAddressKeys) {
        return createAddressKeyV2({
            api,
            userKeys,
            keyGenConfig,
            activeKeys,
            address,
            keyTransparencyVerify,
        });
    }

    if (isKeyGenConfigV6(keyGenConfig)) {
        throw new Error('Cannot generate v6 keys with non-migrated address');
    }

    return createAddressKeyLegacy({
        api,
        address,
        keyGenConfig,
        passphrase: keyPassword,
        activeKeys,
        keyTransparencyVerify,
    });
};
