import { describe, expect, it } from 'vitest';

import { type MicrophoneSendState, type SilentMicrophoneWatch, sampleSilentMicrophone } from './silentMicrophone';

describe('sampleSilentMicrophone', () => {
    it.each<{
        name: string;
        watch: SilentMicrophoneWatch | undefined;
        sample: { state: MicrophoneSendState; atMs: number };
        expected: ReturnType<typeof sampleSilentMicrophone>;
    }>([
        {
            name: 'sending with nothing watched: nothing to report',
            watch: undefined,
            sample: { state: 'sending', atMs: 1_000 },
            expected: { watch: undefined, transition: { type: 'none' } },
        },
        {
            name: 'first silent sample: starts watching',
            watch: undefined,
            sample: { state: 'silent', atMs: 1_000 },
            expected: {
                watch: { silentSinceMs: 1_000, sampledAtMs: 1_000, isReported: false },
                transition: { type: 'none' },
            },
        },
        {
            name: 'silent for less than 5 s: keeps watching',
            watch: { silentSinceMs: 1_000, sampledAtMs: 4_999, isReported: false },
            sample: { state: 'silent', atMs: 5_999 },
            expected: {
                watch: { silentSinceMs: 1_000, sampledAtMs: 5_999, isReported: false },
                transition: { type: 'none' },
            },
        },
        {
            name: 'silent for 5 s: reports it',
            watch: { silentSinceMs: 1_000, sampledAtMs: 5_000, isReported: false },
            sample: { state: 'silent', atMs: 6_000 },
            expected: {
                watch: { silentSinceMs: 1_000, sampledAtMs: 6_000, isReported: true },
                transition: { type: 'started', state: 'silent' },
            },
        },
        {
            name: 'silent then paused for 5 s: reports the state at that moment',
            watch: { silentSinceMs: 1_000, sampledAtMs: 5_000, isReported: false },
            sample: { state: 'paused', atMs: 6_000 },
            expected: {
                watch: { silentSinceMs: 1_000, sampledAtMs: 6_000, isReported: true },
                transition: { type: 'started', state: 'paused' },
            },
        },
        {
            name: 'already reported and still silent: reports nothing new',
            watch: { silentSinceMs: 1_000, sampledAtMs: 19_000, isReported: true },
            sample: { state: 'silent', atMs: 20_000 },
            expected: {
                watch: { silentSinceMs: 1_000, sampledAtMs: 20_000, isReported: true },
                transition: { type: 'none' },
            },
        },
        {
            name: 'silent after a gap of more than two samples: restarts the unreported watch without reporting',
            watch: { silentSinceMs: 1_000, sampledAtMs: 2_000, isReported: false },
            sample: { state: 'silent', atMs: 7_000 },
            expected: {
                watch: { silentSinceMs: 7_000, sampledAtMs: 7_000, isReported: false },
                transition: { type: 'none' },
            },
        },
        {
            name: 'already reported and silent after a gap: keeps the watch',
            watch: { silentSinceMs: 1_000, sampledAtMs: 7_000, isReported: true },
            sample: { state: 'silent', atMs: 70_000 },
            expected: {
                watch: { silentSinceMs: 1_000, sampledAtMs: 70_000, isReported: true },
                transition: { type: 'none' },
            },
        },
        {
            name: 'sending again before 5 s: forgets the short silence',
            watch: { silentSinceMs: 1_000, sampledAtMs: 3_000, isReported: false },
            sample: { state: 'sending', atMs: 4_000 },
            expected: { watch: undefined, transition: { type: 'none' } },
        },
        {
            name: 'sending again after a report: ends it with its duration',
            watch: { silentSinceMs: 1_000, sampledAtMs: 12_000, isReported: true },
            sample: { state: 'sending', atMs: 13_000 },
            expected: { watch: undefined, transition: { type: 'ended', silentForMs: 12_000 } },
        },
    ])('$name', ({ watch, sample, expected }) => {
        expect(sampleSilentMicrophone(watch, sample)).toEqual(expected);
    });
});
