import { MIME_TYPES } from '@proton/shared/lib/constants';
import type { Api } from '@proton/shared/lib/interfaces/Api';
import type { Package, Packages } from '@proton/shared/lib/interfaces/mail/crypto';
import type { SimpleMap } from '@proton/shared/lib/interfaces/utils';
import { addReceived } from '@proton/shared/lib/mail/messages';

import type { DecryptedAttachment } from '../../../store/attachments/attachmentsTypes';
import type { MessageKeys, MessageState } from '../../../store/messages/messagesTypes';
import { getPlainText } from '../../message/messageContent';
import { prepareExport } from '../../message/messageExport';
import { getRequiredMimeTypes } from '../getRequiredMimeTypes';
import type { SendPreferences } from '../interface';
import { constructMime } from '../sendMimeBuilder';

// Reference: Angular/src/app/composer/services/encryptMessage.js
// Reference: Angular/src/app/composer/services/generateTopPackages.js

/**
 * Generates the mime top-level packages, which include all attachments in the body.
 * Build the multipart/alternate MIME entity containing both the HTML and plain text entities.
 */
const generateMimePackage = async (
    message: MessageState,
    messageKeys: MessageKeys,
    getAttachment: (ID: string) => DecryptedAttachment | undefined,
    onUpdateAttachment: (ID: string, attachment: DecryptedAttachment) => void,
    api: Api
): Promise<Package> => ({
    Flags: addReceived(message.data?.Flags),
    Addresses: {},
    MIMEType: MIME_TYPES.MIME,
    Body: await constructMime(message, messageKeys, getAttachment, onUpdateAttachment, api),
});

const generatePlainTextPackage = async (message: MessageState): Promise<Package> => ({
    Flags: addReceived(message.data?.Flags),
    Addresses: {},
    MIMEType: MIME_TYPES.PLAINTEXT,
    Body: getPlainText(message, true),
});

const generateHTMLPackage = async (message: MessageState): Promise<Package> => ({
    Flags: addReceived(message.data?.Flags),
    Addresses: {},
    MIMEType: MIME_TYPES.DEFAULT,
    // We NEVER upconvert, if the user wants html: plaintext is actually fine as well
    Body: prepareExport(message),
});

/**
 * Generates all top level packages. The top level packages have unencrypted bodies which are encrypted later on
 * once the sub level packages are attached, so we know with which keys we need to encrypt the bodies with.
 * Top level packages that are not needed are not generated.
 */
export const generateTopPackages = async (
    message: MessageState,
    messageKeys: MessageKeys,
    mapSendPrefs: SimpleMap<SendPreferences>,
    getAttachment: (ID: string) => DecryptedAttachment | undefined,
    onUpdateAttachment: (ID: string, attachment: DecryptedAttachment) => void,
    api: Api
): Promise<Packages> => {
    const packages: Packages = {};

    await Promise.all(
        getRequiredMimeTypes(mapSendPrefs).map(async (type) => {
            switch (type) {
                case MIME_TYPES.MIME:
                    packages[MIME_TYPES.MIME] = await generateMimePackage(
                        message,
                        messageKeys,
                        getAttachment,
                        onUpdateAttachment,
                        api
                    );
                    return;
                case MIME_TYPES.PLAINTEXT:
                    packages[MIME_TYPES.PLAINTEXT] = await generatePlainTextPackage(message);
                    return;
                case MIME_TYPES.DEFAULT:
                    packages[MIME_TYPES.DEFAULT] = await generateHTMLPackage(message);
                    return;
                default:
                    throw new Error(); // Should never happen.
            }
        })
    );

    return packages;
};
