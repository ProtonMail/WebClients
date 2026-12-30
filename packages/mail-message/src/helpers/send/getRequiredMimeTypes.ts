import { MIME_TYPES } from '@proton/shared/lib/constants';
import type { PackageStatus } from '@proton/shared/lib/interfaces/mail/crypto';
import type { SimpleMap } from '@proton/shared/lib/interfaces/utils';
import { PACKAGE_TYPE } from '@proton/shared/lib/mail/mailSettings';

import type { SendPreferences } from './interface';

type PackagePreferences = Pick<SendPreferences, 'mimeType' | 'pgpScheme' | 'encrypt' | 'sign'>;

export const getRequiredMimeTypes = (sendPreferencesMap: SimpleMap<PackagePreferences>) => {
    const required: PackageStatus = {};

    for (const preferences of Object.values(sendPreferencesMap)) {
        if (!preferences) {
            continue;
        }
        const { mimeType, pgpScheme, encrypt, sign } = preferences;
        if (mimeType === MIME_TYPES.PLAINTEXT || mimeType === MIME_TYPES.DEFAULT) {
            required[mimeType] = true;
        }
        if (pgpScheme === PACKAGE_TYPE.SEND_PGP_MIME) {
            // Unsigned, unencrypted PGP/MIME recipients use the regular HTML package.
            required[encrypt || sign ? MIME_TYPES.MIME : MIME_TYPES.DEFAULT] = true;
        }
    }

    return Object.values(MIME_TYPES).filter((type) => required[type]);
};
