import { useCallback } from 'react';

import { serverTime } from '@protontech/crypto';
import { c, msgid } from 'ttag';

import { useAddresses } from '@proton/account/addresses/hooks';
import { useNotifications } from '@proton/app-context/useNotifications';
import useGetEncryptionPreferences from '@proton/components/hooks/useGetEncryptionPreferences';
import useModals from '@proton/components/hooks/useModals';
import { getAddressFromEmail } from '@proton/mail-message/helpers/addresses';
import type { EncryptionPreferencesError } from '@proton/mail-message/helpers/encryptionPreferences/encryptionPreferences';
import { removeMessageRecipients, uniqueMessageRecipients } from '@proton/mail-message/helpers/message/cleanMessage';
import {
    locateBlockquote,
    locatePlaintextInternalBlockquotes,
    removeSignatureFromHTMLMessage,
    removeSignatureFromPlainTextMessage,
} from '@proton/mail-message/helpers/message/messageBlockquote';
import getSendPreferences from '@proton/mail-message/helpers/send/getSendPreferences';
import type { SendPreferences } from '@proton/mail-message/helpers/send/interface';
import { useContactsMap } from '@proton/mail-message/hooks/contact/useContacts';
import { useGetMessage } from '@proton/mail-message/hooks/message/useGetMessage';
import type { MapSendInfo } from '@proton/mail-message/models/crypto';
import type { MessageStateWithData } from '@proton/mail-message/store/messages/messagesTypes';
import { HOUR } from '@proton/shared/lib/constants';
import { getIsBYOEAddress } from '@proton/shared/lib/helpers/address';
import { isNoReplyEmail, validateEmailAddress } from '@proton/shared/lib/helpers/email';
import { mentionAttachment } from '@proton/shared/lib/helpers/emailAttachment';
import { getItem } from '@proton/shared/lib/helpers/storage';
import { normalize } from '@proton/shared/lib/helpers/string';
import type { SimpleMap } from '@proton/shared/lib/interfaces/utils';
import { getRecipients, getRecipientsAddresses, isPlainText } from '@proton/shared/lib/mail/messages';
import unique from '@proton/utils/unique';

import SendWithChangedPreferencesModal, {
    PREFERENCE_CHANGE_TYPE,
} from '../../components/composer/addresses/SendWithChangedPreferencesModal';
import SendWithErrorsModal from '../../components/composer/addresses/SendWithErrorsModal';
import SendWithExpirationModal from '../../components/composer/addresses/SendWithExpirationModal';
import SendWithWarningsModal from '../../components/composer/addresses/SendWithWarningsModal';
import { MESSAGE_ALREADY_SENT_INTERNAL_ERROR, NO_REPLY_EMAIL_DONT_SHOW_AGAIN_KEY } from '../../constants';

interface Verifications {
    alreadySent?: boolean;
    noRecipients?: boolean;
    noSubject?: boolean;
    noReplyEmail?: boolean;
    noAttachments?: boolean;
}

// By default, all verifications are enabled
const defaultVerifications: Verifications = {
    alreadySent: true,
    noRecipients: true,
    noSubject: true,
    noReplyEmail: true,
    noAttachments: true,
};

export const useSendVerifications = (
    handleNoRecipients?: () => void,
    handleNoSubjects?: () => void,
    handleNoAttachments?: (keyword: string) => void,
    handleNoReplyEmail?: (email: string) => void
) => {
    const { createModal } = useModals();
    const [addresses] = useAddresses();
    const { createNotification } = useNotifications();
    const getEncryptionPreferences = useGetEncryptionPreferences();
    const getMessage = useGetMessage();
    const contactsMap = useContactsMap();
    const dontShowNoReplyAgain = getItem(NO_REPLY_EMAIL_DONT_SHOW_AGAIN_KEY) === 'true';

    const preliminaryVerifications = useCallback(
        async (message: MessageStateWithData, optionalVerifications: Verifications = {}): Promise<void> => {
            const verifications = {
                ...defaultVerifications,
                ...optionalVerifications,
            };

            const { AddressID } = message.data;

            const msg = getMessage(message.localID);
            // Message already sent
            if (verifications.alreadySent && msg?.draftFlags?.isSentDraft) {
                throw new Error(MESSAGE_ALREADY_SENT_INTERNAL_ERROR);
            }

            // No recipients
            if (verifications.noRecipients && !getRecipients(message.data).length) {
                if (handleNoRecipients) {
                    await handleNoRecipients();
                }
            }

            // Skip no-reply email detection if the user has already dismissed the modal
            if (verifications.noReplyEmail && !dontShowNoReplyAgain) {
                // Detect if the user tries to send a message to a no-reply email address
                const emails = getRecipientsAddresses(message.data);
                const noReplyEmail = emails.find((email) => isNoReplyEmail(email));

                // If a no-reply email address is detected, display a modal asking the user if they want to send the message anyway
                if (noReplyEmail) {
                    if (handleNoReplyEmail) {
                        await handleNoReplyEmail(noReplyEmail);
                    }
                }
            }

            // Empty subject
            if (verifications.noSubject && !message.data.Subject) {
                if (handleNoSubjects) {
                    await handleNoSubjects();
                }
            }
            if (verifications.noAttachments) {
                const messageIsPlainText = isPlainText(message.data);

                const [contentBeforeBlockquote] = messageIsPlainText
                    ? locatePlaintextInternalBlockquotes(message.messageDocument?.plainText)
                    : locateBlockquote(message.messageDocument?.document);

                const contentWithoutSignature = messageIsPlainText
                    ? removeSignatureFromPlainTextMessage(contentBeforeBlockquote, AddressID, addresses)
                    : removeSignatureFromHTMLMessage(contentBeforeBlockquote);

                const normalized = normalize(`${message.data.Subject} ${contentWithoutSignature || ''}`);
                const [keyword] = mentionAttachment(normalized) || [];

                // Attachment word without attachments
                if (keyword && !message.data.Attachments.length) {
                    if (handleNoAttachments) {
                        await handleNoAttachments(keyword);
                    }
                }
            }
        },
        [
            addresses,
            dontShowNoReplyAgain,
            handleNoAttachments,
            handleNoReplyEmail,
            handleNoRecipients,
            handleNoSubjects,
            getMessage,
        ]
    );

    const extendedVerifications = useCallback(
        async (
            message: MessageStateWithData,
            trustedMapSendInfo: MapSendInfo
        ): Promise<{
            cleanMessage: MessageStateWithData;
            mapSendPrefs: SimpleMap<SendPreferences>;
            hasChanged: boolean;
        }> => {
            const uniqueMessage = {
                ...message,
                data: uniqueMessageRecipients(message.data),
            };
            const recipientEmails = unique(getRecipientsAddresses(uniqueMessage.data));

            // Invalid addresses
            const invalids = recipientEmails.filter((email) => !validateEmailAddress(email));
            if (invalids.length > 0) {
                const invalidAddresses = invalids.join(', ');
                createNotification({
                    text: c('Send email with warnings').ngettext(
                        msgid`The following address is not valid: ${invalidAddresses}`,
                        `The following addresses are not valid: ${invalidAddresses}`,
                        invalids.length
                    ),
                    type: 'error',
                });
                throw new Error();
            }

            const emailWarnings: { [email: string]: string[] } = {};
            const mapSendPrefs: SimpleMap<SendPreferences> = {};
            const sendErrors: { [email: string]: EncryptionPreferencesError } = {};
            const emailsWithMissingPreferences: string[] = [];
            const emailsWithE2EEDisabled: string[] = [];
            const expiresNotEncrypted: string[] = [];

            const senderAddress = addresses ? getAddressFromEmail(addresses, message.data?.Sender.Address) : undefined;
            const isBYOESender = senderAddress ? getIsBYOEAddress(senderAddress) : false;
            const hasOnlyInternalRecipients = recipientEmails.every(
                (recipient) => trustedMapSendInfo[recipient]?.sendPreferences?.isInternal
            );

            await Promise.all(
                recipientEmails.map(async (email) => {
                    if (isBYOESender && !hasOnlyInternalRecipients) {
                        // Skip re-fetch and verifications if a BYOE sender and external recipients are involved.
                        // We want to use the cached send preferences, which the lock icons reflect when all recipients use e2ee
                        // (even though the message will fail to send because of that).
                        // Otherwise, the lock icons are hidden (see `getMaybeAlteredSendInfoForBYOE`), so avoiding fetching
                        // last-minute contact or key changes will not be disruptive for the user.
                        const trustedSendPreferences = trustedMapSendInfo[email]?.sendPreferences;
                        if (trustedSendPreferences) {
                            // The MIME type is still derived again from the cached encryption preferences, since switching between plain text
                            // and HTML in the composer does not update the cached one, and using the outdated type can cause data loss.
                            const cachedEncryptionPrefs = await getEncryptionPreferences({
                                email,
                                lifetime: Infinity,
                                contactEmailsMap: contactsMap,
                            });
                            const { mimeType } = getSendPreferences(cachedEncryptionPrefs, message.data);
                            // Only the MIME type is taken, to prevent last-minute encryption pref changes from removing e2ee for a
                            // recipient (causing the message to go out unencrypted, contradicting the original locks).
                            // If the PGP scheme changed meanwhile via e.g. a sign preference change in a contact, the MIME type might
                            // not fit it: sending then fails when building the packages, which is preferable to sending outdated content.
                            mapSendPrefs[email] = { ...trustedSendPreferences, mimeType };
                        } else {
                            mapSendPrefs[email] = undefined;
                        }
                    } else {
                        let sendPreferences;
                        // We need to retrieve the most recent encryption preferences (thus bypassing & updating the cache), to avoid missing any of the latest legitimate changes
                        // that occured after the last contact update we received. This also re-downloads public encryption keys (both pinned and not).
                        // However, at this point the server could provide malicious encryption information, and the user cannot visually check
                        // whether something is off through the send status icons.
                        // Hence, we must compare the newly fetched data with the cached one, which the user could verify before hitting Send.
                        const lastMinuteEncryptionPrefs = await getEncryptionPreferences({
                            email,
                            lifetime: 0,
                            contactEmailsMap: contactsMap,
                        });
                        if (lastMinuteEncryptionPrefs.emailAddressWarnings?.length) {
                            emailWarnings[email] = lastMinuteEncryptionPrefs.emailAddressWarnings as string[];
                        }
                        const cachedSendInfo = trustedMapSendInfo[email];
                        if (!cachedSendInfo || !cachedSendInfo.contactSignatureInfo?.isVerified) {
                            // Cached data might not be available if the user clicks 'Send' before the icons are loaded,
                            // or in the UnsubscribeBanner context. In both cases, it's fine to use the last-minute preferences.
                            sendPreferences = getSendPreferences(lastMinuteEncryptionPrefs, message.data);
                        } else if (!lastMinuteEncryptionPrefs.isContactSignatureVerified) {
                            // The signed contact was deleted, or the contact signature was removed.
                            // Note: unpinning a key still results in a new signed contact body, so this block does not deal with that case.

                            if (
                                cachedSendInfo.sendPreferences?.encrypt &&
                                cachedSendInfo.sendPreferences?.isPublicKeyPinned
                            ) {
                                // We warn the user if the contact previously had encryption enabled and included a valid trusted key.
                                // This is needed because we cannot tell whether the user deleted the contact, or whether the action was faked by the server to try
                                // to downgrade encryption preferences maliciously.
                                emailsWithMissingPreferences.push(email);
                            }
                            sendPreferences = getSendPreferences(lastMinuteEncryptionPrefs, message.data);
                        } else {
                            // We have both verified cached preferences and verified last-minute preferences.
                            // We must check that the last-minute preferences' signature is newer than the cached one, and that it was created recently,
                            // otherwise the server might be trying to downgrade the encryption preferences maliciously.
                            const cachedSignatureTime = cachedSendInfo.contactSignatureInfo.creationTime!;
                            const lastMinuteSignatureTime = lastMinuteEncryptionPrefs.contactSignatureTimestamp!;
                            const lastMinuteSignatureAge = Math.abs(+lastMinuteSignatureTime - +serverTime());
                            if (
                                +lastMinuteSignatureTime < +cachedSignatureTime ||
                                (+lastMinuteSignatureTime !== +cachedSignatureTime &&
                                    lastMinuteSignatureAge > 24 * HOUR)
                            ) {
                                // The server sent us an old last-minute contact signature. This should never happen, since the server time is used when signing.
                                // This might be an attempt to downgrade the encryption preferences, so we silently discard last-minute prefs and send with cached ones.
                                sendPreferences = cachedSendInfo.sendPreferences!;
                            } else {
                                // The last-minute signature is newer than the cached one, and was created recently enough, so
                                // even if the pinned keys are removed at the last minute, we can be positive that the user made those changes.
                                // Thus, we can now trust & use the last-minute preferences.
                                sendPreferences = getSendPreferences(lastMinuteEncryptionPrefs, message.data);
                                // In the case of internal addresses with E2EE disabled for mail, pinned keys are automatically ignored.
                                // So even if the last-minute contact signature is verified, we must warn the user if the recipient has just disabled E2EE on their address
                                if (
                                    sendPreferences.encryptionDisabled &&
                                    !cachedSendInfo.sendPreferences?.encryptionDisabled
                                ) {
                                    emailsWithE2EEDisabled.push(email);
                                }
                            }
                        }
                        mapSendPrefs[email] = sendPreferences;
                        if (sendPreferences.error) {
                            sendErrors[email] = sendPreferences.error;
                        }
                        if (message.draftFlags?.expiresIn && !sendPreferences.encrypt) {
                            expiresNotEncrypted.push(email);
                        }
                    }
                })
            );

            // Addresses with warnings
            const emailsWithWarnings = Object.keys(emailWarnings);
            if (emailsWithWarnings.length > 0) {
                await new Promise((resolve, reject) => {
                    createModal(
                        <SendWithWarningsModal
                            mapWarnings={emailWarnings}
                            onSubmit={() => resolve(undefined)}
                            onClose={reject}
                        />
                    );
                });
            }

            // Addresses with sending errors
            const emailsWithErrors = Object.keys(sendErrors);
            if (emailsWithErrors.length > 0) {
                await new Promise((resolve, reject) => {
                    const handleSendAnyway = () => {
                        for (const email of emailsWithErrors) {
                            const indexOfEmail = recipientEmails.findIndex((emailAddress) => emailAddress === email);
                            recipientEmails.splice(indexOfEmail, 1);
                            delete mapSendPrefs[email];
                        }
                        resolve(undefined);
                    };
                    createModal(
                        <SendWithErrorsModal
                            mapErrors={sendErrors}
                            cannotSend={emailsWithErrors.length === recipientEmails.length}
                            onSubmit={handleSendAnyway}
                            onClose={reject}
                        />
                    );
                });
            }

            // Addresses where E2EE was disabled at the last minute
            if (emailsWithE2EEDisabled.length > 0) {
                await new Promise((resolve, reject) => {
                    createModal(
                        <SendWithChangedPreferencesModal
                            emails={emailsWithE2EEDisabled}
                            changeType={PREFERENCE_CHANGE_TYPE.E2EE_DISABLED}
                            onSubmit={() => resolve(undefined)}
                            onClose={reject}
                        />
                    );
                });
            }

            // Addresses with missing preferences
            if (emailsWithMissingPreferences.length > 0) {
                await new Promise((resolve, reject) => {
                    createModal(
                        <SendWithChangedPreferencesModal
                            emails={emailsWithMissingPreferences}
                            changeType={PREFERENCE_CHANGE_TYPE.CONTACT_DELETED}
                            onSubmit={() => resolve(undefined)}
                            onClose={reject}
                        />
                    );
                });
            }

            // Expiration and addresses with no encryptions
            if (expiresNotEncrypted.length > 0) {
                await new Promise((resolve, reject) => {
                    createModal(
                        <SendWithExpirationModal
                            emails={expiresNotEncrypted}
                            onSubmit={() => resolve(undefined)}
                            onClose={reject}
                        />
                    );
                });
            }

            // Prepare and save draft
            const cleanMessage = {
                ...message,
                data: removeMessageRecipients(uniqueMessage.data, emailsWithErrors),
            } as MessageStateWithData;

            return { cleanMessage, mapSendPrefs, hasChanged: emailsWithErrors.length > 0 };
        },
        [addresses, contactsMap, createModal, createNotification, getEncryptionPreferences]
    );

    return { preliminaryVerifications, extendedVerifications };
};
