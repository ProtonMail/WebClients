import { useCallback, useEffect, useRef } from 'react';

import { useRoomContext } from '@livekit/components-react';
import { RoomEvent } from 'livekit-client';
import type { Participant, RemoteParticipant } from 'livekit-client';

import { useMeetErrorReporting } from '@proton/meet/hooks/useMeetErrorReporting';
import { useMeetDispatch, useMeetSelector, useMeetStore } from '@proton/meet/store/hooks';
import { selectParticipantsMap } from '@proton/meet/store/slices/participants/participantsSlice';
import { addParticipantRecording, removeParticipantRecording } from '@proton/meet/store/slices/recordingStatusSlice';
import { meetingLogger } from '@proton/meet/utils/meetingLogger';
import { binaryStringToUint8Array } from '@proton/shared/lib/helpers/encoding';

import { useMeetCoreClient } from '../../contexts/MeetCoreClientContext';
import { PublishableDataTypes, RecordingStatus } from '../../types';
import { isValidMessageString } from '../../utils/isValidMessageString';
import { waitForParticipant } from '../../utils/waitForParticipant';

export const useIsRecordingInProgressReceiver = () => {
    const { reportMeetError } = useMeetErrorReporting();
    const meetCoreClient = useMeetCoreClient();

    const store = useMeetStore();
    const dispatch = useMeetDispatch();
    const room = useRoomContext();

    const participantsMap = useMeetSelector(selectParticipantsMap);
    const participantsMapRef = useRef(participantsMap);
    participantsMapRef.current = participantsMap;

    const handleDataReceive = useCallback(
        async (payload: Uint8Array<ArrayBuffer>, participant?: RemoteParticipant, _kind?: unknown, topic?: string) => {
            if (!participant || !payload || topic === PublishableDataTypes.Whiteboard) {
                return;
            }

            // Wait for the participant to be fetched
            const senderParticipant = await waitForParticipant(store, participant.identity);

            // Only allow messages sent by admins or hosts
            if (!senderParticipant?.IsAdmin && !senderParticipant?.IsHost) {
                return;
            }

            let decoded;

            try {
                decoded = JSON.parse(new TextDecoder().decode(payload));
            } catch (error) {
                meetingLogger.error('Error decoding payload', error);
                return;
            }

            if (decoded.type !== PublishableDataTypes.RecordingStatus) {
                return;
            }

            try {
                const decrypted = await meetCoreClient.decryptMessage(binaryStringToUint8Array(decoded.message));
                if (!decrypted) {
                    return;
                }

                const mlsSenderId = decrypted.sender_participant_id;

                if (participant.identity !== mlsSenderId) {
                    reportMeetError('Recording status LiveKit identity does not match MLS sender', {
                        level: 'error',
                        context: {
                            participantIdentity: participant.identity,
                            senderParticipantId: mlsSenderId,
                        },
                    });
                    return;
                }

                // Envelope id is `${senderIdentity}-${timestamp}` (see useRecordingStatusPublish); must match MLS sender.
                const expectedIdPrefix = `${mlsSenderId}-`;
                if (typeof decoded.id !== 'string' || !decoded.id.startsWith(expectedIdPrefix)) {
                    reportMeetError('Recording status envelope id does not match MLS sender identity', {
                        level: 'error',
                        context: {
                            envelopeId: decoded.id,
                            senderParticipantId: mlsSenderId,
                        },
                    });
                    return;
                }

                const decryptedMessage = decrypted.message ?? '';

                if (
                    !isValidMessageString(decryptedMessage) ||
                    decryptedMessage.length === 0 ||
                    decryptedMessage.length > 50000
                ) {
                    return;
                }

                const parsed = JSON.parse(decryptedMessage);

                if (parsed.status === RecordingStatus.Started) {
                    dispatch(addParticipantRecording(mlsSenderId));
                }

                if (parsed.status === RecordingStatus.Stopped) {
                    dispatch(removeParticipantRecording(mlsSenderId));
                }
            } catch (error) {
                meetingLogger.error('Error handling recording status message', error);
            }
        },
        [dispatch, meetCoreClient, reportMeetError, store]
    );

    const handleParticipantDisconnected = useCallback(
        (participant: Participant) => {
            dispatch(removeParticipantRecording(participant.identity));
        },
        [dispatch]
    );

    useEffect(() => {
        if (!room) {
            return;
        }

        room.on(RoomEvent.DataReceived, handleDataReceive);
        room.on(RoomEvent.ParticipantDisconnected, handleParticipantDisconnected);

        return () => {
            room.off(RoomEvent.DataReceived, handleDataReceive);
            room.off(RoomEvent.ParticipantDisconnected, handleParticipantDisconnected);
        };
    }, [room, handleDataReceive, handleParticipantDisconnected]);
};
