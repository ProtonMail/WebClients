import type { MessageState } from '@proton/mail-message/store/messages/messagesTypes';
import { canonicalizeEmail, getEmailParts } from '@proton/shared/lib/helpers/email';
import type { Recipient } from '@proton/shared/lib/interfaces/Address';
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

const SIMPLELOGIN_REVERSE_ALIAS_DOMAIN = 'simplelogin.co';
const SIMPLELOGIN_DISPLAY_NAME_ADDRESS = / - (\S+) at (\S+)$/;
const SIMPLELOGIN_RANDOM_SUFFIX = /^[a-z0-9]+$/;

/** SimpleLogin writes `a.b@c.d` as the local part `a_b_at_c_d_<random suffix>` of its reverse alias. */
const reverseAliasEncodes = (aliasLocalPart: string, address: string): boolean => {
    const prefix = `${address.toLowerCase().replace('@', '_at_').replaceAll('.', '_')}_`;
    return aliasLocalPart.startsWith(prefix) && SIMPLELOGIN_RANDOM_SUFFIX.test(aliasLocalPart.slice(prefix.length));
};

/**
 * A reverse alias is decoded only when the alias itself encodes the address, so a forged display name cannot hide
 * where replies go.
 */
const getDifferingReplyTo = (replyTo: Recipient, senderAddress: string): string | undefined => {
    const [localPart, domain] = getEmailParts(replyTo.Address);
    if (domain.toLowerCase() !== SIMPLELOGIN_REVERSE_ALIAS_DOMAIN) {
        return canonicalizeEmail(replyTo.Address) === canonicalizeEmail(senderAddress) ? undefined : replyTo.Address;
    }

    const aliasLocalPart = localPart.toLowerCase();
    if (reverseAliasEncodes(aliasLocalPart, senderAddress)) {
        return undefined;
    }

    const match = SIMPLELOGIN_DISPLAY_NAME_ADDRESS.exec(replyTo.Name ?? '');
    const displayedAddress = match ? `${match[1]}@${match[2]}` : '';
    return displayedAddress && reverseAliasEncodes(aliasLocalPart, displayedAddress)
        ? displayedAddress
        : replyTo.Address;
};

export const buildScamCheckInput = (message: MessageState, visible: VisibleText): ScamCheckInput => {
    const senderAddress = message.data?.Sender?.Address ?? '';

    return {
        senderAddress,
        senderName: message.data?.Sender?.Name ?? '',
        subject: message.data?.Subject ?? '',
        differingReplyTos: (message.data?.ReplyTos ?? []).flatMap((replyTo) => {
            return getDifferingReplyTo(replyTo, senderAddress) ?? [];
        }),
        dmarcFailed: isDMARCValidationFailure(message.data),
        autoFlaggedPhishing: isAutoFlaggedPhishing(message.data),
        suspicious: isSuspicious(message.data),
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
    };
};
