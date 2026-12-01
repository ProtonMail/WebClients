import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CLOCK_SAMPLE_MS, watchAudioContextClock } from './audioContextClock';

const createAudioContext = (): { state: AudioContextState; currentTime: number } => ({
    state: 'running',
    currentTime: 0,
});

describe('watchAudioContextClock', () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('reports a clock that stays still for 10 s, once', () => {
        const audioContext = createAudioContext();
        const onTransition = vi.fn();
        watchAudioContextClock(audioContext, onTransition);

        vi.advanceTimersByTime(CLOCK_SAMPLE_MS * 15);

        expect(onTransition.mock.calls).toEqual([[{ type: 'froze' }]]);
    });

    it('reports when a frozen clock moves again, with how long it was frozen', () => {
        const audioContext = createAudioContext();
        const onTransition = vi.fn();
        watchAudioContextClock(audioContext, onTransition);

        vi.advanceTimersByTime(CLOCK_SAMPLE_MS * 12);
        audioContext.currentTime = 1;
        vi.advanceTimersByTime(CLOCK_SAMPLE_MS);

        expect(onTransition.mock.calls).toEqual([[{ type: 'froze' }], [{ type: 'unfroze', frozenForMs: 12_000 }]]);
    });

    it('reports nothing for a clock that keeps moving', () => {
        const audioContext = createAudioContext();
        const onTransition = vi.fn();
        watchAudioContextClock(audioContext, onTransition);

        for (let second = 1; second <= 15; second++) {
            audioContext.currentTime = second;
            vi.advanceTimersByTime(CLOCK_SAMPLE_MS);
        }

        expect(onTransition).not.toHaveBeenCalled();
    });

    it('stops sampling once stopped', () => {
        const audioContext = createAudioContext();
        const onTransition = vi.fn();
        const stop = watchAudioContextClock(audioContext, onTransition);

        stop();
        vi.advanceTimersByTime(CLOCK_SAMPLE_MS * 15);

        expect(onTransition).not.toHaveBeenCalled();
    });
});
