import { useCallback, useEffect } from 'react';

import { useRoomContext } from '@livekit/components-react';
import { ChatEventKind } from '@proton-meet/proton-meet-core';
import type { RemoteParticipant } from 'livekit-client';

import { useMeetErrorReporting } from '@proton/meet/hooks/useMeetErrorReporting';
import { useMeetDispatch, useMeetSelector, useMeetStore } from '@proton/meet/store/hooks';
import {
    addChatMessageReaction,
    addChatMessages,
    removeChatMessageReaction,
    selectChatMessages,
} from '@proton/meet/store/slices/chatAndReactionsSlice';
import {
    MeetingSideBars,
    selectPictureInPictureChatOpen,
    selectSideBarState,
} from '@proton/meet/store/slices/uiStateSlice';
import type { MeetChatMessage } from '@proton/meet/types/types';
import { isChatThreadExpanded } from '@proton/meet/utils/isChatThreadExpanded';
import { meetingLogger } from '@proton/meet/utils/meetingLogger';
import { escape } from '@proton/sanitize/escape';
import { binaryStringToUint8Array } from '@proton/shared/lib/helpers/encoding';
import { useFlag } from '@proton/unleash/useFlag';

import { useMeetCoreClient } from '../../contexts/MeetCoreClientContext';
import { PublishableDataTypes } from '../../types';
import { isShareUrl } from '../../utils/chatAttachments/attachmentLink';
import { clampChatMessageLength } from '../../utils/clampChatMessageLength';
import { decryptMessageWithRetry } from '../../utils/decryptMessageWithRetry';
import { isValidMessageString } from '../../utils/isValidMessageString';
import { isValidReactionEmoji } from '../../utils/isValidReactionEmoji';
import { retry } from '../../utils/retry';
import type { ChatIncomingEventInfoData } from '../../wasm/MeetCoreClient';

export const useChat = () => {
    const dispatch = useMeetDispatch();
    const store = useMeetStore();
    const room = useRoomContext();

    const sideBarState = useMeetSelector(selectSideBarState);
    const pictureInPictureChatOpen = useMeetSelector(selectPictureInPictureChatOpen);

    const meetCoreClient = useMeetCoreClient();

    const isChatOpen = sideBarState[MeetingSideBars.Chat] || pictureInPictureChatOpen;

    const isNewChatHandling = useFlag('MeetNewChatHandling');

    const { reportMeetError } = useMeetErrorReporting();

    const handleDataReceiveNew = useCallback(
        async (payload: Uint8Array<ArrayBuffer>, participant: RemoteParticipant) => {
            try {
                const decodedPayload = new TextDecoder().decode(payload);

                // Parsing the type from the string decoded payload as new data format breaks JSON.parse
                const type = decodedPayload.match(/"type"\s*:\s*"([^"]+)"/)?.[1];

                if (type && type !== PublishableDataTypes.Message) {
                    return;
                }

                // Decoding relies on MLS group state that may not be ready yet, so retry a few
                // times with increasing delays, mirroring the legacy decryption retry.
                const event = (await retry(() => meetCoreClient.decodeChat(payload), {
                    stopAfterFirstSuccess: true,
                })) as (ChatIncomingEventInfoData & { type: string }) | undefined;

                if (!event) {
                    // Decoding failed after all retries; surface it like the legacy decrypt path
                    // rather than dropping the message silently.
                    reportMeetError('Failed to decode chat event', { level: 'error' });
                    return;
                }

                // new version of decodeChat will preserve the type property for backwards compatibility
                if (event.type && event.type !== PublishableDataTypes.Message) {
                    return;
                }

                if (event.kind !== ChatEventKind.Message && event.kind !== ChatEventKind.Reaction) {
                    return;
                }

                const mlsSenderId = event.sender_participant_id;

                if (participant.identity !== mlsSenderId) {
                    reportMeetError('Chat event LiveKit identity does not match MLS sender', {
                        level: 'error',
                        context: {
                            participantIdentity: participant.identity,
                            senderParticipantId: mlsSenderId,
                            eventKind: event.kind,
                        },
                    });
                    return;
                }

                if (event.kind === ChatEventKind.Reaction) {
                    // An unreact references the original reaction event id via `replaces_id`.
                    if (event.replaces_id) {
                        dispatch(removeChatMessageReaction({ replacesId: event.replaces_id, identity: mlsSenderId }));
                        return;
                    }

                    const messageId = event.target_id;
                    const emoji = event.emoji;

                    if (!messageId || !emoji || !isValidReactionEmoji(emoji)) {
                        return;
                    }

                    dispatch(addChatMessageReaction({ reactionId: event.id, messageId, emoji, identity: mlsSenderId }));
                    return;
                }

                const text = event.text ?? '';
                if (text && (!isValidMessageString(text) || text.length > 50000)) {
                    return;
                }

                const attachment =
                    event.attachment && isShareUrl(event.attachment.url)
                        ? { url: event.attachment.url, expires: event.attachment.expires }
                        : undefined;

                if (!text && !attachment) {
                    return;
                }

                const sanitizedMessage = escape(clampChatMessageLength(text));

                // A reply carries the thread `topic_id` (which points at the root message id) and is
                // therefore not a root message of its own thread.
                const isReply = !!event.topic_id && event.topic_id !== event.id;

                const messagesToAdd: MeetChatMessage[] = [];

                // A reply is only seen when the chat is open and its parent thread is expanded; a
                // collapsed thread hides the reply, so it stays unseen.
                let seen = isChatOpen;
                if (isReply) {
                    const chatMessages = selectChatMessages(store.getState());
                    let root = chatMessages.find((m) => m.id === event.topic_id);

                    // The thread's root message is not available locally (e.g. it was sent before the
                    // local participant joined). Create a placeholder root the first time so the
                    // thread's open/seen state can be tracked like any other thread.
                    if (!root) {
                        root = {
                            id: event.topic_id as string,
                            timestamp: Number(event.received_at_ms),
                            identity: '',
                            seen: true,
                            message: '',
                            type: 'message',
                            topicId: event.topic_id,
                            isMissingRoot: true,
                        };
                        messagesToAdd.push(root);
                    }

                    seen = isChatOpen && isChatThreadExpanded(root);
                }

                const newMessage: MeetChatMessage = {
                    id: event.id,
                    timestamp: Number(event.received_at_ms),
                    identity: mlsSenderId,
                    seen,
                    message: sanitizedMessage,
                    attachment,
                    type: 'message',
                    inReplyToId: event.in_reply_to_id,
                    topicId: event.topic_id,
                };

                messagesToAdd.push(newMessage);

                dispatch(addChatMessages(messagesToAdd));
            } catch (error) {
                meetingLogger.error('Error handling chat event:', error);
            }
        },
        [dispatch, isChatOpen, meetCoreClient, reportMeetError, store]
    );

    const handleDataReceiveLegacy = useCallback(
        async (payload: Uint8Array<ArrayBuffer>, participant: RemoteParticipant) => {
            try {
                const decodedPayload = new TextDecoder().decode(payload);

                if (
                    !isValidMessageString(decodedPayload) ||
                    decodedPayload.length === 0 ||
                    decodedPayload.length > 50000
                ) {
                    return;
                }

                const decodedMessage = JSON.parse(decodedPayload);

                if (decodedMessage.type !== 'message') {
                    return;
                }

                const encryptedData = binaryStringToUint8Array(decodedMessage.message);

                const decryptedMessage = await decryptMessageWithRetry({
                    meetCoreClient,
                    encryptedData,
                    reportMeetError,
                    failureLabel: 'Failed to decrypt chat message',
                });

                if (!decryptedMessage) {
                    return;
                }

                const mlsSenderId = decryptedMessage.sender_participant_id;

                if (participant.identity !== mlsSenderId) {
                    reportMeetError('Chat message LiveKit identity does not match MLS sender', {
                        level: 'error',
                        context: {
                            participantIdentity: participant.identity,
                            senderParticipantId: mlsSenderId,
                        },
                    });
                    return;
                }

                // Envelope id is `${senderIdentity}-${timestamp}` (see useChatMessage); must match MLS sender.
                const expectedIdPrefix = `${mlsSenderId}-`;
                if (typeof decodedMessage.id !== 'string' || !decodedMessage.id.startsWith(expectedIdPrefix)) {
                    reportMeetError('Chat message id does not match MLS sender identity', {
                        level: 'error',
                        context: {
                            messageId: decodedMessage.id,
                            senderParticipantId: mlsSenderId,
                        },
                    });
                    return;
                }

                const sanitizedMessage = escape(clampChatMessageLength(decryptedMessage.message));

                const newMessage: MeetChatMessage = {
                    id: decodedMessage.id,
                    timestamp: decodedMessage.timestamp,
                    identity: mlsSenderId,
                    seen: isChatOpen,
                    message: sanitizedMessage,
                    type: 'message',
                };

                dispatch(addChatMessages([newMessage]));
            } catch (error) {
                meetingLogger.error('Error handling chat message:', error);
            }
        },
        [dispatch, isChatOpen, meetCoreClient, reportMeetError]
    );

    const handleDataReceive = useCallback(
        async (payload: Uint8Array<ArrayBuffer>, participant?: RemoteParticipant, _kind?: unknown, topic?: string) => {
            if (!participant || !payload || topic === PublishableDataTypes.Whiteboard) {
                return;
            }

            const handler = isNewChatHandling ? handleDataReceiveNew : handleDataReceiveLegacy;
            await handler(payload, participant);
        },
        [isNewChatHandling, handleDataReceiveNew, handleDataReceiveLegacy]
    );

    useEffect(() => {
        if (!room) {
            return;
        }

        room.on('dataReceived', handleDataReceive);

        return () => {
            room.off('dataReceived', handleDataReceive);
        };
    }, [room, handleDataReceive]);
};
