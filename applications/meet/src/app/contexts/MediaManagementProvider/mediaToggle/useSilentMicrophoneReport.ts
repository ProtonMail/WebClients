import { useEffect } from 'react';

import { useLocalParticipant } from '@livekit/components-react';
import { LocalAudioTrack } from 'livekit-client';

import { useMeetErrorReporting } from '@proton/meet/hooks/useMeetErrorReporting';
import { meetingLogger } from '@proton/meet/utils/meetingLogger';

import { useStableCallback } from '../../../hooks/useStableCallback';
import type { MeetAudioContext } from '../../../utils/meet-audio-context';
import { type RawLevelMeter, createRawLevelMeter } from './rawLevelMeter';
import {
    type MicrophoneSendState,
    SILENT_MICROPHONE_SAMPLE_MS,
    type SilentMicrophoneWatch,
    sampleSilentMicrophone,
} from './silentMicrophone';

const readMicrophoneSendState = (
    microphone: LocalAudioTrack,
    captureTrack: MediaStreamTrack | undefined,
    rawLevelMeter: RawLevelMeter
): MicrophoneSendState | undefined => {
    if (microphone.isUpstreamPaused) {
        return 'paused';
    }

    const isSilent = captureTrack && rawLevelMeter.isSilent(captureTrack);
    if (isSilent === undefined) {
        return undefined;
    }

    return isSilent ? 'silent' : 'sending';
};

export const useSilentMicrophoneReport = (meetAudioContext: MeetAudioContext) => {
    const { microphoneTrack } = useLocalParticipant();
    const reportMeetError = useStableCallback(useMeetErrorReporting().reportMeetError);

    const microphone = microphoneTrack?.track instanceof LocalAudioTrack ? microphoneTrack.track : undefined;

    useEffect(() => {
        if (!microphone) {
            return;
        }

        const rawLevelMeter = createRawLevelMeter(meetAudioContext.audioContext);
        let watch: SilentMicrophoneWatch | undefined;

        const endWatch = (reason: 'muted' | 'unpublished') => {
            if (watch?.isReported) {
                meetingLogger.info('Microphone stopped while not sending audio', {
                    reason,
                    silentForMs: Date.now() - watch.silentSinceMs,
                });
            }
            watch = undefined;
        };

        const sample = () => {
            if (microphone.isMuted) {
                endWatch('muted');
                return;
            }

            const captureTrack = microphone.mediaStream?.getAudioTracks()[0];
            const state = readMicrophoneSendState(microphone, captureTrack, rawLevelMeter);
            if (!state) {
                return;
            }

            const result = sampleSilentMicrophone(watch, { state, atMs: Date.now() });
            watch = result.watch;
            const { transition } = result;

            if (transition.type === 'started') {
                reportMeetError('Unmuted microphone is not sending audio', {
                    level: 'warning',
                    tags: {
                        cause: transition.state,
                        captureMuted: captureTrack?.muted,
                        captureReadyState: captureTrack?.readyState,
                        noiseFilter: microphone.getProcessor()?.name ?? 'none',
                        visibility: document.visibilityState,
                    },
                });
            }

            if (transition.type === 'ended') {
                meetingLogger.info('Unmuted microphone is sending audio again', {
                    silentForMs: transition.silentForMs,
                });
            }
        };

        const interval = setInterval(sample, SILENT_MICROPHONE_SAMPLE_MS);

        return () => {
            clearInterval(interval);
            rawLevelMeter.disconnect();
            endWatch('unpublished');
        };
    }, [microphone, meetAudioContext, reportMeetError]);
};
