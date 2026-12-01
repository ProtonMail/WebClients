import { SECOND } from '@proton/shared/lib/constants';

export const SILENT_MICROPHONE_SAMPLE_MS = SECOND;

const SILENT_MICROPHONE_REPORT_MS = 5 * SECOND;

const MAX_SAMPLE_GAP_MS = 2 * SILENT_MICROPHONE_SAMPLE_MS;

export type MicrophoneSendState = 'sending' | 'silent' | 'paused';

export interface SilentMicrophoneWatch {
    silentSinceMs: number;
    sampledAtMs: number;
    isReported: boolean;
}

type SilentMicrophoneTransition =
    | { type: 'started'; state: Exclude<MicrophoneSendState, 'sending'> }
    | { type: 'ended'; silentForMs: number }
    | { type: 'none' };

export const sampleSilentMicrophone = (
    watch: SilentMicrophoneWatch | undefined,
    sample: { state: MicrophoneSendState; atMs: number }
): { watch: SilentMicrophoneWatch | undefined; transition: SilentMicrophoneTransition } => {
    if (sample.state === 'sending') {
        return {
            watch: undefined,
            transition: watch?.isReported
                ? { type: 'ended', silentForMs: sample.atMs - watch.silentSinceMs }
                : { type: 'none' },
        };
    }

    const continuesWatch =
        watch !== undefined && (watch.isReported || sample.atMs - watch.sampledAtMs <= MAX_SAMPLE_GAP_MS);
    const currentWatch = continuesWatch
        ? { ...watch, sampledAtMs: sample.atMs }
        : { silentSinceMs: sample.atMs, sampledAtMs: sample.atMs, isReported: false };

    if (!currentWatch.isReported && sample.atMs - currentWatch.silentSinceMs >= SILENT_MICROPHONE_REPORT_MS) {
        return {
            watch: { ...currentWatch, isReported: true },
            transition: { type: 'started', state: sample.state },
        };
    }

    return { watch: currentWatch, transition: { type: 'none' } };
};
