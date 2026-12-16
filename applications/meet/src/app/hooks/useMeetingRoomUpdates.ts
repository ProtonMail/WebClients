import { useMemo } from 'react';

import { useMeetSelector } from '@proton/meet/store/hooks';
import { selectBreakoutReceivedAnnouncements } from '@proton/meet/store/slices/breakoutRoomsSlice';
import { selectChatMessages, selectEvents } from '@proton/meet/store/slices/chatAndReactionsSlice';
import { selectParticipantDecryptedNameMap } from '@proton/meet/store/slices/participants/participantsSlice';
import type { MeetChatMessage, ParticipantEventRecord } from '@proton/meet/types/types';
import { useFlag } from '@proton/unleash/useFlag';

export interface BreakoutAnnouncementUpdate {
    type: 'announcement';
    id: string;
    message: string;
    timestamp: number;
}

export type ChatRoomUpdate = MeetChatMessage | ParticipantEventRecord | BreakoutAnnouncementUpdate;

export const useMeetingRoomUpdates = (): ChatRoomUpdate[] => {
    const participantEvents = useMeetSelector(selectEvents);
    const chatMessages = useMeetSelector(selectChatMessages);
    const breakoutAnnouncements = useMeetSelector(selectBreakoutReceivedAnnouncements);
    const participantDecryptedNameMap = useMeetSelector(selectParticipantDecryptedNameMap);
    const hideParticipantEvents = useFlag('MeetJoinLeaveSoundsNotifications');

    return useMemo(
        () =>
            [
                ...(hideParticipantEvents ? [] : participantEvents).map((event) => ({
                    ...event,
                    type: 'event' as const,
                    name: participantDecryptedNameMap?.[event.identity],
                })),
                ...chatMessages.map((message) => ({
                    ...message,
                    type: 'message' as const,
                    name: participantDecryptedNameMap?.[message.identity],
                })),
                ...breakoutAnnouncements.map(({ id, message, sentAtMs }) => ({
                    type: 'announcement' as const,
                    id,
                    message,
                    timestamp: sentAtMs,
                })),
            ].sort((a, b) => a.timestamp - b.timestamp),
        [participantEvents, chatMessages, breakoutAnnouncements, participantDecryptedNameMap, hideParticipantEvents]
    );
};
