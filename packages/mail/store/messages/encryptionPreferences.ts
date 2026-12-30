import type { ThunkAction, UnknownAction } from '@reduxjs/toolkit';

import { type AddressKeysState, addressKeysThunk } from '@proton/account/addressKeys';
import { addressesThunk } from '@proton/account/addresses';
import type { KtState } from '@proton/account/kt';
import { getPublicKeysForInboxThunk } from '@proton/account/publicKeys/publicKeysForInbox';
import { type UserKeysState, userKeysThunk } from '@proton/account/userKeys';
import type { ApiKeysConfig } from '@proton/key-transparency/interfaces';
import { KT_VERIFICATION_STATUS } from '@proton/key-transparency/interfaces';
import { getActiveAddressKeys } from '@proton/key-transparency/signedKeyList/getActiveKeys';
import { getContactPublicKeyModel } from '@proton/mail-message/helpers/encryptionPreferences/contactPublicKeyModel';
import extractEncryptionPreferences, {
    type EncryptionPreferences,
} from '@proton/mail-message/helpers/encryptionPreferences/encryptionPreferences';
import type { SelfSend } from '@proton/mail-message/helpers/encryptionPreferences/interface';
import { getKeyEncryptionCapableStatus } from '@proton/mail-message/helpers/encryptionPreferences/publicKeys';
import type { ProtonThunkArguments } from '@proton/redux-shared-store-types/interface';
import { RECIPIENT_TYPES } from '@proton/shared/lib/constants';
import getPublicKeysVcardHelper from '@proton/shared/lib/contacts/getPublicKeysVcardHelper';
import { getSelfSendAddresses } from '@proton/shared/lib/helpers/address';
import { canonicalizeEmail, canonicalizeInternalEmail } from '@proton/shared/lib/helpers/email';
import type { PinnedKeysConfig } from '@proton/shared/lib/interfaces/EncryptionPreferences';
import type { ContactEmail } from '@proton/shared/lib/interfaces/contacts/Contact';
import { getPrimaryActiveAddressKeyForEncryption } from '@proton/shared/lib/keys/getPrimaryKey';
import { getKeyHasFlagsToEncrypt } from '@proton/shared/lib/keys/keyFlags';
import { splitKeys } from '@proton/shared/lib/keys/keys';
import { type Record, getPromiseValue } from '@proton/shared/lib/models/cache';

import { type MailSettingState, mailSettingsThunk } from '../mailSettings';

export interface GetEncryptionPreferencesArguments {
    email: string;
    /**
     * Whether the preferences are used in the context of email encryption.
     * If true, internal keys with e2ee disabled are not returned.
     */
    intendedForEmail?: boolean;
    lifetime?: number;
    contactEmailsMap?: { [email: string]: ContactEmail | undefined };
}

export type GetEncryptionPreferencesResult = Promise<EncryptionPreferences>;
export type GetEncryptionPreferences = (args: GetEncryptionPreferencesArguments) => GetEncryptionPreferencesResult;

// Encryption preferences need to be fresh to e.g. apply the latest contact
// or address changes
const DEFAULT_LIFETIME = 0;

const cache = new Map<string, Record<EncryptionPreferences>>();

// The cache key combines the canonical email with `intendedForEmail` (see `getEncryptionPreferencesThunk`).
const getCacheKey = (email: string, intendedForEmail: boolean) => `${canonicalizeEmail(email)}:${intendedForEmail}`;

export const removeEmailsFromEncryptionPreferencesCache = (emails: string[]) => {
    emails.forEach((email) => {
        cache.delete(getCacheKey(email, true));
        cache.delete(getCacheKey(email, false));
    });
};

/**
 * Given an email address and the user mail settings, return the encryption preferences for sending to that email.
 * The logic for how those preferences are determined is laid out in the
 * Confluence document 'Encryption preferences for outgoing email'.
 * NB: the current logic does not handle internal address keys belonging to external accounts, since these keys are not used by Inbox.
 */
export const getEncryptionPreferences = ({
    email,
    lifetime,
    contactEmailsMap,
    intendedForEmail = true,
}: GetEncryptionPreferencesArguments): ThunkAction<
    GetEncryptionPreferencesResult,
    KtState & MailSettingState & AddressKeysState & UserKeysState,
    ProtonThunkArguments,
    UnknownAction
> => {
    return async (dispatch, getState, extra) => {
        const api = extra.api;
        // In the context of email sending, we want to use v6/PQC keys if available, for security.
        // This is not always done for now (e.g. on calendar sharing) for performance reasons.
        const preferV6Keys = intendedForEmail;

        const [addresses, mailSettings] = await Promise.all([
            dispatch(addressesThunk()),
            dispatch(mailSettingsThunk()),
        ]);
        const canonicalEmail = canonicalizeInternalEmail(email);
        const selfAddress = getSelfSendAddresses(addresses).find(
            ({ Email }) => canonicalizeInternalEmail(Email) === canonicalEmail
        );
        let selfSend: SelfSend | undefined;
        let apiKeysConfig: ApiKeysConfig;
        let pinnedKeysConfig: PinnedKeysConfig;
        if (selfAddress) {
            // we do not trust the public keys in ownAddress (they will be deprecated in the API response soon anyway)
            const selfAddressKeys = await dispatch(addressKeysThunk({ addressID: selfAddress.ID }));
            const activeAddressKeys = await getActiveAddressKeys(selfAddress.SignedKeyList, selfAddressKeys);
            const primaryAddressKey = getPrimaryActiveAddressKeyForEncryption(activeAddressKeys, preferV6Keys);

            const selfPublicKey = primaryAddressKey.publicKey;
            const canEncrypt = await getKeyEncryptionCapableStatus(selfPublicKey);
            const canSend = canEncrypt && getKeyHasFlagsToEncrypt(primaryAddressKey.flags);
            selfSend = { address: selfAddress, publicKey: selfPublicKey, canSend };
            // For own addresses, we use the decrypted keys in selfSend and do not fetch any data from the API
            apiKeysConfig = {
                publicKeys: [],
                RecipientType: RECIPIENT_TYPES.TYPE_INTERNAL,
                ktVerificationResult: { status: KT_VERIFICATION_STATUS.VERIFIED_KEYS },
            };
            pinnedKeysConfig = { pinnedKeys: [], isContact: false };
        } else {
            const { publicKeys: contactVerificationKeys } = splitKeys(await dispatch(userKeysThunk()));
            apiKeysConfig = await dispatch(
                getPublicKeysForInboxThunk({
                    email,
                    internalKeysOnly: intendedForEmail === false,
                    includeInternalKeysWithE2EEDisabledForMail: intendedForEmail === false,
                    lifetime,
                })
            );
            const isInternal = apiKeysConfig.RecipientType === RECIPIENT_TYPES.TYPE_INTERNAL;
            pinnedKeysConfig = await getPublicKeysVcardHelper(
                api,
                email,
                contactVerificationKeys,
                isInternal,
                contactEmailsMap
            );
        }
        const publicKeyModel = await getContactPublicKeyModel({
            emailAddress: email,
            apiKeysConfig,
            pinnedKeysConfig,
            preferV6Keys,
        });
        return extractEncryptionPreferences(publicKeyModel, mailSettings, selfSend);
    };
};

export const getEncryptionPreferencesThunk = ({
    email,
    intendedForEmail,
    lifetime = DEFAULT_LIFETIME,
    contactEmailsMap,
}: GetEncryptionPreferencesArguments): ThunkAction<
    GetEncryptionPreferencesResult,
    KtState & MailSettingState & AddressKeysState & UserKeysState,
    ProtonThunkArguments,
    UnknownAction
> => {
    return async (dispatch) => {
        const canonicalEmail = canonicalizeEmail(email);
        // `intendedForEmail` changes which keys are fetched (e.g. internal keys with E2EE disabled for mail are
        // only returned when it is false), so it must be part of the cache key to avoid serving a result that
        // was resolved for a different purpose.
        const cacheKey = getCacheKey(email, intendedForEmail ?? true);
        const miss = () =>
            dispatch(
                getEncryptionPreferences({
                    email: canonicalEmail,
                    intendedForEmail,
                    lifetime,
                    contactEmailsMap,
                })
            );
        return getPromiseValue(cache, cacheKey, miss, lifetime);
    };
};
