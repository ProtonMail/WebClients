import type { Message } from '@proton/shared/lib/interfaces/mail/Message';
import { isEO, isSign } from '@proton/shared/lib/mail/messages';

import type { EncryptionPreferences } from '../encryptionPreferences/encryptionPreferences';
import type { SendPreferences } from './interface';
import { getPGPSchemeAndMimeType } from './sendPreferences';

/**
 * Get the send preferences for sending a message based on the encryption preferences
 * for sending to an email address, and the message preferences.
 */
const getSendPreferences = (
    encryptionPreferences: EncryptionPreferences,
    message?: Partial<Message>
): SendPreferences => {
    const {
        encrypt,
        sign,
        sendKey,
        isSendKeyPinned,
        hasApiKeys,
        hasPinnedKeys,
        warnings,
        error,
        ktVerificationResult,
        isInternalWithDisabledE2EEForMail,
    } = encryptionPreferences;
    const isEncryptedToOutside = isEO(message);
    // override encrypt if necessary
    const newEncrypt = isInternalWithDisabledE2EEForMail ? false : encrypt || isEncryptedToOutside;
    // override sign if necessary
    // (i.e. when the contact sign preference is false and the user toggles "Sign" on the composer)
    const newSign = isEncryptedToOutside || isInternalWithDisabledE2EEForMail ? false : sign || isSign(message);
    // cast PGP scheme into what API expects. Override if necessary
    const { pgpScheme, mimeType } = getPGPSchemeAndMimeType({ ...encryptionPreferences, sign: newSign }, message);

    return {
        encrypt: newEncrypt,
        sign: newSign,
        pgpScheme,
        mimeType,
        publicKeys: sendKey ? [sendKey] : undefined,
        isPublicKeyPinned: isSendKeyPinned,
        hasApiKeys,
        hasPinnedKeys,
        warnings,
        error,
        ktVerificationResult,
        encryptionDisabled: isInternalWithDisabledE2EEForMail,
        isInternal: encryptionPreferences.isInternal,
    };
};

export default getSendPreferences;
