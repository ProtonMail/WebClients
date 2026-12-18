import { c } from 'ttag';

import { Product } from '../ProductEnum';
import { getSelfMember } from '../api/members';
import { getOrganization, getOrganizationKeys } from '../api/organization';
import { updateUsername } from '../api/settings';
import { queryCheckUsernameAvailability } from '../api/user';
import { getProduct } from '../apps/helper';
import type { ProductParam } from '../apps/product';
import { getRequiresAddress, getRequiresProtonAddress } from '../authentication/apps';
import { APPS, type APP_NAMES, DEFAULT_KEYGEN_TYPE, KEYGEN_CONFIGS, KEYGEN_TYPES } from '../constants';
import { getEmailParts, removePlusAliasLocalPart } from '../helpers/email';
import type { Address } from '../interfaces/Address';
import type { Api } from '../interfaces/Api';
import type { DecryptedKey } from '../interfaces/Key';
import type { PreAuthKTVerify } from '../interfaces/KeyTransparency';
import type { Member } from '../interfaces/Member';
import type { Organization } from '../interfaces/Organization';
import type { OrganizationKey } from '../interfaces/OrganizationKey';
import type { User, User as tsUser } from '../interfaces/User';
import { OrganizationKeyError, getOrganizationKeyInfo, validateOrganizationKey } from '../organization/helper';
import { isPrivate } from '../user/helpers';
import {
    getCanSetupProtonAddress,
    getIsBYOEAccount,
    getIsExternalAccount,
    getIsExternalUserWithoutProtonAddressCreation,
    getIsSSOAccount,
    getIsVPNOnlyAccount,
    getRequiresMailKeySetup,
} from './accountType';
import { createAddressKeyLegacy, createAddressKeyV2 } from './add/addAddressKeyHelper';
import { getCachedOrganizationKey } from './getDecryptedOrganizationKey';
import { getDecryptedUserKeysHelper } from './getDecryptedUserKeys';
import { getHasMigratedAddressKeys } from './keyMigration';
import { getDecryptedPrimaryMemberKey } from './memberKeys';
import { missingKeysMemberProcess } from './missingKeysMemberProcess';
import { handleSetupAddress } from './setupAddressKeys';
import { handleSetupKeys } from './setupKeys';

export const getLocalPart = (email: string) => {
    const [localPart] = getEmailParts(email);
    return removePlusAliasLocalPart(localPart);
};

export enum ClaimableAddressType {
    Fixed = 0,
    Any = 1,
}

export interface ClaimableAddress {
    username: string;
    domain: string;
    type: ClaimableAddressType;
}

export const getClaimableAddress = async ({
    user,
    api,
    email = '',
    domains,
}: {
    user: tsUser;
    api: Api;
    email: string | undefined;
    domains: string[];
}): Promise<ClaimableAddress> => {
    const domain = domains[0];
    // Username is already set (and not a email address), can't be changed.
    if (user.Name) {
        // SSO users get set a user.Name with the SSO address, like `user@sso-domain.org`. This ensures that the
        // username is without a domain.
        const [, emailDomain] = getEmailParts(user.Name);
        if (!emailDomain) {
            return {
                username: user.Name,
                domain,
                type: ClaimableAddressType.Fixed,
            };
        }
    }
    const localEmailPart = getLocalPart(email).trim();
    await api(queryCheckUsernameAvailability(`${localEmailPart}@${domain}`, true));
    return { username: localEmailPart, domain, type: ClaimableAddressType.Any };
};

export type AddressGenerationSetup =
    | {
          mode: 'ask';
      }
    | {
          mode: 'setup';
          loginPassword: string;
      }
    | {
          mode: 'create';
          keyPassword: string;
      };

export interface AddressGenerationPayload {
    username: string;
    domain: string;
    setup: AddressGenerationSetup;
    preAuthKTVerify: PreAuthKTVerify;
}

const handleSetupUsernameAndAddress = async ({
    api,
    username,
    user,
    domain,
}: {
    api: Api;
    username: string;
    user: tsUser;
    domain: string;
}) => {
    if (!domain) {
        throw new Error(c('Error').t`Domain not available, try again later`);
    }

    const hasSetUsername = !!user.Name;

    // If the name is already set, fallback to what exists.
    const actualUsername = hasSetUsername ? user.Name : username;

    if (!hasSetUsername) {
        await api(queryCheckUsernameAvailability(actualUsername));
        await api(updateUsername({ Username: actualUsername }));
    }

    return handleSetupAddress({ api, domain, username: actualUsername });
};

/**
 * The organization must be able to read a non-private user's address keys, so the API wants their token encrypted to
 * and signed with its key too. Only an administrator can use it, which getCanSetupProtonAddress requires. Checked like
 * the private app's getUsableOrganizationKeyThunk, to tell why it can't be used.
 */
const getNonPrivateAddressKeyArguments = async ({
    api,
    userKeys,
    keyPassword,
    addresses,
}: {
    api: Api;
    userKeys: DecryptedKey[];
    keyPassword: string;
    addresses: Address[];
}) => {
    const [{ Organization }, Key, { Member: member }] = await Promise.all([
        api<{ Organization: Organization }>(getOrganization()),
        api<OrganizationKey>(getOrganizationKeys()),
        api<{ Member: Member }>(getSelfMember()),
    ]);
    const organizationKey = await getCachedOrganizationKey({ userKeys, keyPassword, Key });
    const error = validateOrganizationKey(getOrganizationKeyInfo(Organization, organizationKey, addresses));
    if (error) {
        throw new OrganizationKeyError(error);
    }
    if (!organizationKey.privateKey) {
        throw new Error('Missing organization key');
    }
    return {
        member,
        memberUserKey: await getDecryptedPrimaryMemberKey(member, organizationKey.privateKey),
        organizationKey: organizationKey.privateKey,
    };
};

const handleCreateAddressAndKey = async ({
    username,
    domain,
    api,
    passphrase,
    preAuthKTVerify,
    addresses,
    user,
}: {
    username: string;
    domain: string;
    api: Api;
    passphrase: string;
    preAuthKTVerify: PreAuthKTVerify;
    user: User;
    addresses: Address[];
}) => {
    if (!passphrase) {
        throw new Error('Password required to generate keys');
    }
    const userKeys = await getDecryptedUserKeysHelper(user, passphrase);
    const hasV6UserKeys = userKeys.some((key) => key.privateKey.isPrivateKeyV6());
    const keyTransparencyVerify = preAuthKTVerify(userKeys);
    // Before the address, so that it isn't left without keys
    const nonPrivateKeys = isPrivate(user)
        ? undefined
        : await getNonPrivateAddressKeyArguments({ api, userKeys, keyPassword: passphrase, addresses });
    const [address] = await handleSetupUsernameAndAddress({ api, username, user, domain });
    if (nonPrivateKeys) {
        // As the private app creates a non-private member's keys, its own included
        const [result] = await missingKeysMemberProcess({
            api,
            ...nonPrivateKeys,
            keyGenConfig: KEYGEN_CONFIGS[DEFAULT_KEYGEN_TYPE],
            ownerAddresses: addresses,
            memberAddresses: addresses,
            memberAddressesToGenerate: [address],
            keyTransparencyVerify,
        });
        if (result?.type === 'error') {
            throw result.e;
        }
    } else if (getHasMigratedAddressKeys(addresses)) {
        const [, updatedActiveKeys] = await createAddressKeyV2({
            api,
            userKeys,
            address,
            activeKeys: { v4: [], v6: [] },
            keyTransparencyVerify,
        });

        if (hasV6UserKeys) {
            // also generate a v6 address key
            await createAddressKeyV2({
                api,
                userKeys,
                address,
                activeKeys: updatedActiveKeys,
                keyTransparencyVerify,
                keyGenConfig: KEYGEN_CONFIGS[KEYGEN_TYPES.PQC],
            });
        }
    } else {
        await createAddressKeyLegacy({
            api,
            passphrase: passphrase,
            address,
            activeKeys: { v4: [], v6: [] },
            keyTransparencyVerify,
        });
    }

    return passphrase;
};

const handleSetupAddressAndKey = async ({
    username,
    domain,
    api,
    password,
    preAuthKTVerify,
    productParam,
    user,
    addresses,
}: {
    username: string;
    domain: string;
    api: Api;
    password: string;
    preAuthKTVerify: PreAuthKTVerify;
    productParam: ProductParam;
    user: User;
    addresses: Address[];
}) => {
    if (!password) {
        throw new Error('Password required to setup keys');
    }
    const createdAddresses = await handleSetupUsernameAndAddress({ api, username, user, domain });
    const addressesToSetup = [...addresses, ...createdAddresses];
    return handleSetupKeys({
        api,
        addresses: addressesToSetup,
        password,
        preAuthKTVerify,
        product: productParam,
    });
};

/**
 * Creates the Proton address and its key, and returns the key password. An account with keys protects the new address
 * key with its key password (`create`); one without keys gets them now, protected by the login password (`setup`), and
 * the returned key password is new.
 */
export const handleAddressGeneration = async ({
    username,
    domain,
    setup,
    preAuthKTVerify,
    api,
    productParam,
    user,
    addresses,
}: AddressGenerationPayload & {
    api: Api;
    productParam: ProductParam;
    user: User;
    addresses: Address[];
}) => {
    if (setup.mode === 'create') {
        return handleCreateAddressAndKey({
            username,
            domain,
            api,
            passphrase: setup.keyPassword,
            preAuthKTVerify,
            user,
            addresses,
        });
    }
    if (setup.mode === 'setup') {
        return handleSetupAddressAndKey({
            username,
            domain,
            api,
            password: setup.loginPassword,
            preAuthKTVerify,
            productParam,
            user,
            addresses,
        });
    }
    throw new Error('Login password required to setup keys');
};

export const getRequiresAddressSetup = (toApp: APP_NAMES, user: tsUser) => {
    if (!user) {
        return false;
    }

    // A non-private user's keys must also be readable with the organization key, and the API refuses them otherwise.
    // Without keys of its own, the user can't decrypt the organization key to give it that access, so only an
    // administrator in the private app can set them up (setupMemberKeys). A non-private administrator with keys can
    // decrypt it, so it only needs an address key, which handleCreateAddressAndKey makes readable to the organization.
    const canCreateItsKeys = isPrivate(user) || (getCanSetupProtonAddress(user) && user.Keys.length > 0);
    if (!canCreateItsKeys) {
        return false;
    }

    // BYOE users should be able to open Mail without facing the "claim Proton address" step
    if (toApp === APPS.PROTONMAIL && getIsBYOEAccount(user)) {
        return false;
    }

    return (
        (getRequiresProtonAddress(toApp) && getIsExternalAccount(user)) ||
        (getRequiresAddress(toApp) && (getIsVPNOnlyAccount(user) || getRequiresMailKeySetup(user)))
    );
};

/**
 * Whether the app, one of Mail's or Calendar's, needs a Proton address that the user can't create, e.g. as a managed
 * user, so that only their administrator can give them one
 */
export const getRequiresProtonAddressFromAdmin = (toApp: APP_NAMES, user: tsUser) => {
    const product = getProduct(toApp);
    return (
        (product === Product.Mail || product === Product.Calendar) &&
        getIsExternalUserWithoutProtonAddressCreation(user) &&
        // SSO accounts can't use Mail or Calendar at all, which the fork API tells them
        !getIsSSOAccount(user)
    );
};
