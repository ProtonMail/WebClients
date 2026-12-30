import type { KeyTransparencyVerify } from '@proton/key-transparency/interfaces';
import {
    getActiveAddressKeys,
    getNormalizedActiveAddressKeys,
} from '@proton/key-transparency/signedKeyList/getActiveKeys';
import { getSignedKeyListWithDeferredPublish } from '@proton/key-transparency/signedKeyList/signedKeyList';
import { removeAddressKeyRoute, setKeyFlagsRoute, setKeyPrimaryRoute } from '@proton/shared/lib/api/keys';
import type { Address } from '@proton/shared/lib/interfaces/Address';
import type { Api } from '@proton/shared/lib/interfaces/Api';
import type { ActiveKeyWithVersion, DecryptedAddressKey } from '@proton/shared/lib/interfaces/Key';
import { getDefaultKeyFlags } from '@proton/shared/lib/keys/keyFlags';

import { type FlagAction, getNewAddressKeyFlags } from '../keys/getNewAddressKeyFlags';

export const setPrimaryAddressKey = async ({
    api,
    address,
    addressKeys,
    addressKeyID,
    keyTransparencyVerify,
}: {
    api: Api;
    address: Address;
    addressKeys: DecryptedAddressKey[];
    addressKeyID: string;
    keyTransparencyVerify: KeyTransparencyVerify;
}) => {
    const activeKeys = await getActiveAddressKeys(address.SignedKeyList, addressKeys);
    const oldActiveKeyV4 = activeKeys.v4.find(({ ID: otherID }) => addressKeyID === otherID);
    const oldActiveKeyV6 = oldActiveKeyV4
        ? undefined
        : activeKeys.v6.find(({ ID: otherID }) => addressKeyID === otherID);

    if (!oldActiveKeyV4 && !oldActiveKeyV6) {
        throw new Error('Cannot set primary key');
    }
    const getKeysWithUpdatedPrimaryFlag = <V extends ActiveKeyWithVersion>(keys: V[], newPrimaryID: string) =>
        keys
            .map((activeKey) => {
                return {
                    ...activeKey,
                    primary: activeKey.ID === newPrimaryID ? 1 : 0,
                } as const;
            })
            .sort((a, b) => b.primary - a.primary);
    const updatedActiveKeys = getNormalizedActiveAddressKeys(address, {
        v4: oldActiveKeyV4 ? getKeysWithUpdatedPrimaryFlag(activeKeys.v4, addressKeyID) : [...activeKeys.v4],
        v6: oldActiveKeyV6 ? getKeysWithUpdatedPrimaryFlag(activeKeys.v6, addressKeyID) : [...activeKeys.v6],
    });
    const [signedKeyList, onSKLPublishSuccess] = await getSignedKeyListWithDeferredPublish(
        updatedActiveKeys,
        address,
        keyTransparencyVerify
    );
    await api(setKeyPrimaryRoute({ ID: addressKeyID, SignedKeyList: signedKeyList, Primary: 1 }));
    await onSKLPublishSuccess();
    const newActivePrimaryKey = oldActiveKeyV4
        ? updatedActiveKeys.v4.find((activeKey) => activeKey.ID === addressKeyID)!!
        : updatedActiveKeys.v6.find((activeKey) => activeKey.ID === addressKeyID)!!;
    const oldActiveKeys = activeKeys;
    return [newActivePrimaryKey, updatedActiveKeys, oldActiveKeys] as const;
};

/**
 * Unset the primary status of a v6 primary key.
 * This is currently needed for setting up E2EE forwarding.
 */
export const unsetV6PrimaryAddressKey = async (
    api: Api,
    address: Address,
    keys: DecryptedAddressKey[],
    ID: string,
    keyTransparencyVerify: KeyTransparencyVerify
) => {
    const activeKeys = await getActiveAddressKeys(address.SignedKeyList, keys);
    const existingV6PrimaryKey = activeKeys.v6.find(({ ID: otherID, primary }) => ID === otherID && primary === 1);

    if (!existingV6PrimaryKey) {
        throw new Error('Cannot unset v6 primary key');
    }

    const updatedActiveKeys = getNormalizedActiveAddressKeys(address, {
        v4: [...activeKeys.v4],
        v6: activeKeys.v6.map((activeKey) => ({
            ...activeKey,
            primary: 0, // none of the v6 primary keys is primary; leave order as-is
        })),
    });
    const [signedKeyList, onSKLPublishSuccess] = await getSignedKeyListWithDeferredPublish(
        updatedActiveKeys,
        address,
        keyTransparencyVerify
    );
    await api(setKeyPrimaryRoute({ ID, SignedKeyList: signedKeyList, Primary: 0 }));
    await onSKLPublishSuccess();
    const oldActiveKeys = activeKeys;
    return [updatedActiveKeys, oldActiveKeys] as const;
};

export const deleteAddressKey = async (
    api: Api,
    address: Address,
    keys: DecryptedAddressKey[],
    ID: string,
    keyTransparencyVerify: KeyTransparencyVerify
) => {
    const activeKeys = await getActiveAddressKeys(address.SignedKeyList, keys);
    const oldActiveKeyV4 = activeKeys.v4.find(({ ID: otherID }) => ID === otherID);
    const oldActiveKeyV6 = oldActiveKeyV4 ? undefined : activeKeys.v6.find(({ ID: otherID }) => ID === otherID);

    if (oldActiveKeyV4?.primary || oldActiveKeyV6?.primary) {
        throw new Error('Cannot delete primary key');
    }
    const updatedActiveKeys = getNormalizedActiveAddressKeys(address, {
        v4: oldActiveKeyV4 ? activeKeys.v4.filter(({ ID: otherID }) => ID !== otherID) : activeKeys.v4,
        v6: oldActiveKeyV6 ? activeKeys.v6.filter(({ ID: otherID }) => ID !== otherID) : activeKeys.v6,
    });
    const [signedKeyList, onSKLPublishSuccess] = await getSignedKeyListWithDeferredPublish(
        updatedActiveKeys,
        address,
        keyTransparencyVerify
    );
    await api(removeAddressKeyRoute({ ID, SignedKeyList: signedKeyList }));
    await onSKLPublishSuccess();
};

export const setAddressKeyFlags = async ({
    api,
    address,
    keyTransparencyVerify,
    flagAction,
    addressKeys,
    addressKeyID,
}: {
    api: Api;
    address: Address;
    addressKeys: DecryptedAddressKey[];
    addressKeyID: string;
    flagAction: FlagAction;
    keyTransparencyVerify: KeyTransparencyVerify;
}) => {
    const activeKeys = await getActiveAddressKeys(address.SignedKeyList, addressKeys);
    const setFlags = <V extends ActiveKeyWithVersion>(activeKey: V) => {
        if (activeKey.ID === addressKeyID) {
            return {
                ...activeKey,
                flags: getNewAddressKeyFlags(activeKey.flags, flagAction),
            };
        }
        return activeKey;
    };

    const updatedActiveKeys = getNormalizedActiveAddressKeys(address, {
        v4: activeKeys.v4.map(setFlags),
        v6: activeKeys.v6.map(setFlags),
    });
    const flags =
        // Either the key is a decrypted v4 key, with a new computed flag
        updatedActiveKeys.v4.find((activeKey) => activeKey.ID === addressKeyID)?.flags ??
        // Or the key is a decrypted v6 key, with a new computed flag
        updatedActiveKeys.v6.find((activeKey) => activeKey.ID === addressKeyID)?.flags ??
        // Or the key is not decrypted and thus not in the active list of keys, in which case it falls back to the previous flags
        // from the key object itself, or a default value from which it computes a new flag.
        getNewAddressKeyFlags(
            address.Keys.find(({ ID: otherID }) => addressKeyID === otherID)?.Flags ?? getDefaultKeyFlags(address),
            flagAction
        );

    const [signedKeyList, onSKLPublishSuccess] = await getSignedKeyListWithDeferredPublish(
        updatedActiveKeys,
        address,
        keyTransparencyVerify
    );
    await api(setKeyFlagsRoute({ ID: addressKeyID, Flags: flags, SignedKeyList: signedKeyList }));
    await onSKLPublishSuccess();
};
