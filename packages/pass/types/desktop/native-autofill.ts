/** Lightweight passkey summary — mirrors `BridgedPasskey`. Used in login list items. */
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

/** Full passkey credential material — mirrors `BridgedCredentials.Passkey`. */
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
    urls: string[];
    passkeys: NativeAutofillPasskey[];
    createTime: number;
    modifyTime: number;
    lastUseTime: number;
};

export type NativeAutofillCredentials = {
    password: string;
    totpUri: string;
    passkeys: NativeAutofillCredentialsPasskey[];
};
