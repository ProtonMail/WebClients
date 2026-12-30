import type { Room } from 'livekit-client';
import { Track } from 'livekit-client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { JitterBufferState, ReceiverSample } from './adaptiveJitterBuffer';
import {
    ADAPTIVE_JITTER_BUFFER_TICK_MS,
    JITTER_BUFFER_TARGETS_MS,
    LOWER_AFTER_MS,
    createAdaptiveJitterBuffer,
    stepJitterBuffer,
    toReceiverSample,
} from './adaptiveJitterBuffer';

const CALM: ReceiverSample = { jitterMs: 5, lossRate: 0, freezes: 0 };
const ROUGH: ReceiverSample = { jitterMs: 50, lossRate: 0, freezes: 0 };

const initial: JitterBufferState = { level: 0, calmSince: 0, lastSampleFroze: false };

describe('stepJitterBuffer', () => {
    it('should keep the browser target while the receiver is calm', () => {
        expect(stepJitterBuffer(initial, CALM, 60_000)).toEqual(initial);
    });

    it('should raise the target one level on high jitter or loss', () => {
        expect(stepJitterBuffer(initial, ROUGH, 1000).level).toBe(1);
        expect(stepJitterBuffer(initial, { ...CALM, lossRate: 0.05 }, 1000).level).toBe(1);
    });

    it('should ignore a single freeze', () => {
        const afterFreeze = stepJitterBuffer(initial, { ...CALM, freezes: 1 }, 1000);
        expect(afterFreeze.level).toBe(0);

        expect(stepJitterBuffer(afterFreeze, CALM, 3000).level).toBe(0);
    });

    it('should raise the target on freezes in two samples in a row', () => {
        const afterFreeze = stepJitterBuffer(initial, { ...CALM, freezes: 1 }, 1000);

        expect(stepJitterBuffer(afterFreeze, { ...CALM, freezes: 1 }, 3000).level).toBe(1);
    });

    it('should treat jitter up to 40 ms as calm', () => {
        expect(stepJitterBuffer(initial, { ...CALM, jitterMs: 40 }, 1000).level).toBe(0);
    });

    it('should not go past the highest target', () => {
        const maxLevel = JITTER_BUFFER_TARGETS_MS.length - 1;

        expect(stepJitterBuffer({ ...initial, level: maxLevel }, ROUGH, 1000).level).toBe(maxLevel);
    });

    it('should lower the target only after a calm stretch', () => {
        const raised = stepJitterBuffer(initial, ROUGH, 1000);

        expect(stepJitterBuffer(raised, CALM, 1000 + LOWER_AFTER_MS - 1).level).toBe(1);
        expect(stepJitterBuffer(raised, CALM, 1000 + LOWER_AFTER_MS).level).toBe(0);
    });

    it('should restart the calm stretch on every rough sample', () => {
        const raised = stepJitterBuffer({ ...initial, level: 2 }, ROUGH, 20_000);

        expect(stepJitterBuffer(raised, CALM, LOWER_AFTER_MS).level).toBe(2);
    });
});

describe('toReceiverSample', () => {
    it('should turn the counters into deltas since the previous tick', () => {
        expect(
            toReceiverSample(
                { jitter: 0.04, packetsLost: 15, packetsReceived: 1090, freezeCount: 3 },
                { packetsLost: 10, packetsReceived: 995, freezeCount: 1 }
            )
        ).toEqual({ jitterMs: 40, lossRate: 0.05, freezes: 2 });
    });

    it('should report no loss when too few packets arrived to judge', () => {
        expect(
            toReceiverSample(
                { jitter: 0, packetsLost: 2, packetsReceived: 53, freezeCount: 0 },
                { packetsLost: 0, packetsReceived: 0, freezeCount: 0 }
            ).lossRate
        ).toBe(0);
    });

    it('should report no loss when no packet arrived', () => {
        expect(toReceiverSample({ jitter: 0 }, { packetsLost: 0, packetsReceived: 0, freezeCount: 0 }).lossRate).toBe(
            0
        );
    });
});

const mocks = vi.hoisted(() => ({ jitterSeconds: 0.05, freezeCount: 0, isVisible: true, freezesWhileHidden: 0 }));

vi.mock('../e2eeRecovery/inboundRtpStats', () => ({
    readInboundRtp: async () => {
        if (!mocks.isVisible) {
            mocks.freezeCount += mocks.freezesWhileHidden;
        }
        return { jitter: mocks.jitterSeconds, packetsLost: 0, packetsReceived: 100, freezeCount: mocks.freezeCount };
    },
}));

vi.mock('@proton/shared/lib/helpers/dom', () => ({
    isDocumentVisible: () => mocks.isVisible,
}));

const createReceiver = () => ({ jitterBufferTarget: null as number | null }) as RTCRtpReceiver;

const createRoom = () => {
    const cameraReceiver = createReceiver();
    const microphoneReceiver = createReceiver();
    const camera = {
        kind: Track.Kind.Video,
        source: Track.Source.Camera,
        trackSid: 'TR_camera',
        track: { receiver: cameraReceiver },
    };
    const microphone = {
        kind: Track.Kind.Audio,
        source: Track.Source.Microphone,
        trackSid: 'TR_microphone',
        track: { receiver: microphoneReceiver },
    };
    const participant = {
        trackPublications: new Map([
            [camera.trackSid, camera],
            [microphone.trackSid, microphone],
        ]),
        getTrackPublication: (source: Track.Source) => [camera, microphone].find((item) => item.source === source),
    };
    const room = { remoteParticipants: new Map([['p1', participant]]) } as unknown as Room;
    return { room, camera, participant, cameraReceiver, microphoneReceiver };
};

describe('createAdaptiveJitterBuffer', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        mocks.jitterSeconds = 0.05;
        mocks.freezeCount = 0;
        mocks.isVisible = true;
        mocks.freezesWhileHidden = 0;
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('should raise the camera target and leave the microphone on the browser one', async () => {
        const { room, cameraReceiver, microphoneReceiver } = createRoom();
        const jitterBuffer = createAdaptiveJitterBuffer(room);

        await vi.advanceTimersByTimeAsync(2 * ADAPTIVE_JITTER_BUFFER_TICK_MS);

        expect(cameraReceiver.jitterBufferTarget).toBe(100);
        expect(microphoneReceiver.jitterBufferTarget).toBeNull();
        jitterBuffer.stop();
    });

    it('should never raise the camera target above 200 ms', async () => {
        const { room, cameraReceiver } = createRoom();
        const jitterBuffer = createAdaptiveJitterBuffer(room);

        await vi.advanceTimersByTimeAsync(10 * ADAPTIVE_JITTER_BUFFER_TICK_MS);

        expect(cameraReceiver.jitterBufferTarget).toBe(200);
        jitterBuffer.stop();
    });

    it('should put the camera back on the browser target when stopped', async () => {
        const { room, cameraReceiver } = createRoom();
        const jitterBuffer = createAdaptiveJitterBuffer(room);
        await vi.advanceTimersByTimeAsync(2 * ADAPTIVE_JITTER_BUFFER_TICK_MS);

        jitterBuffer.stop();

        expect(cameraReceiver.jitterBufferTarget).toBeNull();
    });

    it('should put a receiver back on the browser target when its track goes away', async () => {
        const { room, camera, participant, cameraReceiver } = createRoom();
        const jitterBuffer = createAdaptiveJitterBuffer(room);
        await vi.advanceTimersByTimeAsync(2 * ADAPTIVE_JITTER_BUFFER_TICK_MS);
        expect(cameraReceiver.jitterBufferTarget).toBe(100);

        participant.trackPublications.delete(camera.trackSid);
        await vi.advanceTimersByTimeAsync(ADAPTIVE_JITTER_BUFFER_TICK_MS);

        expect(cameraReceiver.jitterBufferTarget).toBeNull();
        jitterBuffer.stop();
    });

    it('should start a new track on a reused receiver from the browser target', async () => {
        const { room, camera, participant, cameraReceiver } = createRoom();
        const jitterBuffer = createAdaptiveJitterBuffer(room);
        await vi.advanceTimersByTimeAsync(2 * ADAPTIVE_JITTER_BUFFER_TICK_MS);
        expect(cameraReceiver.jitterBufferTarget).toBe(100);

        participant.trackPublications.delete(camera.trackSid);
        participant.trackPublications.set('TR_camera_2', { ...camera, trackSid: 'TR_camera_2' });
        mocks.jitterSeconds = 0;
        await vi.advanceTimersByTimeAsync(ADAPTIVE_JITTER_BUFFER_TICK_MS);

        expect(cameraReceiver.jitterBufferTarget).toBeNull();
        jitterBuffer.stop();
    });

    it('should not raise a target from a hidden page or from the resume after it', async () => {
        const { room, cameraReceiver } = createRoom();
        mocks.jitterSeconds = 0;
        const jitterBuffer = createAdaptiveJitterBuffer(room);
        await vi.advanceTimersByTimeAsync(2 * ADAPTIVE_JITTER_BUFFER_TICK_MS);

        mocks.isVisible = false;
        mocks.freezesWhileHidden = 1;
        await vi.advanceTimersByTimeAsync(5 * ADAPTIVE_JITTER_BUFFER_TICK_MS);
        mocks.freezeCount += 1;
        mocks.isVisible = true;
        await vi.advanceTimersByTimeAsync(3 * ADAPTIVE_JITTER_BUFFER_TICK_MS);

        expect(cameraReceiver.jitterBufferTarget).toBeNull();
        jitterBuffer.stop();
    });
});
