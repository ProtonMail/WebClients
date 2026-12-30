import type { ThunkAction, UnknownAction } from '@reduxjs/toolkit';

import { createKTVerifier } from '@proton/key-transparency/helpers/createKTVerifier';
import type { KeyTransparencyVerify } from '@proton/key-transparency/interfaces';
import {
    getActiveAddressKeys,
    getNormalizedActiveAddressKeys,
} from '@proton/key-transparency/signedKeyList/getActiveKeys';
import { getSignedKeyListWithDeferredPublish } from '@proton/key-transparency/signedKeyList/signedKeyList';
import type { ProtonThunkArguments } from '@proton/redux-shared-store-types/interface';
import { CacheType } from '@proton/redux-utilities/interface';
import { addressType } from '@proton/shared/lib/api/addresses';
import { getSilentApi } from '@proton/shared/lib/api/helpers/customConfig';
import { ADDRESS_STATUS, ADDRESS_TYPE, KEY_FLAG, MEMBER_PRIVATE } from '@proton/shared/lib/constants';
import { setBit } from '@proton/shared/lib/helpers/bitset';
import { getEmailParts } from '@proton/shared/lib/helpers/email';
import type { Address } from '@proton/shared/lib/interfaces/Address';
import type { Api } from '@proton/shared/lib/interfaces/Api';
import type { Domain } from '@proton/shared/lib/interfaces/Domain';
import { VERIFY_STATE } from '@proton/shared/lib/interfaces/Domain';
import type { ActiveKeyWithVersion, DecryptedAddressKey } from '@proton/shared/lib/interfaces/Key';
import type { EnhancedMember, PartialMemberAddress } from '@proton/shared/lib/interfaces/Member';
import { clearKeyFlagsToEnableEmailE2EE } from '@proton/shared/lib/keys/keyFlags';
import { getIsDomainActive } from '@proton/shared/lib/organization/domain';
import noop from '@proton/utils/noop';

import { type AddressKeysState, addressKeysThunk } from '../addressKeys';
import { type AddressesState, addressesThunk } from '../addresses';
import type { DomainsState } from '../domains';
import { getMemberKeys } from '../keys/memberKeys';
import type { KtState } from '../kt';
import { getKTActivation } from '../kt/actions';
import { type MembersState, getMemberAddresses, membersThunk } from '../members';
import { userThunk } from '../user';
import { type UserKeysState, userKeysThunk } from '../userKeys';
import { type OrganizationKeyState, organizationKeyThunk } from './index';

const conversions = {
    [ADDRESS_TYPE.TYPE_CUSTOM_DOMAIN]: {
        from: ADDRESS_TYPE.TYPE_EXTERNAL,
        // Domains that allow external addresses are converted the other way
        getIsDomain: (domain: Domain) =>
            domain.Flags['mail-intent'] &&
            !domain.Flags['external-address'] &&
            domain.VerifyState === VERIFY_STATE.VERIFY_STATE_GOOD,
        getKeyFlags: clearKeyFlagsToEnableEmailE2EE,
    },
    [ADDRESS_TYPE.TYPE_EXTERNAL]: {
        from: ADDRESS_TYPE.TYPE_CUSTOM_DOMAIN,
        getIsDomain: (domain: Domain) => getIsDomainActive(domain) && domain.Flags['external-address'],
        getKeyFlags: (flags: number) => setBit(flags, KEY_FLAG.FLAG_EMAIL_NO_ENCRYPT | KEY_FLAG.FLAG_EMAIL_NO_SIGN),
    },
};

type ConversionType = keyof typeof conversions;

export const getAddressesToConvert = <T extends Pick<Address, 'Email' | 'Type'>>({
    addresses = [],
    domains = [],
    to,
}: {
    addresses?: T[];
    domains?: Domain[];
    to: ConversionType;
}) => {
    const { from, getIsDomain } = conversions[to];
    const domainNames = new Set(domains.filter(getIsDomain).map(({ DomainName }) => DomainName));
    return addresses.filter((address) => {
        const [, domain] = getEmailParts(address.Email);
        return address.Type === from && domainNames.has(domain);
    });
};

/**
 * SSO domains whose custom addresses have all been converted to external addresses, so their Mail flag can be turned off.
 * Only enabled addresses count, like in the API, and private members' addresses count too.
 */
export const getDomainsReadyForSsoOnly = ({
    domains = [],
    members,
    addresses,
}: {
    domains?: Domain[];
    members: Pick<EnhancedMember, 'Self' | 'Addresses'>[];
    addresses: Pick<Address, 'Email' | 'Type' | 'Status'>[];
}) => {
    // The admin's own addresses come from the addresses model, which the conversion refreshes
    const allAddresses = [
        ...members.filter(({ Self }) => !Self).flatMap(({ Addresses = [] }) => Addresses),
        ...addresses,
    ];
    const enabledAddresses = allAddresses.filter(({ Status }) => Status === ADDRESS_STATUS.STATUS_ENABLED);
    return domains.filter(
        (domain) =>
            domain.Flags['sso-intent'] &&
            conversions[ADDRESS_TYPE.TYPE_EXTERNAL].getIsDomain(domain) &&
            !getAddressesToConvert({ addresses: enabledAddresses, domains: [domain], to: ADDRESS_TYPE.TYPE_EXTERNAL })
                .length
    );
};

export const getMembersWithAddressesToConvert = ({
    members,
    domains,
    to,
}: {
    members: EnhancedMember[];
    domains?: Domain[];
    to: ConversionType;
}) => {
    return members.reduce<{ member: EnhancedMember; memberAddresses: PartialMemberAddress[] }[]>((acc, member) => {
        const memberAddresses = getAddressesToConvert({ addresses: member.Addresses, domains, to });
        // Own addresses are converted by convertOwnAddresses
        const adminAccess = !member.Self && member.Private === MEMBER_PRIVATE.READABLE;
        if (adminAccess && memberAddresses.length) {
            acc.push({ member, memberAddresses });
        }
        return acc;
    }, []);
};

const convertAddressType = async ({
    address,
    keys,
    to,
    api,
    keyTransparencyVerify,
}: {
    address: Address;
    keys: DecryptedAddressKey[];
    to: ConversionType;
    api: Api;
    keyTransparencyVerify: KeyTransparencyVerify;
}) => {
    // Addresses without keys, e.g. of SSO members who never signed in, have no signed key list to update
    if (!address.HasKeys) {
        await api(addressType(address.ID, { Type: to }));
        return;
    }
    const activeKeys = await getActiveAddressKeys(address.SignedKeyList, keys);
    const convertedAddress = {
        ...address,
        Type: to,
    };
    const normalizedKeys = getNormalizedActiveAddressKeys(convertedAddress, activeKeys);
    const adjustKeyFlags = <V extends ActiveKeyWithVersion>(key: V) => ({
        ...key,
        flags: conversions[to].getKeyFlags(key.flags),
    });
    const [signedKeyList, onSKLPublishSuccess] = await getSignedKeyListWithDeferredPublish(
        {
            v4: normalizedKeys.v4.map(adjustKeyFlags),
            v6: normalizedKeys.v6.map(adjustKeyFlags),
        },
        address,
        keyTransparencyVerify
    );
    await api(
        addressType(address.ID, {
            Type: convertedAddress.Type,
            SignedKeyList: signedKeyList,
        })
    );
    await onSKLPublishSuccess();
};

const convertMemberAddressesNow = ({
    domains,
    to,
    onAddressConverted,
}: {
    domains?: Domain[];
    to: ConversionType;
    onAddressConverted?: () => void;
}): ThunkAction<
    Promise<void>,
    KtState & OrganizationKeyState & MembersState & DomainsState & UserKeysState,
    ProtonThunkArguments,
    UnknownAction
> => {
    return async (dispatch, _, extra) => {
        if (!domains?.some(conversions[to].getIsDomain)) {
            return;
        }

        const [members, organizationKey] = await Promise.all([
            dispatch(membersThunk()),
            dispatch(organizationKeyThunk()),
        ]);

        if (!organizationKey.privateKey) {
            return;
        }

        const membersWithAddressesToConvert = getMembersWithAddressesToConvert({ members, domains, to });

        if (!membersWithAddressesToConvert.length) {
            return;
        }

        const silentApi = getSilentApi(extra.api);

        const { keyTransparencyVerify, keyTransparencyCommit } = createKTVerifier({
            ktActivation: dispatch(getKTActivation()),
            api: extra.api,
            config: extra.config,
        });

        const result = await Promise.all(
            membersWithAddressesToConvert.map(async ({ member, memberAddresses }) => {
                try {
                    const fullMemberAddresses = await dispatch(getMemberAddresses({ member, retry: true }));
                    // Members who never signed in, e.g. SSO members, have no keys yet
                    const memberAddressesKeys = member.Keys.length
                        ? (
                              await getMemberKeys({
                                  member,
                                  memberAddresses: fullMemberAddresses,
                                  organizationKey,
                              })
                          ).memberAddressesKeys
                        : [];
                    const converted = await Promise.all(
                        memberAddresses.map(async (memberAddress) => {
                            const address = fullMemberAddresses.find(({ ID }) => ID === memberAddress.ID);
                            if (!address) {
                                return false;
                            }
                            try {
                                await convertAddressType({
                                    address,
                                    keys:
                                        memberAddressesKeys.find((value) => value.address.ID === address.ID)?.keys ??
                                        [],
                                    to,
                                    api: silentApi,
                                    keyTransparencyVerify,
                                });
                                onAddressConverted?.();
                                return true;
                            } catch {
                                return false;
                            }
                        })
                    );
                    // Member events don't carry addresses, so reload this member's instead of every member's
                    if (converted.some(Boolean)) {
                        await dispatch(getMemberAddresses({ member, cache: CacheType.None })).catch(noop);
                    }
                    return converted;
                } catch {
                    return [false];
                }
            })
        );

        if (!result.flat().some((value) => value === true)) {
            return;
        }

        const user = await dispatch(userThunk());
        const userKeys = await dispatch(userKeysThunk());
        await keyTransparencyCommit(user, userKeys);
    };
};

const convertOwnAddressesNow = ({
    domains,
    to,
    onAddressConverted,
}: {
    domains?: Domain[];
    to: ConversionType;
    onAddressConverted?: () => void;
}): ThunkAction<
    Promise<void>,
    KtState & DomainsState & AddressesState & AddressKeysState & UserKeysState,
    ProtonThunkArguments,
    UnknownAction
> => {
    return async (dispatch, _, extra) => {
        if (!domains?.some(conversions[to].getIsDomain)) {
            return;
        }

        const addresses = await dispatch(addressesThunk());
        const addressesToConvert = getAddressesToConvert({ addresses, domains, to });
        if (!addressesToConvert.length) {
            return;
        }

        const silentApi = getSilentApi(extra.api);

        const { keyTransparencyVerify, keyTransparencyCommit } = createKTVerifier({
            ktActivation: dispatch(getKTActivation()),
            api: extra.api,
            config: extra.config,
        });

        const result = await Promise.all(
            addressesToConvert.map(async (address) => {
                try {
                    await convertAddressType({
                        address,
                        keys: await dispatch(addressKeysThunk({ addressID: address.ID })),
                        to,
                        api: silentApi,
                        keyTransparencyVerify,
                    });
                    onAddressConverted?.();
                    return true;
                } catch {
                    return false;
                }
            })
        );

        if (!result.some((value) => value === true)) {
            return;
        }

        const user = await dispatch(userThunk());
        const userKeys = await dispatch(userKeysThunk());
        await keyTransparencyCommit(user, userKeys);
        await dispatch(addressesThunk({ cache: CacheType.None }));
    };
};

interface ConversionOptions {
    domains?: Domain[];
    to: ConversionType;
    onAddressConverted?: () => void;
}

// The background listener and the "Use for SSO only" modal can start the same conversion: a second caller joins the
// running one instead of converting the same addresses again
const runningConversions = new Map<string, { promise: Promise<void>; listeners: Set<() => void> }>();

export const runConversionOnce = (
    key: string,
    onAddressConverted: (() => void) | undefined,
    run: (notify: () => void) => Promise<void>
) => {
    let running = runningConversions.get(key);
    if (!running) {
        const listeners = new Set<() => void>();
        const promise = run(() => listeners.forEach((listener) => listener())).finally(() => {
            runningConversions.delete(key);
        });
        running = { promise, listeners };
        runningConversions.set(key, running);
    }
    if (onAddressConverted) {
        running.listeners.add(onAddressConverted);
    }
    return running.promise;
};

const once =
    <State>(
        step: string,
        convert: (options: ConversionOptions) => ThunkAction<Promise<void>, State, ProtonThunkArguments, UnknownAction>
    ) =>
    ({
        domains,
        to,
        onAddressConverted,
    }: ConversionOptions): ThunkAction<Promise<void>, State, ProtonThunkArguments, UnknownAction> =>
    async (dispatch) => {
        const domainNames = (domains ?? [])
            .filter(conversions[to].getIsDomain)
            .map(({ DomainName }) => DomainName)
            .sort();
        return runConversionOnce(`${step}:${to}:${domainNames}`, onAddressConverted, (notify) =>
            dispatch(convert({ domains, to, onAddressConverted: notify }))
        );
    };

export const convertMemberAddresses = once('members', convertMemberAddressesNow);

export const convertOwnAddresses = once('own', convertOwnAddressesNow);

export const convertExternalAddress = ({
    externalAddress,
}: {
    externalAddress: Address;
}): ThunkAction<
    Promise<void>,
    KtState & AddressesState & AddressKeysState & UserKeysState,
    ProtonThunkArguments,
    UnknownAction
> => {
    return async (dispatch, _, extra) => {
        const silentApi = getSilentApi(extra.api);
        const { keyTransparencyVerify, keyTransparencyCommit } = createKTVerifier({
            ktActivation: dispatch(getKTActivation()),
            api: silentApi,
            config: extra.config,
        });
        await convertAddressType({
            address: externalAddress,
            keys: await dispatch(addressKeysThunk({ addressID: externalAddress.ID })),
            to: ADDRESS_TYPE.TYPE_CUSTOM_DOMAIN,
            api: silentApi,
            keyTransparencyVerify,
        });
        const user = await dispatch(userThunk());
        const userKeys = await dispatch(userKeysThunk());
        await keyTransparencyCommit(user, userKeys);
        await dispatch(addressesThunk({ cache: CacheType.None }));
    };
};
