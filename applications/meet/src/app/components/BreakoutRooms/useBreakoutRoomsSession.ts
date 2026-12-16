import { useState } from 'react';

import { c } from 'ttag';

import useLoading from '@proton/hooks/useLoading';
import { useMeetErrorReporting } from '@proton/meet/hooks/useMeetErrorReporting';
import { useMeetDispatch, useMeetSelector } from '@proton/meet/store/hooks';
import {
    type SendBreakoutAnnouncementResult,
    breakoutRoomVisited,
    closeBreakoutSessionThunk,
    selectCurrentBreakoutRoomName,
    sendBreakoutAnnouncementThunk,
    updateBreakoutAssignmentsThunk,
} from '@proton/meet/store/slices/breakoutRoomsSlice';
import { selectMeetingLinkName } from '@proton/meet/store/slices/currentMeeting';
import { type BreakoutSession, reportBreakoutError } from '@proton/meet/utils/breakoutRooms';

import { useMeetContext } from '../../contexts/MeetContext';
import { getDefaultBreakoutRoomLabel } from './getBreakoutRoomLabel';
import { useAssignableParticipants } from './useAssignableParticipants';

type SendResult = SendBreakoutAnnouncementResult | 'failed';

const getSendErrorMessage = (result: Exclude<SendResult, 'sent'>) => {
    if (result === 'tooLong') {
        return c('Error').t`This message is too long. Shorten it and try again.`;
    }
    if (result === 'rateLimited') {
        return c('Error').t`Too many messages. Wait a moment and try again.`;
    }
    return c('Error').t`The message could not be sent. Try again.`;
};

export const useBreakoutRoomsSession = (session: BreakoutSession) => {
    const dispatch = useMeetDispatch();
    const meetingLinkName = useMeetSelector(selectMeetingLinkName);
    const currentRoomName = useMeetSelector(selectCurrentBreakoutRoomName);
    const { getDecryptionKey } = useMeetContext();
    const { reportMeetError } = useMeetErrorReporting();
    const participants = useAssignableParticipants();

    const [message, setMessage] = useState('');
    const [status, setStatus] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [isSending, withSending] = useLoading();
    const [isClosing, withClosing] = useLoading();

    const roomLabels = session.rooms.map(({ label }, index) => label || getDefaultBreakoutRoomLabel(index));
    const assignments = session.assignments ?? {};
    const getRoomIndex = (participantUuid: string) => {
        const index = session.rooms.findIndex(({ roomName }) => roomName === assignments[participantUuid]);
        return index === -1 ? null : index;
    };
    const getRoomParticipants = (roomIndex: number | null) =>
        participants.filter(({ participantUuid }) => getRoomIndex(participantUuid) === roomIndex);

    const runAction = async (action: () => Promise<void>, errorMessage: string, reportLabel: string) => {
        setError(null);
        setStatus(null);
        try {
            await action();
        } catch (error) {
            reportBreakoutError(reportMeetError, reportLabel)(error);
            setError(errorMessage);
        }
    };

    const moveParticipant = (
        participantUuid: string,
        participantName: string,
        roomIndex: number | null,
        onMoved: () => void
    ) =>
        runAction(
            async () => {
                const decryptionKey = getDecryptionKey();
                if (!decryptionKey) {
                    throw new Error('No meeting key');
                }
                const roomName = roomIndex === null ? null : session.rooms[roomIndex].roomName;
                await dispatch(
                    updateBreakoutAssignmentsThunk({
                        meetingLinkName,
                        decryptionKey,
                        reportMeetError,
                        assignments: [{ participantUuid, roomName }],
                    })
                );
                onMoved();
                const roomLabel = roomIndex === null ? c('Label').t`Main room` : roomLabels[roomIndex];
                // translator: confirmation once the host moved a participant, ${participantName} is their display name and ${roomLabel} the room's name or "Main room", e.g. "Alice moved to Design"
                setStatus(c('Info').t`${participantName} moved to ${roomLabel}`);
            },
            c('Error').t`The participant could not be moved. Try again.`,
            'Breakout participant could not be moved'
        );

    const sendMessage = async (): Promise<SendResult> => {
        const decryptionKey = getDecryptionKey();
        if (!decryptionKey) {
            return 'failed';
        }
        return dispatch(
            sendBreakoutAnnouncementThunk({
                meetingLinkName,
                decryptionKey,
                sessionRoomName: session.rooms[0].roomName,
                message: message.trim(),
            })
        );
    };

    const send = async () => {
        setError(null);
        setStatus(null);
        await withSending(async () => {
            const result = await sendMessage().catch((error: unknown): SendResult => {
                reportBreakoutError(reportMeetError, 'Breakout announcement could not be sent')(error);
                return 'failed';
            });
            if (result === 'sent') {
                setMessage('');
                setStatus(c('Info').t`Message sent to all rooms`);
            } else {
                setError(getSendErrorMessage(result));
            }
        });
    };

    const close = () =>
        withClosing(
            runAction(
                () => dispatch(closeBreakoutSessionThunk({ meetingLinkName })),
                c('Error').t`Breakout rooms could not be closed. Try again.`,
                'Breakout rooms could not be closed'
            )
        );

    const visitRoom = (roomName: string | null) => dispatch(breakoutRoomVisited(roomName));

    return {
        currentRoomName,
        roomLabels,
        getRoomParticipants,
        message,
        setMessage,
        status,
        error,
        isSending,
        isClosing,
        moveParticipant,
        send,
        close,
        visitRoom,
    };
};
