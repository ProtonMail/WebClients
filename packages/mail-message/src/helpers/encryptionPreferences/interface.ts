import type { PublicKeyReference } from '@protontech/crypto';

import type { ApiKeysConfig, KeyTransparencyVerificationResult } from '@proton/key-transparency/interfaces';
import type {
    API_KEY_SOURCE,
    CONTACT_MIME_TYPES,
    CONTACT_PGP_SCHEMES,
    PGP_SCHEMES,
} from '@proton/shared/lib/constants';
import type { Address } from '@proton/shared/lib/interfaces/Address';
import type { PinnedKeysConfig } from '@proton/shared/lib/interfaces/EncryptionPreferences';
import type { MailSettings } from '@proton/shared/lib/interfaces/MailSettings';

export interface SelfSend {
    address: Address;
    publicKey?: PublicKeyReference;
    canSend?: boolean;
}

export interface PublicKeyConfigs {
    emailAddress: string;
    apiKeysConfig: ApiKeysConfig;
    pinnedKeysConfig: PinnedKeysConfig;
    mailSettings: MailSettings;
    /** whether to pick v6/PQC keys over v4 ones if available, for security; doing so may come with a performance hit. */
    preferV6Keys: boolean;
}

export interface ContactPublicKeyModel {
    emailAddress: string;
    publicKeys: {
        apiKeys: PublicKeyReference[];
        pinnedKeys: PublicKeyReference[];
        verifyingPinnedKeys: PublicKeyReference[]; // Subset of pinned keys not marked as compromised
    };
    encrypt?: boolean;
    sign?: boolean;
    mimeType: CONTACT_MIME_TYPES;
    scheme: CONTACT_PGP_SCHEMES;
    isInternalWithDisabledE2EEForMail: boolean; // Both `encrypt` and `isInternalWithDisabledE2EEForMail` might be true at this stage
    trustedFingerprints: Set<string>;
    obsoleteFingerprints: Set<string>; // Keys that are not allowed to encrypt, because they are marked as obsolete.
    encryptionCapableFingerprints: Set<string>; // Keys that are capable of encryption (regardless of whether they are allowed to encrypt).
    compromisedFingerprints: Set<string>; // Keys that are not allowed to encrypt nor sign, because they are marked as compromised
    primaryKeyFingerprints: Set<string>; // either one or two keys (one v4 and maybe one v6)
    isPGPExternal: boolean;
    isPGPInternal: boolean;
    isPGPExternalWithExternallyFetchedKeys: boolean; // Keys from e.g. WKD or keys.openpgp.org (KOO)
    isPGPExternalWithoutExternallyFetchedKeys: boolean;
    pgpAddressDisabled: boolean;
    isContact: boolean;
    isContactSignatureVerified?: boolean;
    contactSignatureTimestamp?: Date;
    emailAddressWarnings?: string[];
    emailAddressErrors?: string[];
    ktVerificationResult?: KeyTransparencyVerificationResult;
}

export interface ContactPublicKeyModelWithApiKeySource extends ContactPublicKeyModel {
    apiKeysSourceMap: Partial<{ [source in API_KEY_SOURCE]: Set<string> }>; // map source to fingerprints
}

export interface PublicKeyModel {
    emailAddress: string;
    publicKeys: {
        apiKeys: PublicKeyReference[];
        pinnedKeys: PublicKeyReference[];
        verifyingPinnedKeys: PublicKeyReference[];
    };
    encrypt: boolean;
    sign: boolean;
    mimeType: CONTACT_MIME_TYPES;
    scheme: PGP_SCHEMES;
    isInternalWithDisabledE2EEForMail: boolean; // Both `encrypt` and `isInternalWithDisabledE2EEForMail` might be true at this stage
    trustedFingerprints: Set<string>;
    obsoleteFingerprints: Set<string>;
    encryptionCapableFingerprints: Set<string>;
    compromisedFingerprints: Set<string>;
    isPGPExternal: boolean;
    isPGPInternal: boolean;
    isPGPExternalWithExternallyFetchedKeys: boolean; // Keys from e.g. WKD or keys.openpgp.org (KOO)
    isPGPExternalWithoutExternallyFetchedKeys: boolean;
    pgpAddressDisabled: boolean;
    isContact: boolean;
    isContactSignatureVerified?: boolean;
    contactSignatureTimestamp?: Date;
    emailAddressWarnings?: string[];
    emailAddressErrors?: string[];
    ktVerificationResult?: KeyTransparencyVerificationResult;
}
