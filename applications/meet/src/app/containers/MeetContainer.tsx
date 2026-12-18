import { Suspense, lazy, useEffect, useLayoutEffect, useMemo } from 'react';

import type { ConnectionState } from 'livekit-client';

import ErrorBoundary from '@proton/components/containers/app/ErrorBoundary';
import { useMeetDispatch, useMeetSelector } from '@proton/meet/store/hooks';
import { resetMeetingState } from '@proton/meet/store/resetMeetingState';
import {
    selectBreakoutReturnBy,
    startBreakoutCountdown,
    stopBreakoutCountdown,
} from '@proton/meet/store/slices/breakoutRoomsSlice';
import {
    selectExpirationTime,
    setCurrentMeeting,
    startMeetingDurationTimer,
    stopMeetingDurationTimer,
} from '@proton/meet/store/slices/currentMeeting';
import { selectTotalParticipantCount } from '@proton/meet/store/slices/participants/sortedParticipantsSlice';
import { clearRecording } from '@proton/meet/store/slices/recordingsSlice';
import type { PictureInPictureTrigger } from '@proton/meet/telemetry/events';
import { isSafari } from '@proton/shared/lib/helpers/browser';

import { AutoCloseMeetingModal } from '../components/AutoCloseMeetingModal/AutoCloseMeetingModal';
import { useDebugOverlay } from '../components/DebugOverlay/useDebugOverlay';
import { MeetingAnnouncer } from '../components/MeetingAnnouncer/MeetingAnnouncer';
import { MeetingBody } from '../components/MeetingBody/MeetingBody';
import { PictureInPictureWindowRoot } from '../components/PictureInPictureWindow/PictureInPictureWindowRoot';
import { ScreenShareErrorModal } from '../components/ScreenShareErrorModal/ScreenShareErrorModal';
import { DebugOverlayContext } from '../contexts/DebugOverlayContext';
import { MeetContext } from '../contexts/MeetContext';
import { useMeetingRecorderContext } from '../contexts/MeetingRecorderContext';
import { useCurrentScreenShare } from '../hooks/screenShare/useCurrentScreenShare';
import { useMeetingTelemetry } from '../hooks/telemetry/useMeetingTelemetry';
import { useConnectionStatus } from '../hooks/useConnectionStatus/useConnectionStatus';
import { useStableCallback } from '../hooks/useStableCallback';
import { clearAttachmentStore } from '../utils/chatAttachments/attachmentStore';
import { clearChatUploads } from '../utils/chatAttachments/uploadStore';

const DebugOverlay = lazy(() =>
    import(/* webpackChunkName: "DebugOverlay" */ '../components/DebugOverlay/DebugOverlay').then(
        ({ DebugOverlay }) => ({ default: DebugOverlay })
    )
);

interface MeetContainerProps {
    displayName: string;
    handleLeave: () => void;
    handleEndMeeting: () => Promise<void>;
    handleMeetingExpired: () => Promise<void>;
    handleMeetingLockToggle: () => Promise<void>;
    startPiP: (trigger?: PictureInPictureTrigger) => void;
    onScreenShareEnded: () => void;
    pipContainer: HTMLElement | null;
    pictureInPictureWarmup: () => void;
    pipCleanup: () => void;
    preparePictureInPicture: () => void;
    instantMeeting: boolean;
    assignHost: (participantUuid: string) => Promise<void>;
    getKeychainIndexInformation: () => (number | undefined)[];
    getDecryptionKey: () => CryptoKey | null;
    liveKitConnectionState: ConnectionState | null;
    onSimulateReconnection: () => void;
    websocketUrl: string | null;
}

export const MeetContainer = ({
    displayName,
    handleLeave,
    handleEndMeeting,
    handleMeetingExpired,
    handleMeetingLockToggle,
    startPiP,
    onScreenShareEnded,
    pipContainer,
    pictureInPictureWarmup,
    pipCleanup,
    preparePictureInPicture,
    instantMeeting,
    assignHost,
    getKeychainIndexInformation,
    getDecryptionKey,
    liveKitConnectionState,
    onSimulateReconnection,
    websocketUrl,
}: MeetContainerProps) => {
    const debugOverlay = useDebugOverlay();
    const dispatch = useMeetDispatch();
    const connectionStatus = useConnectionStatus(liveKitConnectionState);
    const isConnectionLost = connectionStatus.phase === 'reconnecting' || connectionStatus.phase === 'disconnected';

    const { startScreenShare, stopScreenShare, screenShareError, dismissScreenShareError } = useCurrentScreenShare({
        onScreenShareEnded,
        startPiP,
        preparePictureInPicture,
    });

    useLayoutEffect(() => {
        dispatch(
            setCurrentMeeting({
                instantMeeting,
                displayName,
            })
        );
    }, [dispatch, instantMeeting, displayName]);

    const expirationTime = useMeetSelector(selectExpirationTime);

    useEffect(() => {
        if (!expirationTime) {
            return;
        }
        dispatch(startMeetingDurationTimer());
        return () => {
            dispatch(stopMeetingDurationTimer());
        };
    }, [dispatch, expirationTime]);

    const breakoutReturnBy = useMeetSelector(selectBreakoutReturnBy);

    useEffect(() => {
        if (breakoutReturnBy === null) {
            return;
        }
        dispatch(startBreakoutCountdown());
        return () => {
            dispatch(stopBreakoutCountdown());
        };
    }, [dispatch, breakoutReturnBy]);

    useEffect(() => {
        // Not part of `resetMeetingState`: the post-meeting screen reads this slice after
        // this container unmounts, so a leftover recording is dropped on the way in instead.
        dispatch(clearRecording());

        return () => {
            dispatch(resetMeetingState());
            clearAttachmentStore();
            clearChatUploads();
        };
    }, [dispatch]);

    const totalParticipantCount = useMeetSelector(selectTotalParticipantCount);

    const { finishRecording } = useMeetingRecorderContext();

    const leaveWithStopRecording = useStableCallback(async () => {
        try {
            await finishRecording({ stopReason: 'leave' });
        } finally {
            await handleLeave();
        }
    });

    const endMeetingWithStopRecording = useStableCallback(async () => {
        try {
            await finishRecording({ stopReason: 'end_meeting' });
        } finally {
            await handleEndMeeting();
        }
    });

    const meetingExpiredWithStopRecording = useStableCallback(async () => {
        try {
            await finishRecording({ stopReason: 'meeting_expired' });
        } finally {
            await handleMeetingExpired();
        }
    });

    useMeetingTelemetry(websocketUrl ?? undefined);

    // Safari needs a warmup so we can pass strict Safari PiP requirements
    // Running after joining the meeting
    useEffect(() => {
        if (isSafari()) {
            void pictureInPictureWarmup();

            return () => {
                void pipCleanup();
            };
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const openPictureInPicture = useStableCallback(() => startPiP('more_menu'));

    const meetContextValue = useMemo(
        () => ({
            handleLeave: leaveWithStopRecording,
            handleEndMeeting: endMeetingWithStopRecording,
            handleMeetingExpired: meetingExpiredWithStopRecording,
            startScreenShare,
            stopScreenShare,
            handleMeetingLockToggle,
            assignHost,
            getKeychainIndexInformation,
            getDecryptionKey,
            isConnectionLost,
            openPictureInPicture,
        }),
        [
            leaveWithStopRecording,
            endMeetingWithStopRecording,
            meetingExpiredWithStopRecording,
            startScreenShare,
            stopScreenShare,
            handleMeetingLockToggle,
            assignHost,
            getKeychainIndexInformation,
            getDecryptionKey,
            isConnectionLost,
            openPictureInPicture,
        ]
    );

    const debugOverlayValue = useMemo(
        () => ({ isEnabled: debugOverlay.isEnabled, open: debugOverlay.open }),
        [debugOverlay.isEnabled, debugOverlay.open]
    );

    return (
        <DebugOverlayContext.Provider value={debugOverlayValue}>
            <div className="w-full h-full flex flex-col flex-nowrap items-center justify-center">
                <MeetingAnnouncer connectionStatus={connectionStatus}>
                    <MeetContext.Provider value={meetContextValue}>
                        {debugOverlay.isOpen && (
                            <ErrorBoundary component={null}>
                                <Suspense fallback={null}>
                                    <DebugOverlay
                                        isOpen={debugOverlay.isOpen}
                                        onClose={debugOverlay.close}
                                        onSimulateReconnection={onSimulateReconnection}
                                    />
                                </Suspense>
                            </ErrorBoundary>
                        )}
                        <MeetingBody connectionStatus={connectionStatus} />
                        {pipContainer && <PictureInPictureWindowRoot container={pipContainer} />}
                    </MeetContext.Provider>
                    <AutoCloseMeetingModal participantCount={totalParticipantCount} onLeave={leaveWithStopRecording} />
                    {screenShareError && (
                        <ScreenShareErrorModal
                            error={screenShareError}
                            onRetry={() => {
                                void startScreenShare();
                            }}
                            onClose={dismissScreenShareError}
                        />
                    )}
                </MeetingAnnouncer>
            </div>
        </DebugOverlayContext.Provider>
    );
};
