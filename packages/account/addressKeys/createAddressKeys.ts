import type { PrivateKeyReference } from '@protontech/crypto';
import type { ThunkAction, UnknownAction } from '@reduxjs/toolkit';

import { createKTVerifier } from '@proton/key-transparency/helpers/createKTVerifier';
import type { ProtonThunkArguments } from '@proton/redux-shared-store-types/interface';
import { CacheType } from '@proton/redux-utilities/interface';
import { getSilentApi } from '@proton/shared/lib/api/helpers/customConfig';
import { DEFAULT_KEYGEN_TYPE, KEYGEN_CONFIGS, MEMBER_PRIVATE } from '@proton/shared/lib/constants';
import type { Address } from '@proton/shared/lib/interfaces/Address';
import type { Member } from '@proton/shared/lib/interfaces/Member';
import type { UserModel } from '@proton/shared/lib/interfaces/User';

import { type AddressesState, addressesThunk } from '../addresses';
import {
    getCanGenerateMemberKeys,
    getDecryptedPrimaryMemberKey,
    getShouldSetupMemberKeys,
    setupMemberKeys,
} from '../keys/memberKeys';
import { missingKeysMemberProcess } from '../keys/missingKeysMemberProcess';
import type { KtState } from '../kt';
import { getKTActivation } from '../kt/actions';
import { type MemberState, memberThunk } from '../member';
import { type MembersState, getMemberAddresses, upsertMember } from '../members';
import { getMember } from '../members/getMember';
import type { OrganizationState } from '../organization';
import type { OrganizationKeyState } from '../organizationKey';
import { getUsableOrganizationKeyThunk } from '../organizationKey/actions';
import { type UserState, userThunk } from '../user';
import { type UserKeysState, userKeysThunk } from '../userKeys';
import { type UserSettingsState, userSettingsThunk } from '../userSettings';
import { missingKeysSelfProcess } from './missingKeysSelfProcess';

export type AddressKeyCreationRequiredState = KtState &
    UserState &
    OrganizationState &
    OrganizationKeyState &
    MembersState &
    AddressesState &
    UserKeysState &
    MemberState &
    UserSettingsState;

type AddressKeyCreationPayload =
    | {
          type: 'user';
          payload: {
              user: UserModel;
              setupUserKeys: boolean;
          };
      }
    | {
          type: 'private-member';
          payload: {
              member: Member;
          };
      }
    | {
          type: 'non-private-member';
          payload: {
              member: Member;
              keys:
                  | {
                        // A member without keys gets them, protected by this password
                        type: 'setup';
                        password: string;
                        organizationKey: PrivateKeyReference;
                    }
                  | {
                        // A member with keys gets address keys, made with its decrypted key
                        type: 'generate';
                        memberUserKey: PrivateKeyReference;
                        organizationKey: PrivateKeyReference;
                    }
                  | {
                        // An SSO member without keys the organization can read gets them when setting up its own
                        type: 'none';
                    };
          };
      };

export const getCreateAddressKeysPayload = ({
    member: maybeMember,
    password: memberPassword,
}: {
    member?: Member; // Undefined is self
    password?: string; // Plaintext password to set up the member (if needed)
} = {}): ThunkAction<
    Promise<AddressKeyCreationPayload>,
    AddressKeyCreationRequiredState,
    ProtonThunkArguments,
    UnknownAction
> => {
    return async (dispatch, _) => {
        const user = await dispatch(userThunk());

        // If it's intended for SELF, AND it's a private user, we can go ahead and generate.
        if ((!maybeMember || maybeMember.Self) && user.Private === MEMBER_PRIVATE.UNREADABLE) {
            const userKeys = await dispatch(userKeysThunk());
            if (user.Keys.length && !userKeys.length) {
                throw new Error('Invalid user keys state');
            }
            return {
                type: 'user',
                payload: {
                    user,
                    setupUserKeys: !user.Keys.length,
                },
            } as const;
        }

        let member = maybeMember;
        // If it's for self, and it's a non-private user, we _need_ the member object to proceed.
        if (!member && user.Private === MEMBER_PRIVATE.READABLE) {
            member = await dispatch(memberThunk());

            // memberThunk can apparently return {}.
            if (!member?.ID) {
                throw new Error('Missing member ID');
            }
        }

        if (!member) {
            throw new Error('Unexpected key generation state');
        }

        if (member.Private === MEMBER_PRIVATE.UNREADABLE) {
            return {
                type: 'private-member',
                payload: {
                    member,
                },
            } as const;
        }

        if (!getCanGenerateMemberKeys(member)) {
            return { type: 'non-private-member', payload: { member, keys: { type: 'none' } } } as const;
        }

        // Before the caller creates the address, so that no address is left without keys
        const { privateKey: organizationKey } = await dispatch(getUsableOrganizationKeyThunk());

        if (getShouldSetupMemberKeys(member)) {
            if (!memberPassword) {
                throw new Error('Member password required when setting up keys');
            }
            return {
                type: 'non-private-member',
                payload: { member, keys: { type: 'setup', password: memberPassword, organizationKey } },
            } as const;
        }

        const memberUserKey = await getDecryptedPrimaryMemberKey(member, organizationKey);
        return {
            type: 'non-private-member',
            payload: { member, keys: { type: 'generate', memberUserKey, organizationKey } },
        } as const;
    };
};

export const createAddressKeysThunk = ({
    addressKeyCreationPayload,
    addressesToGenerate,
    onUpdate,
}: {
    addressKeyCreationPayload: AddressKeyCreationPayload;
    addressesToGenerate: Address[];
    onUpdate?: Parameters<typeof missingKeysMemberProcess>[0]['onUpdate'];
}): ThunkAction<Promise<Address[]>, AddressKeyCreationRequiredState, ProtonThunkArguments, UnknownAction> => {
    return async (dispatch, _, extra) => {
        const api = getSilentApi(extra.api);

        const { keyTransparencyVerify, keyTransparencyCommit } = createKTVerifier({
            ktActivation: dispatch(getKTActivation()),
            api,
            config: extra.config,
        });

        const keyGenConfig = KEYGEN_CONFIGS[DEFAULT_KEYGEN_TYPE];

        const processMember = async (
            addressKeyCreationPayload: Extract<AddressKeyCreationPayload, { type: 'non-private-member' }>
        ) => {
            const { member, keys } = addressKeyCreationPayload.payload;

            if (keys.type === 'none') {
                return dispatch(getMemberAddresses({ member, cache: CacheType.None, retry: true }));
            }

            const [user, memberAddresses, addresses, userKeys] = await Promise.all([
                dispatch(userThunk()),
                dispatch(getMemberAddresses({ member, retry: true })),
                dispatch(addressesThunk()),
                dispatch(userKeysThunk()),
            ]);

            if (keys.type === 'setup') {
                await setupMemberKeys({
                    ownerAddresses: addresses,
                    keyGenConfig,
                    organizationKey: keys.organizationKey,
                    member,
                    memberAddresses,
                    password: keys.password,
                    api,
                    keyTransparencyVerify,
                });

                await keyTransparencyCommit(user, userKeys);
                // Refetch the member to get the updated keys
                dispatch(upsertMember({ member: await getMember(api, member.ID) }));
                // Refetch all the addresses to get the updated key for the address that was just created.
                const updatedAddresses = await dispatch(
                    getMemberAddresses({ member, cache: CacheType.None, retry: true })
                );

                if (onUpdate) {
                    addressesToGenerate.forEach((address) => onUpdate(address.ID, { status: 'ok' }));
                }

                return updatedAddresses;
            } else {
                const result = await missingKeysMemberProcess({
                    api,
                    keyGenConfig,
                    ownerAddresses: addresses,
                    memberAddressesToGenerate: addressesToGenerate,
                    member,
                    memberUserKey: keys.memberUserKey,
                    memberAddresses,
                    onUpdate,
                    organizationKey: keys.organizationKey,
                    keyTransparencyVerify,
                });

                await keyTransparencyCommit(user, userKeys);
                const updatedAddresses = await dispatch(
                    getMemberAddresses({ member, cache: CacheType.None, retry: true })
                );

                const errorResult = result.find((result) => result.type === 'error');
                if (errorResult) {
                    throw errorResult.e;
                }

                return updatedAddresses;
            }
        };

        const processSelf = async (addressKeyCreationPayload: Extract<AddressKeyCreationPayload, { type: 'user' }>) => {
            if (addressKeyCreationPayload.payload.setupUserKeys) {
                throw new Error('User key setup not happening here');
            }
            const [user, userKeys, addresses, userSettings] = await Promise.all([
                dispatch(userThunk()),
                dispatch(userKeysThunk()),
                dispatch(addressesThunk()),
                dispatch(userSettingsThunk()),
            ]);
            const result = await missingKeysSelfProcess({
                api,
                userKeys,
                addresses,
                addressesToGenerate,
                password: extra.authentication.getPassword(),
                keyGenConfigForV4Keys: keyGenConfig,
                supportV6Keys: !!userSettings.Flags.SupportPgpV6Keys,
                onUpdate,
                keyTransparencyVerify,
            });

            await keyTransparencyCommit(user, userKeys);
            // Refetch all the addresses to get the updated key for the address that was just created.
            // This can be optimized by just updating the address in question.
            const updatedAddresses = await dispatch(addressesThunk({ cache: CacheType.None }));

            const errorResult = result.find((result) => result.type === 'error');
            if (errorResult) {
                throw errorResult.e;
            }

            return updatedAddresses;
        };

        if (addressKeyCreationPayload.type === 'user') {
            return processSelf(addressKeyCreationPayload);
        }
        if (addressKeyCreationPayload.type === 'non-private-member') {
            return processMember(addressKeyCreationPayload);
        }
        // Otherwise (private member), there's nothing to do. However, we still return an updated list of addresses since this
        // thunk is expected to return it. This ensures that a newly created address is still returned.
        return dispatch(
            getMemberAddresses({ member: addressKeyCreationPayload.payload.member, cache: CacheType.None, retry: true })
        );
    };
};
