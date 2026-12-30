import type { PublicKeyReference } from '@protontech/crypto';

import type { ContactEmail } from '@proton/shared/lib/interfaces/contacts/Contact';

import type { KeyTransparencyVerificationResult } from '../interfaces';

export interface VerificationPreferences {
    isOwnAddress: boolean;
    /**
     * Keys to use for verification, trusted via contact pinning or KT for third-party addresses.
     * An empty list does not always mean verification can be skipped:
     * use `shouldCheckSignatureVerificationStatus()` to decide.
     */
    verifyingKeys: PublicKeyReference[];
    apiKeys: PublicKeyReference[];
    pinnedKeys: PublicKeyReference[];
    compromisedKeysFingerprints?: Set<string>;
    pinnedKeysFingerprints?: Set<string>;
    ktVerificationResult?: KeyTransparencyVerificationResult;
    pinnedKeysVerified?: boolean;
    apiKeysErrors?: string[];
}

export type GetVerificationPreferences = ({
    email,
    lifetime,
    contactEmailsMap,
}: {
    email: string;
    lifetime?: number;
    contactEmailsMap?: { [email: string]: ContactEmail | undefined };
}) => Promise<VerificationPreferences>;

/**
 * When verifying signatures using `verificationPreferences.verifyingKeys`,
 * if those keys are missing, it does not mean the verification can be skipped:
 * if pinned keys are present, but are all marked as compromised, they won't be
 * returned as `verifyingKeys`.
 *
 * This function helps determine whether the signature verification status should be checked,
 * based on the verification preferences.
 */
export const shouldCheckSignatureVerificationStatus = (verificationPreferences: VerificationPreferences) =>
    verificationPreferences.pinnedKeys.length > 0 || verificationPreferences.verifyingKeys.length > 0;

const getIsValidForVerifying = (fingerprint: string, compromisedFingerprints: Set<string>) => {
    return !compromisedFingerprints.has(fingerprint);
};

export const getVerifyingKeys = (keys: PublicKeyReference[], compromisedFingerprints: Set<string>) => {
    return keys.filter((key) => getIsValidForVerifying(key.getFingerprint(), compromisedFingerprints));
};
