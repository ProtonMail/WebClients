import { useEffect } from 'react';

import { useLocalParticipant } from '@livekit/components-react';
import { LocalAudioTrack } from 'livekit-client';

import { useMeetErrorReporting } from '@proton/meet/hooks/useMeetErrorReporting';
import { meetingLogger } from '@proton/meet/utils/meetingLogger';

import { useStableCallback } from '../../../hooks/useStableCallback';
import {
    type MicrophoneSendState,
    SILENT_MICROPHONE_SAMPLE_MS,
    type SilentMicrophoneWatch,
    sampleSilentMicrophone,
} from './silentMicrophone';

const readMicrophoneSendState = async (microphone: LocalAudioTrack): Promise<MicrophoneSendState> => {
    if (microphone.isUpstreamPaused) {
        return 'paused';
    }

    const stats = await microphone.getRTCStatsReport().catch(() => undefined);
    let audioLevel: number | undefined;
    stats?.forEach((report) => {
        if (report.type === 'media-source' && report.kind === 'audio') {
            audioLevel = report.audioLevel;
        }
    });

    return audioLevel === 0 ? 'silent' : 'sending';
};

export const useSilentMicrophoneReport = () => {
    const { microphoneTrack } = useLocalParticipant();
    const reportMeetError = useStableCallback(useMeetErrorReporting().reportMeetError);

    const microphone = microphoneTrack?.track instanceof LocalAudioTrack ? microphoneTrack.track : undefined;

    useEffect(() => {
        if (!microphone) {
            return;
        }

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

        const sample = async () => {
            if (microphone.isMuted) {
                endWatch('muted');
                return;
            }

            const state = await readMicrophoneSendState(microphone);
            const result = sampleSilentMicrophone(watch, { state, atMs: Date.now() });
            watch = result.watch;
            const { transition } = result;

            if (transition.type === 'started') {
                const captureTrack = microphone.mediaStream?.getAudioTracks()[0];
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

        const interval = setInterval(() => {
            void sample();
        }, SILENT_MICROPHONE_SAMPLE_MS);

        return () => {
            clearInterval(interval);
            endWatch('unpublished');
        };
    }, [microphone, reportMeetError]);
};
