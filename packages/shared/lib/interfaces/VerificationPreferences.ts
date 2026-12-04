import type { PublicKeyReference } from '@protontech/crypto';

import type { KeyTransparencyVerificationResult } from './KeyTransparency';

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
