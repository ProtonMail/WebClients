import { MIME_TYPES } from '@proton/shared/lib/constants';
import type { Message } from '@proton/shared/lib/interfaces/mail/Message';
import type { AttachmentDirect, PackageDirect } from '@proton/shared/lib/interfaces/mail/crypto';
import type { RequireOnly, SimpleMap } from '@proton/shared/lib/interfaces/utils';
import { constructMime } from '@proton/shared/lib/mail/send/helpers';

import { getRequiredMimeTypes } from '../getRequiredMimeTypes';
import type { SendPreferences } from '../interface';

const { PLAINTEXT, DEFAULT, MIME } = MIME_TYPES;

/**
 * Generates the mime top-level packages, which include all attachments in the body.
 * Build the multipart/alternate MIME entity containing both the HTML and plain text entities.
 */
const generateMimePackage = (
    message: RequireOnly<Message, 'Body'>,
    attachmentData: { attachment: AttachmentDirect; data: string }
): PackageDirect => ({
    Addresses: {},
    MIMEType: MIME,
    Body: constructMime(message.Body, attachmentData),
});

const generatePlainTextPackage = (message: RequireOnly<Message, 'Body'>): PackageDirect => ({
    Addresses: {},
    MIMEType: PLAINTEXT,
    Body: message.Body,
});

const generateHTMLPackage = (message: RequireOnly<Message, 'Body'>): PackageDirect => ({
    Addresses: {},
    MIMEType: DEFAULT,
    // We NEVER upconvert, if the user wants html: plaintext is actually fine as well
    Body: message.Body,
});

/**
 * Generates all top level packages. The top level packages have unencrypted bodies which are encrypted later on
 * once the sub level packages are attached, so we know with which keys we need to encrypt the bodies with.
 * Top level packages that are not needed are not generated.
 */
export const generateTopPackages = ({
    message,
    sendPreferencesMap,
    attachmentData,
}: {
    message: RequireOnly<Message, 'Body'>;
    sendPreferencesMap: SimpleMap<SendPreferences>;
    attachmentData: { attachment: AttachmentDirect; data: string };
}): SimpleMap<PackageDirect> => {
    const packages: SimpleMap<PackageDirect> = {};

    for (const type of getRequiredMimeTypes(sendPreferencesMap)) {
        switch (type) {
            case MIME:
                packages[MIME] = generateMimePackage(message, attachmentData);
                break;
            case PLAINTEXT:
                packages[PLAINTEXT] = generatePlainTextPackage(message);
                break;
            case DEFAULT:
                packages[DEFAULT] = generateHTMLPackage(message);
                break;
            default:
                throw new Error(); // Should never happen.
        }
    }

    return packages;
};
