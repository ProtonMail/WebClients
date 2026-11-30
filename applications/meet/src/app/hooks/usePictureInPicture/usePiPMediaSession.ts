import { useEffect } from 'react';

import { useMeetDispatch } from '@proton/meet/store/hooks';
import { setUserMicrophoneIntent } from '@proton/meet/store/slices/deviceManagementSlice';
import { meetingLogger } from '@proton/meet/utils/meetingLogger';
import { isFirefox, isSafari } from '@proton/shared/lib/helpers/browser';

import type { ToggleAudioType, ToggleVideoType } from '../../types';
import { useLatest } from '../useLatest';

interface UsePiPMediaSessionProps {
    isVideoEnabled: boolean;
    isAudioEnabled: boolean;
    toggleVideo: ToggleVideoType;
    toggleAudio: ToggleAudioType;
    videoDeviceId?: string;
    audioDeviceId?: string;
}

export function usePiPMediaSession({
    isVideoEnabled,
    isAudioEnabled,
    toggleVideo,
    toggleAudio,
    videoDeviceId,
    audioDeviceId,
}: UsePiPMediaSessionProps) {
    const dispatch = useMeetDispatch();
    const isVideoEnabledRef = useLatest(isVideoEnabled);
    const isAudioEnabledRef = useLatest(isAudioEnabled);

    // Setup MediaSession metadata and action handlers
    const setupMediaSession = () => {
        try {
            if ('mediaSession' in navigator && !isSafari() && !isFirefox()) {
                navigator.mediaSession.metadata = new MediaMetadata({
                    title: 'Proton Meet',
                });

                navigator.mediaSession.setActionHandler('togglecamera' as MediaSessionAction, () => {
                    if (videoDeviceId) {
                        void toggleVideo({
                            isEnabled: !isVideoEnabledRef.current,
                            videoDeviceId: videoDeviceId,
                        });
                    }
                });

                navigator.mediaSession.setActionHandler('togglemicrophone' as MediaSessionAction, () => {
                    if (audioDeviceId) {
                        dispatch(setUserMicrophoneIntent(!isAudioEnabledRef.current));
                        void toggleAudio({
                            isEnabled: !isAudioEnabledRef.current,
                            audioDeviceId: audioDeviceId,
                        });
                    }
                });
            }
        } catch (error) {
            meetingLogger.error('Failed to set up the PiP media session', error);
        }
    };

    const updateMediaSession = async () => {
        if (!('mediaSession' in navigator) || isSafari() || isFirefox()) {
            return;
        }
        const ms: MediaSession = navigator.mediaSession;

        await Promise.all([
            ms.setMicrophoneActive?.(!!isAudioEnabledRef.current),
            ms.setCameraActive?.(!!isVideoEnabledRef.current),
        ]);
    };

    useEffect(() => {
        if (!('mediaSession' in navigator) || isSafari() || isFirefox()) {
            return;
        }
        void updateMediaSession();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isAudioEnabled, isVideoEnabled]);

    return {
        setupMediaSession,
    };
}
