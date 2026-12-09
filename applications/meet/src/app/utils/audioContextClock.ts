export const CLOCK_SAMPLE_MS = 1_000;

// Firefox can stop its audio graph for good after quick default device changes, and only a reload
// recovers it (https://bugzilla.mozilla.org/show_bug.cgi?id=1879353). Shorter freezes on a device
// change recover on their own, so only a long one counts as frozen.
const FROZEN_CLOCK_MS = 10_000;

const MAX_SAMPLE_GAP_MS = 2 * CLOCK_SAMPLE_MS;

interface ClockSample {
    state: AudioContextState;
    currentTime: number;
    atMs: number;
}

export interface ClockWatch {
    currentTime: number;
    sampledAtMs: number;
    stillSinceMs: number;
    isFrozen: boolean;
}

export type ClockTransition = { type: 'froze' } | { type: 'unfroze'; frozenForMs: number } | { type: 'none' };

const startClockWatch = ({ currentTime, atMs }: ClockSample): ClockWatch => ({
    currentTime,
    sampledAtMs: atMs,
    stillSinceMs: atMs,
    isFrozen: false,
});

export const sampleClock = (
    watch: ClockWatch | undefined,
    sample: ClockSample,
    frozenAfterMs = FROZEN_CLOCK_MS
): { watch: ClockWatch | undefined; transition: ClockTransition } => {
    if (sample.state !== 'running') {
        return { watch: undefined, transition: { type: 'none' } };
    }

    if (!watch) {
        return { watch: startClockWatch(sample), transition: { type: 'none' } };
    }

    if (sample.currentTime > watch.currentTime) {
        return {
            watch: startClockWatch(sample),
            transition: watch.isFrozen
                ? { type: 'unfroze', frozenForMs: sample.atMs - watch.stillSinceMs }
                : { type: 'none' },
        };
    }

    if (sample.atMs - watch.sampledAtMs > MAX_SAMPLE_GAP_MS && !watch.isFrozen) {
        return { watch: startClockWatch(sample), transition: { type: 'none' } };
    }

    const carriedWatch = { ...watch, currentTime: sample.currentTime, sampledAtMs: sample.atMs };

    if (!watch.isFrozen && sample.atMs - watch.stillSinceMs >= frozenAfterMs) {
        return { watch: { ...carriedWatch, isFrozen: true }, transition: { type: 'froze' } };
    }

    return { watch: carriedWatch, transition: { type: 'none' } };
};

export const watchAudioContextClock = (
    audioContext: Pick<AudioContext, 'state' | 'currentTime'>,
    onTransition: (transition: Exclude<ClockTransition, { type: 'none' }>) => void
) => {
    let watch: ClockWatch | undefined;

    const interval = setInterval(() => {
        const sample = { state: audioContext.state, currentTime: audioContext.currentTime, atMs: Date.now() };
        const result = sampleClock(watch, sample);
        watch = result.watch;

        if (result.transition.type !== 'none') {
            onTransition(result.transition);
        }
    }, CLOCK_SAMPLE_MS);

    return () => clearInterval(interval);
};
