import type { PublicKeyReference } from '@protontech/crypto';

import type { KeyTransparencyVerificationResult } from '@proton/key-transparency/interfaces';
import type { MIME_TYPES } from '@proton/shared/lib/constants';
import type { PACKAGE_TYPE } from '@proton/shared/lib/mail/mailSettings';

import type { EncryptionPreferencesError } from '../encryptionPreferences/encryptionPreferences';

export interface SendPreferences {
    encrypt: boolean;
    sign: boolean;
    pgpScheme: PACKAGE_TYPE;
    mimeType: MIME_TYPES;
    publicKeys?: PublicKeyReference[];
    isPublicKeyPinned?: boolean;
    hasApiKeys: boolean;
    hasPinnedKeys: boolean;
    encryptionDisabled: boolean; // if `encryptionDisabled` is true, `encrypt` will always be false
    warnings?: string[];
    error?: EncryptionPreferencesError;
    ktVerificationResult?: KeyTransparencyVerificationResult;
    /** @dev needed for BYOE exception, see `getMaybeAlteredSendInfoForBYOE` */
    isInternal: boolean;
}
