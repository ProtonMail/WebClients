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
    emailOrUsername: string;
    totpUri: string;
    urls: string[];
    passkeys: NativeAutofillPasskey[];
    lastUseTime: number;
};
