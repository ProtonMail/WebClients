import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createRawLevelMeter, isDigitalSilence } from './rawLevelMeter';

class FakeMediaStream {
    constructor(public tracks: MediaStreamTrack[]) {}
}

const createTrack = (id: string) => ({ id }) as MediaStreamTrack;

const createFakeAudioContext = ({
    state = 'running',
    rejectsStreams = false,
}: { state?: AudioContextState; rejectsStreams?: boolean } = {}) => {
    const levels = new Map<string, number>();
    const sources: { trackId: string; disconnect: ReturnType<typeof vi.fn> }[] = [];
    let connectedTrackId: string | undefined;

    const audioContext = {
        state,
        createAnalyser: () => ({
            fftSize: 0,
            getFloatTimeDomainData: (samples: Float32Array) => samples.fill(levels.get(connectedTrackId ?? '') ?? 0),
        }),
        createMediaStreamSource: (stream: FakeMediaStream) => {
            if (rejectsStreams) {
                throw new DOMException('Sample rates differ', 'NotSupportedError');
            }
            const trackId = stream.tracks[0].id;
            const source = {
                trackId,
                connect: () => {
                    connectedTrackId = trackId;
                },
                disconnect: vi.fn(),
            };
            sources.push(source);
            return source;
        },
    } as unknown as AudioContext;

    return {
        audioContext,
        sources,
        setLevel: (trackId: string, level: number) => levels.set(trackId, level),
    };
};

describe('isDigitalSilence', () => {
    it.each<{ name: string; samples: number[]; expected: boolean }>([
        { name: 'all zeros', samples: [0, 0, 0], expected: true },
        { name: 'below half a 16-bit step', samples: [0, 1 / 70_000, -1 / 70_000], expected: true },
        { name: 'one 16-bit step', samples: [0, 1 / 32_767, 0], expected: false },
        { name: 'one negative 16-bit step', samples: [0, 0, -1 / 32_767], expected: false },
        { name: 'speech level', samples: [0.2, -0.3, 0.1], expected: false },
    ])('$name', ({ samples, expected }) => {
        expect(isDigitalSilence(new Float32Array(samples))).toBe(expected);
    });
});

describe('createRawLevelMeter', () => {
    beforeEach(() => {
        vi.stubGlobal('MediaStream', FakeMediaStream);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('reads silence and sound from the capture track', () => {
        const { audioContext, setLevel } = createFakeAudioContext();
        const meter = createRawLevelMeter(audioContext);
        const track = createTrack('microphone');

        setLevel('microphone', 0);
        expect(meter.isSilent(track)).toBe(true);

        setLevel('microphone', 0.01);
        expect(meter.isSilent(track)).toBe(false);
    });

    it('keeps one source while the capture track stays the same', () => {
        const { audioContext, sources } = createFakeAudioContext();
        const meter = createRawLevelMeter(audioContext);
        const track = createTrack('microphone');

        meter.isSilent(track);
        meter.isSilent(track);

        expect(sources.map((source) => source.trackId)).toEqual(['microphone']);
    });

    it('moves to the new capture track and disconnects the previous one', () => {
        const { audioContext, sources, setLevel } = createFakeAudioContext();
        const meter = createRawLevelMeter(audioContext);
        setLevel('first microphone', 0.01);
        setLevel('second microphone', 0);

        expect(meter.isSilent(createTrack('first microphone'))).toBe(false);
        expect(meter.isSilent(createTrack('second microphone'))).toBe(true);

        expect(sources.map((source) => source.trackId)).toEqual(['first microphone', 'second microphone']);
        expect(sources[0].disconnect).toHaveBeenCalledOnce();
        expect(sources[1].disconnect).not.toHaveBeenCalled();
    });

    it('cannot tell while the audio context is not running', () => {
        const { audioContext } = createFakeAudioContext({ state: 'suspended' });
        const meter = createRawLevelMeter(audioContext);

        expect(meter.isSilent(createTrack('microphone'))).toBeUndefined();
    });

    it('cannot tell when the audio context rejects the capture track, and does not retry it', () => {
        const { audioContext } = createFakeAudioContext({ rejectsStreams: true });
        const createMediaStreamSource = vi.spyOn(audioContext, 'createMediaStreamSource');
        const meter = createRawLevelMeter(audioContext);
        const track = createTrack('microphone');

        expect(meter.isSilent(track)).toBeUndefined();
        expect(meter.isSilent(track)).toBeUndefined();
        expect(createMediaStreamSource).toHaveBeenCalledOnce();
    });

    it('disconnects the current source', () => {
        const { audioContext, sources } = createFakeAudioContext();
        const meter = createRawLevelMeter(audioContext);

        meter.isSilent(createTrack('microphone'));
        meter.disconnect();

        expect(sources[0].disconnect).toHaveBeenCalledOnce();
    });
});
