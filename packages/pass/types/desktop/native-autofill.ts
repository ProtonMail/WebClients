export type NativeAutofillPasskey = {
    rpId: string;
    userName: string;
    /** Base64-encoded */
    userHandle: string;
    /** Base64-encoded */
    credentialId: string;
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
    passkeys: NativeAutofillPasskey[];
};
