import type { PassConfig } from '@proton/pass/hooks/usePassConfig';
import { isActive, isItemShared } from '@proton/pass/lib/items/item.predicates';
import { intoUserIdentifier } from '@proton/pass/lib/items/item.utils';
import type { SanitizedPasskey } from '@proton/pass/lib/passkeys/types';
import { intoPasskeyCreationData } from '@proton/pass/lib/passkeys/utils';
import { isAutofillTargetMode } from '@proton/pass/lib/urls/utils/autofill';
import type {
    ItemRevision,
    NativeAutofillCredentials,
    NativeAutofillCredentialsPasskey,
    NativeAutofillLogin,
    NativeAutofillPasskey,
    NativePasskeyCreation,
} from '@proton/pass/types';
import { deobfuscate } from '@proton/pass/utils/obfuscate/xor';
import { getEpoch } from '@proton/pass/utils/time/epoch';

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

export const intoNativeAutofillLogins = (items: ItemRevision<'login'>[]): NativeAutofillLogin[] =>
    items.filter(isActive).map((item) => ({
        shareId: item.shareId,
        itemId: item.itemId,
        title: item.data.metadata.name,
        emailOrUsername: intoUserIdentifier(item),
        hasTotp: deobfuscate(item.data.content.totpUri).length > 0,
        shared: isItemShared(item),
        urls: item.data.content.autofillUrls.filter(({ mode }) => isAutofillTargetMode(mode)).map(({ url }) => url),
        passkeys: intoNativeAutofillPasskeys(item),
        createTime: item.createTime,
        modifyTime: item.modifyTime,
        lastUseTime: item.lastUseTime ?? 0,
    }));

export const intoNativeAutofillCredentials = (item: ItemRevision<'login'>): NativeAutofillCredentials => ({
    password: deobfuscate(item.data.content.password),
    totpUri: deobfuscate(item.data.content.totpUri),
    passkeys: intoNativeAutofillCredentialsPasskeys(item),
});

export const EMPTY_CREDENTIALS: NativeAutofillCredentials = {
    password: '',
    totpUri: '',
    passkeys: [],
};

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
