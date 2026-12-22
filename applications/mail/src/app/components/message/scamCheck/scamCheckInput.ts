import type { MessageState } from '@proton/mail-message/store/messages/messagesTypes';
import { canonicalizeEmail } from '@proton/shared/lib/helpers/email';
import type { ContactEmail } from '@proton/shared/lib/interfaces/contacts/Contact';
import {
    getAttachments,
    isAutoFlaggedPhishing,
    isDMARCValidationFailure,
    isSuspicious,
} from '@proton/shared/lib/mail/messages';
import uniqueBy from '@proton/utils/uniqueBy';

import { truncateBody } from '../../../lumo/helpers/messages';
import type { VisibleText } from '../../../lumo/helpers/visibleText';
import type { ScamCheckInput } from './scamCheckTypes';

export const MAX_SCAM_CHECK_LINKS = 30;
export const MAX_SCAM_CHECK_LINK_TEXT_CHARS = 200;
export const MAX_SCAM_CHECK_LINK_HREF_CHARS = 300;

const normalizeName = (name: string): string => {
    return name.trim().toLowerCase();
};

const senderNameMatchesOtherContact = (
    senderName: string,
    senderContactIDs: Set<string>,
    contactEmails: ContactEmail[]
): boolean => {
    const name = normalizeName(senderName);
    if (!name) {
        return false;
    }
    return contactEmails.some((contactEmail) => {
        return normalizeName(contactEmail.Name) === name && !senderContactIDs.has(contactEmail.ContactID);
    });
};

export const buildScamCheckInput = (
    message: MessageState,
    contactEmails: ContactEmail[],
    visible: VisibleText
): ScamCheckInput => {
    const senderAddress = message.data?.Sender?.Address ?? '';
    const senderName = message.data?.Sender?.Name ?? '';
    const canonicalSender = canonicalizeEmail(senderAddress);
    const senderContactIDs = new Set(
        contactEmails
            .filter(({ Email }) => {
                return canonicalizeEmail(Email) === canonicalSender;
            })
            .map(({ ContactID }) => {
                return ContactID;
            })
    );

    return {
        senderAddress,
        senderName,
        subject: message.data?.Subject ?? '',
        differingReplyTos: (message.data?.ReplyTos ?? [])
            .map(({ Address }) => {
                return Address;
            })
            .filter((address) => {
                return canonicalizeEmail(address) !== canonicalSender;
            }),
        dmarcFailed: isDMARCValidationFailure(message.data),
        autoFlaggedPhishing: isAutoFlaggedPhishing(message.data),
        suspicious: isSuspicious(message.data),
        senderInContacts: senderContactIDs.size > 0,
        senderNameMatchesOtherContact: senderNameMatchesOtherContact(senderName, senderContactIDs, contactEmails),
        links: uniqueBy(visible.links, ({ text, href }) => {
            return `${text}\n${href}`;
        })
            .slice(0, MAX_SCAM_CHECK_LINKS)
            .map(({ text, href }) => {
                return {
                    text: truncateBody(text, MAX_SCAM_CHECK_LINK_TEXT_CHARS),
                    href: truncateBody(href, MAX_SCAM_CHECK_LINK_HREF_CHARS),
                };
            }),
        attachments: getAttachments(message.data).map(({ Name, MIMEType }) => {
            return { name: Name ?? '', mimeType: MIMEType ?? '' };
        }),
        body: truncateBody(visible.text),
        concealedTextRemoved: visible.concealedTextRemoved,
    };
};
