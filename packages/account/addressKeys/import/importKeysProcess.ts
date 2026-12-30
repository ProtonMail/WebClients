import type { PrivateKeyReferenceV4, PrivateKeyReferenceV6 } from '@protontech/crypto';
import { CryptoProxy } from '@protontech/crypto';

import type { KeyTransparencyVerify } from '@proton/key-transparency/interfaces';
import {
    getActiveAddressKeys,
    getActiveKeyObject,
    getNormalizedActiveAddressKeys,
    getPrimaryFlag,
} from '@proton/key-transparency/signedKeyList/getActiveKeys';
import { getSignedKeyListWithDeferredPublish } from '@proton/key-transparency/signedKeyList/signedKeyList';
import { createAddressKeyRouteV2 } from '@proton/shared/lib/api/keys';
import type { Address } from '@proton/shared/lib/interfaces/Address';
import type { Api } from '@proton/shared/lib/interfaces/Api';
import {
    type ActiveKeyWithVersion,
    type DecryptedAddressKey,
    type DecryptedKey,
    isActiveKeyV6,
} from '@proton/shared/lib/interfaces/Key';
import { getPrimaryKey } from '@proton/shared/lib/keys/getPrimaryKey';
import { getDefaultKeyFlags } from '@proton/shared/lib/keys/keyFlags';

import { generateAddressKeyTokens } from '../../keys/addressKeyTokens';
import { getInactiveKeys } from '../../keys/getInactiveKeys';
import { getHasMigratedAddressKeys } from '../../keys/keyMigration';
import type { ReactivateKeysResult } from '../../keys/reactivation/interface';
import { reactivateAddressKeysV2 } from '../../keys/reactivation/reactivateKeysProcess';
import { getFilteredImportRecords } from './helper';
import type { ImportKeyData } from './interface';

interface Arguments {
    api: Api;
    keyImportRecords: ImportKeyData[];
    address: Address;
    addressKeys: DecryptedAddressKey[];
    addresses: Address[];
    userKeys: DecryptedKey[];
    keyTransparencyVerify: KeyTransparencyVerify;
}

type ImportKeysResult = ReactivateKeysResult;

export const importKeysProcess = async ({
    api,
    keyImportRecords,
    address,
    addressKeys,
    addresses,
    userKeys,
    keyTransparencyVerify,
}: Arguments) => {
    if (!getHasMigratedAddressKeys(addresses)) {
        // this should be unreachable migration runs on either on login or password reset
        throw new Error('Migrated address keys expected');
    }
    const userKey = getPrimaryKey(userKeys)?.privateKey;
    if (!userKey) {
        throw new Error('Missing primary private user key');
    }

    const activeKeys = await getActiveAddressKeys(address.SignedKeyList, addressKeys);
    const activeKeysList = [...activeKeys.v4, ...activeKeys.v6];
    const inactiveKeys = await getInactiveKeys(address.Keys, activeKeysList);
    const result: ImportKeysResult = {
        details: [],
    };

    const [keysToReactivate, keysToImport, existingKeys] = getFilteredImportRecords(
        keyImportRecords,
        activeKeysList,
        inactiveKeys
    );

    existingKeys.forEach((keyImportRecord) => {
        result.details.push({ id: keyImportRecord.id, error: new Error('Key already active'), type: 'error' });
    });

    let mutableActiveKeys = activeKeys;

    for (const keyImportRecord of keysToImport) {
        try {
            const { privateKey } = keyImportRecord;

            const { token, encryptedToken, signature } = await generateAddressKeyTokens(userKey);
            const privateKeyArmored = await CryptoProxy.exportPrivateKey({
                privateKey,
                passphrase: token,
            });

            // since we already have the armored private key, we avoid calling the
            // `toPublicKeyReference` helper which internally re-exports the key
            const publicKey = await CryptoProxy.importPublicKey({ armoredKey: privateKeyArmored });
            const newActiveKey = (await getActiveKeyObject(
                privateKey as PrivateKeyReferenceV4 | PrivateKeyReferenceV6,
                publicKey,
                {
                    ID: 'tmp',
                    // Do not set v6 as primary automatically (doing so would fail if forwarding is setup)
                    primary: privateKey.isPrivateKeyV6() ? 0 : getPrimaryFlag(mutableActiveKeys.v4),
                    flags: getDefaultKeyFlags(address),
                }
            )) as ActiveKeyWithVersion;
            const toNormalize = isActiveKeyV6(newActiveKey)
                ? { v4: [...mutableActiveKeys.v4], v6: [...mutableActiveKeys.v6, newActiveKey] }
                : { v4: [...mutableActiveKeys.v4, newActiveKey], v6: [...mutableActiveKeys.v6] };
            const updatedActiveKeys = getNormalizedActiveAddressKeys(address, toNormalize);
            const [SignedKeyList, onSKLPublishSuccess] = await getSignedKeyListWithDeferredPublish(
                updatedActiveKeys,
                address,
                keyTransparencyVerify
            );

            const { Key } = await api(
                createAddressKeyRouteV2({
                    AddressID: address.ID,
                    Primary: newActiveKey.primary,
                    PrivateKey: privateKeyArmored,
                    SignedKeyList,
                    Signature: signature,
                    Token: encryptedToken,
                })
            );
            // Only once the SKL is successfully posted we add it to the KT commit state.
            await onSKLPublishSuccess();

            // Mutably update the key with the latest value from the real ID.
            newActiveKey.ID = Key.ID;

            mutableActiveKeys = updatedActiveKeys;

            result.details.push({ id: keyImportRecord.id, type: 'success' });
        } catch (e: any) {
            result.details.push({ id: keyImportRecord.id, error: e, type: 'error' });
        }
    }

    const reactivationResult = await reactivateAddressKeysV2({
        api,
        address,
        activeKeys: mutableActiveKeys,
        userKey,
        keysToReactivate,
        keyTransparencyVerify,
    });

    return {
        details: [...reactivationResult.result.details, ...result.details],
    };
};
