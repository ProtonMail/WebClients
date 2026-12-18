import { useEffect, useRef, useState } from 'react';

import { useRoomContext } from '@livekit/components-react';
import type { LocalParticipant, Room } from 'livekit-client';
import { ConnectionState, Track } from 'livekit-client';
import { c } from 'ttag';

import { useNotifications } from '@proton/app-context/useNotifications';
import { type ReportMeetError, useMeetErrorReporting } from '@proton/meet/hooks/useMeetErrorReporting';
import { useMeetSelector } from '@proton/meet/store/hooks';
import { selectChatMessages } from '@proton/meet/store/slices/chatAndReactionsSlice';
import {
    selectMicrophonePermission,
    selectSelectedCameraId,
    selectSelectedMicrophoneId,
} from '@proton/meet/store/slices/deviceManagementSlice/selectors';
import { selectParticipantDecryptedNameMap } from '@proton/meet/store/slices/participants/participantsSlice';
import { selectMeetSettings } from '@proton/meet/store/slices/settings';
import type { PictureInPictureTrigger } from '@proton/meet/telemetry/events';
import { TelemetryMeetActionsEvents, sendMeetActionsEvent } from '@proton/meet/telemetry/meetTelemetry';
import { MEET_APP_NAME } from '@proton/shared/lib/constants';
import { isChromiumBased, isFirefox, isMobile, isSafari } from '@proton/shared/lib/helpers/browser';

import { useCameraTrackSubscriptionManager } from '../../contexts/CameraTrackSubscriptionCacheProvider/CameraTrackSubscriptionManagerProvider';
import { useMediaManagementContext } from '../../contexts/MediaManagementProvider/MediaManagementContext';
import { useSortedParticipants } from '../../contexts/ParticipantsProvider/SortedParticipantsProvider';
import { addSpecialCharactersForMessageDisplay } from '../../utils/addSpecialCharactersForMessageDisplay';
import { mirrorDocumentStyles } from '../../utils/mirrorDocumentStyles';
import { useDocumentPictureInPicture } from '../useDocumentPictureInPicture';
import { useLatest } from '../useLatest';
import { useMessagePlainText } from '../useMessagePlainText';
import { useStableCallback } from '../useStableCallback';
import { PiPSessionManager } from './PiPSessionManager';
import { AUTOMATIC_PICTURE_IN_PICTURE_TRIGGERS } from './automaticPictureInPictureTriggers';
import {
    type AutomaticPictureInPictureTrigger,
    type ScreenShareSurface,
    opensPictureInPictureAutomatically,
} from './opensPictureInPictureAutomatically';
import { isDrawablePiPTile } from './types';
import { usePiPMediaSession } from './usePiPMediaSession';
import { usePiPMessages } from './usePiPMessages';
import { usePiPRenderer } from './usePiPRenderer';
import { usePiPTracks } from './usePiPTracks';

const PICTURE_IN_PICTURE_WINDOW_SIZE = { width: 306, height: 571 };

const getLocalScreenShareSurface = (localParticipant: LocalParticipant): ScreenShareSurface | undefined => {
    const screenShareTrack = localParticipant.getTrackPublication(Track.Source.ScreenShare)?.track;

    if (!screenShareTrack) {
        return undefined;
    }

    return screenShareTrack.mediaStreamTrack.getSettings().displaySurface === 'browser' ? 'tab' : 'windowOrScreen';
};

const isAnyoneSharingScreen = (room: Room) =>
    [room.localParticipant, ...room.remoteParticipants.values()].some(
        (participant) => participant.isScreenShareEnabled
    );

const enableMediaSessionControls = async (reportMeetError: ReportMeetError) => {
    try {
        const silentStream = await navigator.mediaDevices.getUserMedia({
            audio: {
                echoCancellation: true,
                noiseSuppression: true,
                autoGainControl: true,
            },
        });

        silentStream.getAudioTracks().forEach((track) => {
            track.enabled = false;
        });

        return silentStream;
    } catch (error: any) {
        reportMeetError(`enableMediaSessionControls: ${error.message}`, error);

        return null;
    }
};

export function usePictureInPicture({ isDisconnected }: { isDisconnected: boolean }) {
    const { reportMeetError } = useMeetErrorReporting();
    const room = useRoomContext();

    const chatMessages = useMeetSelector(selectChatMessages);

    const sortedParticipants = useSortedParticipants();

    const selectedMicrophoneId = useMeetSelector(selectSelectedMicrophoneId);
    const selectedCameraId = useMeetSelector(selectSelectedCameraId);
    const hasMicrophonePermission = useMeetSelector(selectMicrophonePermission) === 'granted';

    const { toggleVideo, toggleAudio, isVideoEnabled, isAudioEnabled } = useMediaManagementContext();

    const { automaticPictureInPicture } = useMeetSelector(selectMeetSettings);
    const { onScreenShare, onTabSwitch } = AUTOMATIC_PICTURE_IN_PICTURE_TRIGGERS[automaticPictureInPicture];

    const [isPipActive, setIsPipActive] = useState(false);

    const documentPictureInPicture = useDocumentPictureInPicture();
    // The window's body rather than the window: React's dev render logging walks props, and from a window it reaches
    // the opener's cross-origin frames and throws.
    const [pipContainer, setPipContainer] = useState<HTMLElement | null>(null);
    const pictureInPictureWindowRef = useRef<Window | null>(null);

    const opensAutomatically = useStableCallback(
        (trigger: AutomaticPictureInPictureTrigger, isAnyoneSharing: boolean) =>
            opensPictureInPictureAutomatically({
                setting: automaticPictureInPicture,
                trigger,
                isDocumentPictureInPicture: !!documentPictureInPicture,
                isAnyoneSharing,
                localScreenShareSurface: getLocalScreenShareSurface(room.localParticipant),
            })
    );

    // Use useLatest to avoid stale closures
    const participantDecryptedNameMap = useMeetSelector(selectParticipantDecryptedNameMap);
    const participantDecryptedNameMapRef = useLatest(participantDecryptedNameMap);

    const toMessagePlainTextRef = useLatest(useMessagePlainText());

    const notifications = useNotifications();

    // Use the smaller hooks
    const { messages, addSystemMessage, addChatMessage } = usePiPMessages();
    const { tilesForDisplay, tracksKey } = usePiPTracks(sortedParticipants);
    const { startRendering, stopRendering } = usePiPRenderer();

    const drawableTiles = tilesForDisplay.filter(isDrawablePiPTile);
    const trackTilesForDisplay = tilesForDisplay.filter((tile) => tile.kind === 'track');

    const { register, removeForcePin } = useCameraTrackSubscriptionManager();

    // PiP session manager for resource management
    const [sessionManager] = useState(() => new PiPSessionManager(reportMeetError));

    const preventBlur = useRef(false);
    const isPipStartingRef = useRef(false);

    const isPipActiveRef = useRef(isPipActive);

    isPipActiveRef.current = isPipActive;

    const prevTrackTilesForDisplayRef = useRef(trackTilesForDisplay);

    // Use specialized hooks
    const { setupMediaSession } = usePiPMediaSession({
        isVideoEnabled,
        isAudioEnabled,
        toggleVideo,
        toggleAudio,
        videoDeviceId: selectedCameraId || undefined,
        audioDeviceId: selectedMicrophoneId || undefined,
    });

    const pipCleanup = async () => {
        stopRendering();
        await sessionManager.destroy();
    };

    const pictureInPictureWarmup = async () => {
        if (isMobile()) {
            return;
        }
        await sessionManager.pictureInPictureWarmup();
    };

    // Stop PiP - properly async and awaits cleanup
    const stopPiPWithTrigger = async (trigger: PictureInPictureTrigger) => {
        if (isPipActiveRef.current) {
            isPipActiveRef.current = false;
            sendMeetActionsEvent(TelemetryMeetActionsEvents.picture_in_picture_toggled, { state: 'off', trigger });
        }

        pictureInPictureWindowRef.current?.close();
        pictureInPictureWindowRef.current = null;
        setPipContainer(null);

        await pipCleanup();

        // Safari needs a warmup so we can pass strict Safari PiP requirements
        if (isSafari()) {
            void pictureInPictureWarmup();
        }

        setIsPipActive(false);
    };

    const stopPiP = () => stopPiPWithTrigger('screen_share_end');

    // Stable, so the share track's `ended` listener sees a window opened after the share started.
    const onScreenShareEnded = useStableCallback(() => {
        if (!pictureInPictureWindowRef.current) {
            void stopPiP();
        }
    });

    const pipSetup = async () => {
        if (isMobile()) {
            return;
        }

        // Initialize session with canvas and video elements
        const { canvas } = sessionManager.init(drawableTiles) || {};

        startRendering(canvas, drawableTiles, messages, participantDecryptedNameMapRef.current);
        await sessionManager.setupVideoStream();
    };

    // Start PiP
    const startPiP = useStableCallback(async (trigger: PictureInPictureTrigger = 'screen_share_start') => {
        if (trigger === 'screen_share_start' && !opensAutomatically(trigger, isAnyoneSharingScreen(room))) {
            preventBlur.current = false;
            return;
        }

        if (isPipStartingRef.current) {
            return;
        }

        isPipStartingRef.current = true;

        try {
            if (documentPictureInPicture) {
                if (documentPictureInPicture.window) {
                    documentPictureInPicture.window.focus();
                    return;
                }

                const pictureInPictureWindow =
                    await documentPictureInPicture.requestWindow(PICTURE_IN_PICTURE_WINDOW_SIZE);
                pictureInPictureWindow.document.title = MEET_APP_NAME;
                mirrorDocumentStyles(pictureInPictureWindow);
                pictureInPictureWindowRef.current = pictureInPictureWindow;

                const closeWithOpener = () => pictureInPictureWindow.close();
                window.addEventListener('pagehide', closeWithOpener);
                pictureInPictureWindow.addEventListener(
                    'pagehide',
                    () => {
                        window.removeEventListener('pagehide', closeWithOpener);
                        void stopPiPWithTrigger('user_closed');
                    },
                    { once: true }
                );

                setPipContainer(pictureInPictureWindow.document.body);
                setIsPipActive(true);
                sendMeetActionsEvent(TelemetryMeetActionsEvents.picture_in_picture_toggled, { state: 'on', trigger });
                return;
            }

            if (isMobile() || isPipActive) {
                return;
            }

            if (isSafari()) {
                const video = sessionManager.getVideo();
                if (video?.paused) {
                    video.play().catch(() => {});
                }

                await sessionManager.requestPictureInPicture();
                await pipSetup();
            } else {
                await pipSetup();

                if (!isFirefox()) {
                    await sessionManager.requestPictureInPicture();
                }
            }

            setIsPipActive(true);
            sendMeetActionsEvent(TelemetryMeetActionsEvents.picture_in_picture_toggled, { state: 'on', trigger });

            // Setup MediaSession
            setupMediaSession();

            // Listen for PiP end - properly await the async stopPiP
            sessionManager.addPiPEndListener(() => {
                void stopPiPWithTrigger('user_closed');
            });

            return;
        } catch (error: any) {
            const isRefusedWithoutUserActivation = documentPictureInPicture
                ? error.name === 'NotAllowedError'
                : error.message.includes('user gesture');

            if (!isRefusedWithoutUserActivation) {
                reportMeetError(`usePictureInPicture.startPiP: ${error.message}`, error);

                notifications.createNotification({
                    type: 'error',
                    text: c('Error').t`Picture-in-picture failed. Try again.`,
                });
            }

            await stopPiP();
        } finally {
            isPipStartingRef.current = false;
            preventBlur.current = false;
        }
    });

    const preparePictureInPicture = () => {
        preventBlur.current = true;
    };

    // Effect to handle disconnection
    useEffect(() => {
        if (isDisconnected) {
            addSystemMessage('Disconnected, please reconnect.', 'error');
        }
    }, [isDisconnected, addSystemMessage]);

    // Effect to handle chat messages
    useEffect(() => {
        if (chatMessages.length > 0) {
            const lastMessage = chatMessages[chatMessages.length - 1];
            if (!lastMessage.isMissingRoot) {
                addChatMessage(
                    participantDecryptedNameMapRef.current[lastMessage.identity],
                    toMessagePlainTextRef.current(
                        addSpecialCharactersForMessageDisplay(lastMessage.message),
                        lastMessage.attachment
                    )
                );
            }
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [chatMessages, addChatMessage]);

    // Unified effect to handle rendering when PiP is active
    useEffect(() => {
        if (!isPipActive || !sessionManager.isInitialized()) {
            return;
        }
        const canvas = sessionManager.getCanvas();
        if (canvas) {
            const tracksToUnregister = prevTrackTilesForDisplayRef.current.filter(
                (track) =>
                    !trackTilesForDisplay.find((t) => t.publication.trackSid === track.publication.trackSid) &&
                    !track.isScreenShare
            );

            tracksToUnregister.forEach((track) => {
                removeForcePin(track.publication);
            });

            trackTilesForDisplay.forEach((track) => {
                if (!track.isScreenShare) {
                    register(track.publication, track.participant.identity, true);
                }
            });

            prevTrackTilesForDisplayRef.current = trackTilesForDisplay;

            // Restart rendering loop with the latest tracks to avoid stale closures
            stopRendering();
            startRendering(canvas, drawableTiles, messages, participantDecryptedNameMapRef.current);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [sessionManager, isPipActive, tracksKey, messages, startRendering, stopRendering]);

    useEffect(() => {
        if (!isChromiumBased() || isMobile() || !onScreenShare) {
            return;
        }

        const isAnyoneSharing = isAnyoneSharingScreen(room);

        const handleWindowBlur = () => {
            if (preventBlur.current) {
                return;
            }

            setTimeout(async () => {
                const isTabSwitch = document.hidden;
                const leftBrowser = !document.hasFocus() && !isTabSwitch;

                if (leftBrowser && !isPipActiveRef.current && opensAutomatically('window_blur', isAnyoneSharing)) {
                    await startPiP('window_blur');
                }
            }, 200);
        };

        window.addEventListener('blur', handleWindowBlur);
        return () => {
            window.removeEventListener('blur', handleWindowBlur);
        };
    }, [startPiP, opensAutomatically, isPipActive, room, onScreenShare]);

    useEffect(() => {
        try {
            if ('mediaSession' in navigator && isChromiumBased() && !isMobile() && onTabSwitch !== 'never') {
                // @ts-ignore - Only available in Chrome
                navigator.mediaSession.setActionHandler('enterpictureinpicture', async () => {
                    if (
                        !preventBlur.current &&
                        opensAutomatically('browser_media_control', isAnyoneSharingScreen(room))
                    ) {
                        await startPiP('browser_media_control');
                    }
                });

                return () => {
                    // @ts-ignore - Only available in Chrome
                    navigator.mediaSession.setActionHandler('enterpictureinpicture', null);
                };
            }
        } catch (error: any) {
            reportMeetError(`usePictureInPicture.setActionHandler: ${error.message}`, error);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [startPiP, onTabSwitch]);

    const prevMediaStatus = useRef(isVideoEnabled || isAudioEnabled);
    // Setting up a silent audio stream to be able to use enterpictureinpicture in Chromium based browsers
    useEffect(() => {
        const currentMediaStatus = isVideoEnabled || isAudioEnabled;

        if (
            !isChromiumBased() ||
            isMobile() ||
            currentMediaStatus ||
            onTabSwitch === 'never' ||
            !hasMicrophonePermission
        ) {
            return;
        }

        let silentStream: MediaStream | null = null;
        let isActive = true;

        const handleCreateSilentStream = async () => {
            const stream = await enableMediaSessionControls(reportMeetError);
            if (!isActive || room.state === ConnectionState.Disconnected) {
                stream?.getTracks().forEach((track) => track.stop());
                return;
            }
            silentStream = stream;
        };

        const handleDestroySilentStream = () => {
            if (silentStream) {
                silentStream.getTracks().forEach((track) => track.stop());
                silentStream = null;
            }
        };

        if (prevMediaStatus.current && !currentMediaStatus) {
            handleDestroySilentStream();
        }

        if (!prevMediaStatus.current && currentMediaStatus) {
            void handleCreateSilentStream();
        }

        room.on('connected', handleCreateSilentStream);
        room.on('disconnected', handleDestroySilentStream);

        prevMediaStatus.current = currentMediaStatus;

        return () => {
            isActive = false;
            room.off('connected', handleCreateSilentStream);
            room.off('disconnected', handleDestroySilentStream);

            if (silentStream) {
                silentStream.getTracks().forEach((track) => track.stop());
            }
        };
    }, [room, isVideoEnabled, isAudioEnabled, onTabSwitch, reportMeetError, hasMicrophonePermission]);

    return {
        startPiP,
        stopPiP,
        onScreenShareEnded,
        isPipActive,
        pipContainer,
        canvas: sessionManager.getCanvas(),
        tracksLength: drawableTiles.length,
        pictureInPictureWarmup,
        pipCleanup,
        preparePictureInPicture,
    };
}
