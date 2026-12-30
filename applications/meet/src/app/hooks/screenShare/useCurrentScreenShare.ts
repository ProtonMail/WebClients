import { useEffect, useState } from 'react';

import { supportsScreenSharing } from '@livekit/components-core';
import { useRoomContext } from '@livekit/components-react';
import type { RemoteTrackPublication } from 'livekit-client';
import { RoomEvent, Track } from 'livekit-client';
import { c } from 'ttag';

import { useNotifications } from '@proton/app-context/useNotifications';
import { useMeetErrorReporting } from '@proton/meet/hooks/useMeetErrorReporting';
import { useMeetDispatch } from '@proton/meet/store/hooks';
import { showPermissionsModal } from '@proton/meet/store/slices/deviceManagementSlice';
import { PermissionsModalType } from '@proton/meet/store/slices/deviceManagementSlice/types';
import { updateParticipantScreenShare } from '@proton/meet/store/slices/screenShareStatusSlice';
import { TelemetryMeetActionsEvents, sendMeetActionsEvent } from '@proton/meet/telemetry/meetTelemetry';
import { isChrome, isFirefox, isMac, isMobile, isSafari } from '@proton/shared/lib/helpers/browser';
import { isElectronApp } from '@proton/shared/lib/helpers/desktop';
import { useFlag } from '@proton/unleash/useFlag';
import { useVariant } from '@proton/unleash/useVariant';

import { screenShareLowLayer, screenShareQuality } from '../../qualityConstants';
import { findScreenShare } from '../../utils/findScreenShare';
import { getLocalScreenShareSurface } from '../../utils/getLocalScreenShareSurface';
import { isWindows10 } from '../../utils/isWindows10';
import { supportsRestrictOwnAudio } from '../../utils/supportsRestrictOwnAudio';
import { useStableCallback } from '../useStableCallback';
import { useScreenShareDownlinkQuality } from './useScreenShareDownlinkQuality';
import { useScreenShareRoomEvents } from './useScreenShareRoomEvents';
import { useScreenShareTrack } from './useScreenShareTrack';

const useSupportsRestrictOwnAudio = () => {
    const variant = useVariant('MeetScreenShareAudioSupportedElectronVersion');

    const minimumElectronVersion = variant.name === 'version' ? variant.payload?.value?.trim() : undefined;

    return supportsRestrictOwnAudio(minimumElectronVersion);
};

export type ScreenShareError = 'screenRecordingOff' | 'nothingToShare' | 'failed';

const getScreenShareError = (error: any): ScreenShareError => {
    if (error?.name !== 'NotFoundError') {
        return 'failed';
    }
    // Firefox on macOS rejects with a NotFoundError when Screen Recording is off for Firefox in System Settings.
    return isFirefox() && isMac() ? 'screenRecordingOff' : 'nothingToShare';
};

export function useCurrentScreenShare({
    onScreenShareEnded,
    startPiP,
    preparePictureInPicture,
}: {
    onScreenShareEnded: () => void;
    startPiP: () => void;
    preparePictureInPicture: () => void;
}) {
    const isMeetEnableScreenShareAudio = useFlag('MeetEnableScreenShareAudio');
    const supportsRestrictOwnAudio = useSupportsRestrictOwnAudio();
    const shareScreenShareAudio = isMeetEnableScreenShareAudio && supportsRestrictOwnAudio;
    const isScreenShareLowLayerFlag = useFlag('MeetScreenShareLowLayer');
    const isMeetSimulcast = useFlag('MeetSimulcast');
    // MeetSimulcast stays the switch for every simulcast publish, screen share included
    const isScreenShareLowLayer = isScreenShareLowLayerFlag && isMeetSimulcast;

    const dispatch = useMeetDispatch();
    const { reportMeetError } = useMeetErrorReporting();

    const notifications = useNotifications();

    const room = useRoomContext();

    const screenShareTrack = useScreenShareTrack();

    useScreenShareDownlinkQuality();

    const [screenShareError, setScreenShareError] = useState<ScreenShareError | null>(null);

    const dismissScreenShareError = useStableCallback(() => {
        setScreenShareError(null);
    });

    const sendScreenShareToggled = (state: 'on' | 'off', outcome: 'success' | 'failed' | 'cancelled') =>
        sendMeetActionsEvent(TelemetryMeetActionsEvents.screen_share_toggled, {
            state,
            outcome,
            hasAudio: !!room.localParticipant.getTrackPublication(Track.Source.ScreenShareAudio),
        });

    const stopScreenShare = useStableCallback(() => {
        if (room.localParticipant.isScreenShareEnabled) {
            sendScreenShareToggled('off', 'success');
        }
        onScreenShareEnded();
        void room.localParticipant.setScreenShareEnabled(false);
    });

    useScreenShareRoomEvents(() => {
        const screenShare = findScreenShare(room);
        const localCapture =
            screenShare && screenShare.participantIdentity === room.localParticipant.identity
                ? {
                      trackId: screenShare.track.mediaStreamTrack.id,
                      isTab: getLocalScreenShareSurface(room.localParticipant) === 'tab',
                  }
                : undefined;
        dispatch(updateParticipantScreenShare(screenShare?.participantIdentity ?? null, localCapture));
    });

    const startScreenShare = useStableCallback(async () => {
        setScreenShareError(null);
        const start = performance.now();
        try {
            const isNotSupported = isMobile() || !supportsScreenSharing();

            if (isNotSupported) {
                notifications.createNotification({
                    type: 'info',
                    text: isMobile()
                        ? c('Error').t`Screen share is not supported on mobile browsers`
                        : c('Error').t`Screen share is not supported on your device`,
                });

                return;
            }

            preparePictureInPicture();

            // In Safari we need to start PiP before setting the screen share to not lose user gesture
            if (isSafari()) {
                startPiP();
            }

            const shareAudio = shareScreenShareAudio && !(await isWindows10());

            await room.localParticipant.setScreenShareEnabled(
                true,
                {
                    // restrictOwnAudio keeps the call's own output out of the capture, otherwise everyone
                    // hears themselves back.
                    audio: shareAudio
                        ? {
                              restrictOwnAudio: true,
                          }
                        : false,
                    systemAudio: shareAudio ? 'include' : 'exclude',
                    selfBrowserSurface: 'exclude',
                    contentHint: 'detail',
                    resolution: {
                        width: screenShareQuality.resolution.width,
                        height: screenShareQuality.resolution.height,
                        frameRate: screenShareQuality.encoding.maxFramerate,
                    },
                },
                // LiveKit still publishes a single layer from Firefox, where simulcast screen share loses frames
                isScreenShareLowLayer
                    ? {
                          simulcast: true,
                          screenShareSimulcastLayers: [screenShareLowLayer],
                          degradationPreference: 'maintain-resolution',
                      }
                    : { simulcast: false, degradationPreference: 'maintain-resolution' }
            );

            sendScreenShareToggled('on', 'success');
            sendMeetActionsEvent(TelemetryMeetActionsEvents.permission_requested, {
                permissionKind: 'screen',
                outcome: 'granted',
            });

            if (!isSafari()) {
                startPiP();
            }
        } catch (err: any) {
            const end = performance.now();
            const arePermissionsBlocked = end - start < 300;

            onScreenShareEnded();

            if (
                err.message === 'Permission denied by user' ||
                err.message ===
                    'The request is not allowed by the user agent or the platform in the current context.' ||
                err.message ===
                    'The request is not allowed by the user agent or the platform in the current context, possibly because the user denied permission.' ||
                // The desktop app declines with an AbortError when the user closes or cancels its picker.
                ((err.message === 'Could not start video source' || err.name === 'AbortError') && isElectronApp)
            ) {
                sendScreenShareToggled('on', arePermissionsBlocked ? 'failed' : 'cancelled');
                sendMeetActionsEvent(TelemetryMeetActionsEvents.permission_requested, {
                    permissionKind: 'screen',
                    outcome: arePermissionsBlocked ? 'denied' : 'dismissed',
                });
                if (arePermissionsBlocked && !isChrome() && !isElectronApp) {
                    dispatch(
                        showPermissionsModal({ modal: PermissionsModalType.PERMISSIONS_BLOCKED_SCREEN_SHARE_MODAL })
                    );
                }
                return;
            }

            setScreenShareError(getScreenShareError(err));
            sendScreenShareToggled('on', 'failed');
            reportMeetError(`useCurrentScreenShare.startScreenShare: ${err.message}`, err);
        }
    });

    useEffect(() => {
        if (!screenShareTrack) {
            return;
        }

        screenShareTrack.on('ended', onScreenShareEnded);

        return () => {
            screenShareTrack.off('ended', onScreenShareEnded);
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [screenShareTrack]);

    useEffect(() => {
        const subscribeToExistingScreenShares = () => {
            for (const participant of room.remoteParticipants.values()) {
                for (const publication of participant.trackPublications.values()) {
                    if (publication.kind === Track.Kind.Video && publication.source === Track.Source.ScreenShare) {
                        publication.setSubscribed(true);
                        publication.setEnabled(true);
                    }
                }
            }
        };

        subscribeToExistingScreenShares();

        // Subscribe to new screen shares as they're published
        const handleTrackPublished = (publication: RemoteTrackPublication) => {
            if (publication.kind === Track.Kind.Video && publication.source === Track.Source.ScreenShare) {
                publication.setSubscribed(true);
                publication.setEnabled(true);
            }
        };

        room.on('trackPublished', handleTrackPublished);
        room.on(RoomEvent.Connected, subscribeToExistingScreenShares);
        room.on(RoomEvent.Reconnected, subscribeToExistingScreenShares);

        return () => {
            room.off('trackPublished', handleTrackPublished);
            room.off(RoomEvent.Connected, subscribeToExistingScreenShares);
            room.off(RoomEvent.Reconnected, subscribeToExistingScreenShares);
        };
    }, [room]);

    return {
        stopScreenShare,
        startScreenShare,
        screenShareError,
        dismissScreenShareError,
    };
}
