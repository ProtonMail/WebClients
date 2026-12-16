import type { MutableRefObject } from 'react';

import { useRoomContext } from '@livekit/components-react';
import { MeetCoreErrorEnum } from '@proton-meet/proton-meet-core';

import { useMeetErrorReporting } from '@proton/meet/hooks/useMeetErrorReporting';
import { useMeetDispatch } from '@proton/meet/store/hooks';
import { setJoinedRoom } from '@proton/meet/store/slices/connectionSlice';
import { resetParticipantMaps } from '@proton/meet/store/slices/participants/participantsSlice';
import noop from '@proton/utils/noop';

import { useMeetCoreClient } from '../../contexts/MeetCoreClientContext';
import type { UseMeetingConnectionResult } from '../../meetingConnection/useMeetingConnection';
import { toMeetCoreErrorEnum } from '../../wasm/meetCoreError';
import { leaveMeetingAndRestartIfBroken } from '../../wasm/meetCoreStallRecovery';
import { useStableCallback } from '../useStableCallback';

interface UseMeetingCleanupParams {
    instantMeetingRef: MutableRefObject<boolean>;
    meetingLinkNameRef: MutableRefObject<string>;
    decryptionKeyRef: MutableRefObject<CryptoKey | null>;
    disallowHealthCheck: () => void;
    cleanupMlsState: () => void;
    stopPiP: () => Promise<void>;
    cancelReconnection: () => void;
    leave: UseMeetingConnectionResult['leave'];
}

interface CleanupMeetingOptions {
    meetingEnded?: boolean;
}

export interface UseMeetingCleanupResult {
    cleanupMeeting: (options?: CleanupMeetingOptions) => void;
}

export const useMeetingCleanup = ({
    instantMeetingRef,
    meetingLinkNameRef,
    decryptionKeyRef,
    disallowHealthCheck,
    cleanupMlsState,
    stopPiP,
    cancelReconnection,
    leave,
}: UseMeetingCleanupParams): UseMeetingCleanupResult => {
    const dispatch = useMeetDispatch();
    const room = useRoomContext();
    const meetCoreClient = useMeetCoreClient();
    const { reportMeetError } = useMeetErrorReporting();

    const cleanupMeeting = useStableCallback(({ meetingEnded = false }: CleanupMeetingOptions = {}) => {
        // TODO MEET-1554: remove with the MeetConnectionOwner flag
        if (leave) {
            void leave({ reason: meetingEnded ? 'meetingEnded' : 'user' });
            void stopPiP();
            dispatch(resetParticipantMaps());
            decryptionKeyRef.current = null;
            return;
        }

        cancelReconnection();
        instantMeetingRef.current = false;
        meetingLinkNameRef.current = '';

        void room.disconnect();
        // Ending the meeting already closes meet-core's socket on the server side, so a leave would only fail.
        if (meetingEnded) {
            void meetCoreClient.restart().catch(noop);
        } else {
            void leaveMeetingAndRestartIfBroken(meetCoreClient, reportMeetError).catch((error: unknown) => {
                if (toMeetCoreErrorEnum(error) === MeetCoreErrorEnum.ParticipantNotFound) {
                    return;
                }
                reportMeetError('Failed to leave meeting', { context: { error } });
            });
        }
        void stopPiP();

        dispatch(resetParticipantMaps());
        decryptionKeyRef.current = null;
        disallowHealthCheck();
        cleanupMlsState();
        dispatch(setJoinedRoom(false));
    });

    return { cleanupMeeting };
};
