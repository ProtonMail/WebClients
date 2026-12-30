import type { PrivateKeyReference } from '@protontech/crypto';

import type { KeyTransparencyVerify } from '@proton/key-transparency/interfaces';
import type { Address } from '@proton/shared/lib/interfaces/Address';
import type { Api } from '@proton/shared/lib/interfaces/Api';
import type { KeyGenConfig } from '@proton/shared/lib/interfaces/KeyGenConfig';
import type { Member } from '@proton/shared/lib/interfaces/Member';

import { getHasMemberMigratedAddressKeys } from './keyMigration';
import { createMemberAddressKeysLegacy, createMemberAddressKeysV2 } from './memberKeys';

type OnUpdateCallback = (ID: string, update: { status: 'loading' | 'error' | 'ok'; result?: string }) => void;

interface MissingKeysMemberProcessArguments {
    api: Api;
    keyGenConfig: KeyGenConfig;
    onUpdate?: OnUpdateCallback;
    organizationKey: PrivateKeyReference;
    ownerAddresses: Address[];
    member: Member;
    // From getDecryptedPrimaryMemberKey, before the addresses were created
    memberUserKey: PrivateKeyReference;
    memberAddresses: Address[];
    memberAddressesToGenerate: Address[];
    keyTransparencyVerify: KeyTransparencyVerify;
}

export const missingKeysMemberProcess = async ({
    api,
    keyGenConfig,
    onUpdate,
    ownerAddresses,
    member,
    memberUserKey,
    memberAddresses,
    memberAddressesToGenerate,
    organizationKey,
    keyTransparencyVerify,
}: MissingKeysMemberProcessArguments) => {
    const hasMigratedAddressKeys = getHasMemberMigratedAddressKeys(memberAddresses, ownerAddresses);

    return Promise.all(
        memberAddressesToGenerate.map(async (memberAddress) => {
            try {
                onUpdate?.(memberAddress.ID, { status: 'loading' });

                if (hasMigratedAddressKeys) {
                    await createMemberAddressKeysV2({
                        api,
                        member,
                        memberAddress,
                        memberAddressKeys: [], // The addresses to generate have no keys yet
                        keyGenConfig,
                        memberUserKey,
                        organizationKey,
                        keyTransparencyVerify,
                    });
                } else {
                    await createMemberAddressKeysLegacy({
                        api,
                        member,
                        memberAddress,
                        memberAddressKeys: [], // The addresses to generate have no keys yet
                        keyGenConfig,
                        memberUserKey,
                        organizationKey,
                        keyTransparencyVerify,
                    });
                }

                onUpdate?.(memberAddress.ID, { status: 'ok' });

                return { type: 'ok' };
            } catch (e: any) {
                onUpdate?.(memberAddress.ID, { status: 'error', result: e.message });
                return { type: 'error', e };
            }
        })
    );
};
