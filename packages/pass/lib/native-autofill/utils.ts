import type { PassConfig } from '../../hooks/usePassConfig';
import type { ItemRevision } from '../../types/data/items';
import type {
    NativeAutofillCredentials,
    NativeAutofillCredentialsPasskey,
    NativeAutofillLogin,
    NativeAutofillPasskey,
    NativePasskeyCreation,
} from '../../types/desktop/native-autofill';
import { AutofillMode } from '../../types/protobuf';
import { deobfuscate } from '../../utils/obfuscate/xor';
import { getEpoch } from '../../utils/time/epoch';
import { isActive, isItemShared } from '../items/item.predicates';
import { intoUserIdentifier } from '../items/item.utils';
import type { SanitizedPasskey } from '../passkeys/types';
import { intoPasskeyCreationData } from '../passkeys/utils';

const BASIC_URL_MODES = [AutofillMode.Default, AutofillMode.Never];

export type NativeAutofillPolicy = { totpDisabled: boolean; passkeyDisabled: boolean };

const intoNativeAutofillPasskeys = (item: ItemRevision<'login'>): NativeAutofillPasskey[] =>
    item.data.content.passkeys.map((passkey) => ({
        keyId: passkey.keyId,
        rpId: passkey.rpId,
        userName: passkey.userName,
        userHandle: passkey.userHandle,
        credentialId: passkey.credentialId,
        domain: passkey.domain,
        createTime: passkey.createTime,
        deviceName: passkey.creationData
            ? `${passkey.creationData.osName} ${passkey.creationData.osVersion}`.trim()
            : '',
        appVersion: passkey.creationData?.appVersion ?? '',
    }));

const intoNativeAutofillCredentialsPasskeys = (item: ItemRevision<'login'>): NativeAutofillCredentialsPasskey[] =>
    item.data.content.passkeys.map((passkey) => ({
        keyId: passkey.keyId,
        rpId: passkey.rpId,
        userName: passkey.userName,
        userHandle: passkey.userHandle,
        credentialId: passkey.credentialId,
        content: passkey.content,
    }));

export const intoNativeAutofillLogins = (
    items: ItemRevision<'login'>[],
    policy: NativeAutofillPolicy
): NativeAutofillLogin[] =>
    items.filter(isActive).map((item) => ({
        shareId: item.shareId,
        itemId: item.itemId,
        title: item.data.metadata.name,
        emailOrUsername: intoUserIdentifier(item),
        hasTotp: !policy.totpDisabled && deobfuscate(item.data.content.totpUri).length > 0,
        shared: isItemShared(item),
        autofillUrls: item.data.content.autofillUrls,
        passkeys: policy.passkeyDisabled ? [] : intoNativeAutofillPasskeys(item),
        createTime: item.createTime,
        modifyTime: item.modifyTime,
        lastUseTime: item.lastUseTime ?? 0,
    }));

export const intoNativeAutofillCredentials = (
    item: ItemRevision<'login'>,
    policy: NativeAutofillPolicy
): NativeAutofillCredentials => ({
    password: deobfuscate(item.data.content.password),
    totpUri: policy.totpDisabled ? '' : deobfuscate(item.data.content.totpUri),
    passkeys: policy.passkeyDisabled ? [] : intoNativeAutofillCredentialsPasskeys(item),
    hasAdvancedUrlRule: item.data.content.autofillUrls.some(({ mode }) => !BASIC_URL_MODES.includes(mode)),
});

export const intoSanitizedPasskey = (passkey: NativePasskeyCreation, config: PassConfig): SanitizedPasskey => ({
    keyId: passkey.keyId,
    content: passkey.content,
    domain: passkey.domain,
    rpId: passkey.rpId,
    rpName: passkey.rpName,
    userName: passkey.userName,
    userDisplayName: passkey.userDisplayName,
    userId: passkey.userId,
    credentialId: passkey.credentialId,
    userHandle: passkey.userHandle,
    createTime: getEpoch(),
    note: '',
    creationData: intoPasskeyCreationData(config),
});
