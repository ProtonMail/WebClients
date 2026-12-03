import { useEffect, useRef } from 'react';

import { useAnnounce } from '@proton/components/components/liveAnnouncer/useAnnounce';
import { useMeetSelector } from '@proton/meet/store/hooks';
import { selectChatMessages } from '@proton/meet/store/slices/chatAndReactionsSlice';
import { MENTION_SNACKBAR_TIMEOUT, SNACKBAR_TIMEOUT } from '@proton/meet/store/slices/meetingSnackbarsSlice';
import {
    selectLocalParticipantIdentity,
    selectParticipantDecryptedNameMap,
} from '@proton/meet/store/slices/participants/participantsSlice';
import { isRelevantThreadMessage } from '@proton/meet/utils/isRelevantThreadMessage';
import { isParticipantMentioned } from '@proton/meet/utils/mentions/mentionToken';
import { useFlag } from '@proton/unleash/useFlag';

import { useMessagePlainText } from '../../../hooks/useMessagePlainText';
import { announcementMessages } from '../messages';

export const useChatAnnouncements = () => {
    const announce = useAnnounce();

    const chatMessages = useMeetSelector(selectChatMessages);
    const nameMap = useMeetSelector(selectParticipantDecryptedNameMap);
    const localIdentity = useMeetSelector(selectLocalParticipantIdentity);
    const toMessagePlainText = useMessagePlainText();
    const isMentionsEnabled = useFlag('MeetChatMentions');

    // Skip pre-mount messages.
    const processedCountRef = useRef<number | null>(null);

    useEffect(() => {
        if (processedCountRef.current === null) {
            processedCountRef.current = chatMessages.length;
            return;
        }

        const newMessages = chatMessages.slice(processedCountRef.current);
        processedCountRef.current = chatMessages.length;

        for (const message of newMessages) {
            if (message.identity === localIdentity) {
                continue;
            }

            const isMentioned = isMentionsEnabled && isParticipantMentioned(message.message, localIdentity);

            if (
                message.isMissingRoot ||
                (!isMentioned && !isRelevantThreadMessage(message, chatMessages, localIdentity))
            ) {
                continue;
            }

            const plainTextMessage = toMessagePlainText(message.message, message.attachment);
            const senderName = nameMap[message.identity];

            announce(
                isMentioned
                    ? announcementMessages.mentionedYou(plainTextMessage, senderName)
                    : announcementMessages.newChatMessage(plainTextMessage, senderName),
                {
                    dedupeKey: `chat-${message.id}`,
                    politeness: 'polite',
                    maxWaitMs: isMentioned ? MENTION_SNACKBAR_TIMEOUT : SNACKBAR_TIMEOUT,
                }
            );
        }
    }, [chatMessages, nameMap, localIdentity, announce, toMessagePlainText, isMentionsEnabled]);
};
