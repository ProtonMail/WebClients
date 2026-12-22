import type { AutofillUrl } from '../protobuf/item-v1';

/** Lightweight passkey summary. Mirrors swift-side
 * `BridgedPasskey`. Used in login list items. */
export type NativeAutofillPasskey = {
    keyId: string;
    rpId: string;
    userName: string;
    /** Base64-encoded */
    userHandle: string;
    /** Base64-encoded */
    credentialId: string;
    domain: string;
    createTime: number;
    deviceName: string;
    appVersion: string;
};

/** Full passkey credential material. Mirrors swift-side
 * `BridgedCredentials.Passkey`. Used during authentication. */
export type NativeAutofillCredentialsPasskey = {
    keyId: string;
    rpId: string;
    userName: string;
    /** Base64-encoded */
    userHandle: string;
    /** Base64-encoded */
    credentialId: string;
    /** Base64-encoded */
    content: string;
};

export type NativeAutofillLogin = {
    shareId: string;
    itemId: string;
    title: string;
    emailOrUsername: string;
    hasTotp: boolean;
    shared: boolean;
    /** All rules, `Never` included: the extension matches them with the Rust `UrlMatcher` */
    autofillUrls: AutofillUrl[];
    passkeys: NativeAutofillPasskey[];
    createTime: number;
    modifyTime: number;
    lastUseTime: number;
};

export type NativeAutofillCredentials = {
    password: string;
    totpUri: string;
    passkeys: NativeAutofillCredentialsPasskey[];
    hasAdvancedUrlRule: boolean;
};

/** Full passkey data produced during registration. Mirrors swift-side `Passkey`
 * and the Rust `PasskeyData` NAPI struct. */
export type NativePasskeyCreation = {
    keyId: string;
    /** Base64-encoded passkey content */
    content: string;
    domain: string;
    rpId: string;
    rpName: string;
    userName: string;
    userDisplayName: string;
    userId: string;
    /** Base64-encoded */
    credentialId: string;
    /** Base64-encoded */
    userHandle: string;
};
