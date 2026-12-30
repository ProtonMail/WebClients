import { CryptoProxy } from '@protontech/crypto';

import { createUserKeyRoute, replaceAddressTokens } from '@proton/shared/lib/api/keys';
import { activatePasswordlessKey } from '@proton/shared/lib/api/members';
import { DEFAULT_KEYGEN_TYPE, KEYGEN_CONFIGS } from '@proton/shared/lib/constants';
import type { Address } from '@proton/shared/lib/interfaces/Address';
import type { Api } from '@proton/shared/lib/interfaces/Api';
import type { DecryptedKey } from '@proton/shared/lib/interfaces/Key';
import type { KeyGenConfig, KeyGenConfigV6 } from '@proton/shared/lib/interfaces/KeyGenConfig';
import type { CachedOrganizationKey } from '@proton/shared/lib/interfaces/OrganizationKey';
import type { UserModel } from '@proton/shared/lib/interfaces/User';
import { getIsPasswordless } from '@proton/shared/lib/keys/getDecryptedOrganizationKey';
import { splitKeys } from '@proton/shared/lib/keys/keys';
import { generateUserKey } from '@proton/shared/lib/keys/userKeys';
import noop from '@proton/utils/noop';

import { getReplacedAddressKeyTokens } from '../keys/addressKeyTokens';
import { getHasMigratedAddressKeys } from '../keys/keyMigration';
import { reencryptOrganizationToken } from '../keys/organizationKeyToken';
import { storeDeviceRecovery } from '../recoveryFile/deviceRecovery';

interface AddUserKeysProcessArguments {
    api: Api;
    keyGenConfig?: KeyGenConfig | KeyGenConfigV6;
    user: UserModel;
    userKeys: DecryptedKey[];
    addresses: Address[];
    passphrase: string;
    isDeviceRecoveryAvailable?: boolean;
    isDeviceRecoveryEnabled?: boolean;
    organizationKey?: CachedOrganizationKey;
    persistPasswordScope?: boolean;
}

export const addUserKeysProcess = async ({
    api,
    keyGenConfig = KEYGEN_CONFIGS[DEFAULT_KEYGEN_TYPE],
    user,
    userKeys,
    addresses,
    passphrase,
    organizationKey,
    isDeviceRecoveryAvailable,
    isDeviceRecoveryEnabled,
    persistPasswordScope,
}: AddUserKeysProcessArguments) => {
    const { privateKey, privateKeyArmored } = await generateUserKey({
        passphrase,
        keyGenConfig,
    });

    await api(
        createUserKeyRoute({
            Primary: 1,
            PrivateKey: privateKeyArmored,
            PersistPasswordScope: persistPasswordScope,
        })
    );

    const splitUserKeys = splitKeys(userKeys);

    if (getHasMigratedAddressKeys(addresses)) {
        const replacedResult = await getReplacedAddressKeyTokens({
            privateKeys: splitUserKeys.privateKeys,
            addresses,
            privateKey,
        });
        if (replacedResult.AddressKeyTokens.length) {
            await api(replaceAddressTokens(replacedResult)).catch(/*ignore failures */ noop);
        }
    }

    if (getIsPasswordless(organizationKey?.Key) && organizationKey?.privateKey) {
        const result = await reencryptOrganizationToken({
            Token: organizationKey.Key.Token,
            encryptionKey: privateKey,
            signingKey: privateKey,
            decryptionKeys: splitUserKeys.privateKeys,
        });
        await api(
            activatePasswordlessKey({
                TokenKeyPacket: result.keyPacket,
                Signature: result.signature,
            })
        ).catch(/*ignore failures */ noop);
    }

    // Store a new device recovery immediately to avoid having the storing trigger asynchronously which would cause red notification flashes
    if (isDeviceRecoveryAvailable && isDeviceRecoveryEnabled) {
        // since we already have the armored private key, we avoid calling the
        // `toPublicKeyReference` helper which internally re-exports the key
        const publicKey = await CryptoProxy.importPublicKey({ armoredKey: privateKeyArmored });
        await storeDeviceRecovery({
            api,
            user,
            userKeys: [{ ID: 'tmp-id', privateKey, publicKey }, ...userKeys],
        });
    }

    return privateKey;
};
