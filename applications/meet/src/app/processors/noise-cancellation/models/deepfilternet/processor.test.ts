import type { DeepFilterNetAudioWorkletOptions } from '@workadventure/noise-suppression/deepfilternet';
import { Track } from 'livekit-client';

import { SECOND } from '@proton/shared/lib/constants';

import { DeepFilterNetFilter } from './processor';

interface FakeAudioNode {
    label: string;
    connect: (destination: FakeAudioNode) => FakeAudioNode;
    disconnect: () => void;
}

let connections: [from: string, to: string][] = [];

const createFakeAudioNode = (label: string): FakeAudioNode => ({
    label,
    connect: (destination) => {
        connections.push([label, destination.label]);
        return destination;
    },
    disconnect: () => {
        connections = connections.filter(([from]) => from !== label);
    },
});

const createWorkletHandle = (label: string) => {
    const nodeEvents = new EventTarget();
    const port = new EventTarget();
    const node = {
        ...createFakeAudioNode(label),
        port,
        addEventListener: nodeEvents.addEventListener.bind(nodeEvents),
        dispatchEvent: nodeEvents.dispatchEvent.bind(nodeEvents),
    };
    const ready = Promise.withResolvers<void>();
    return {
        node,
        ready: ready.promise,
        resolveReady: () => ready.resolve(),
        rejectReady: (error: Error) => ready.reject(error),
        pause: vi.fn(),
        resume: vi.fn(),
        dispose: vi.fn(() => node.disconnect()),
    };
};

interface FakeWorklet {
    handle: ReturnType<typeof createWorkletHandle>;
    options: DeepFilterNetAudioWorkletOptions;
    finishCreating: () => void;
    failCreating: (error: Error) => void;
}

const worklets: FakeWorklet[] = [];

vi.mock('@workadventure/noise-suppression/deepfilternet', () => ({
    DEEPFILTERNET_SAMPLE_RATE: 48000,
    createDeepFilterNetAudioWorklet: (_audioContext: AudioContext, options: DeepFilterNetAudioWorkletOptions) =>
        new Promise((resolve, reject) => {
            const handle = createWorkletHandle(`worklet ${worklets.length + 1}`);
            worklets.push({ handle, options, finishCreating: () => resolve(handle), failCreating: reject });
        }),
}));

const postWorkletError = (worklet: FakeWorklet, message: string) =>
    worklet.handle.node.port.dispatchEvent(new MessageEvent('message', { data: { type: 'error', message } }));

const failWorkletProcessor = (worklet: FakeWorklet) => worklet.handle.node.dispatchEvent(new Event('processorerror'));

const devicePerformanceContext = vi.hoisted(() => ({
    getDevicePerformanceContext: vi.fn(async () => ({ hardwareConcurrency: 4 })),
}));

vi.mock('../../getDevicePerformanceContext', () => devicePerformanceContext);

class FakeMediaStream {
    constructor(public tracks: MediaStreamTrack[]) {}
}

const createFakeAudioContext = () => {
    let destinationCount = 0;

    return {
        createMediaStreamSource: (stream: FakeMediaStream) => createFakeAudioNode(`source of ${stream.tracks[0].id}`),
        createMediaStreamDestination: () => {
            destinationCount += 1;
            const processedTrack = { id: `processed track ${destinationCount}` };
            return {
                ...createFakeAudioNode(`destination ${destinationCount}`),
                stream: { getAudioTracks: () => [processedTrack] },
            };
        },
    } as unknown as AudioContext;
};

const createTrack = (id: string) => ({ id }) as MediaStreamTrack;

const latestWorklet = () => worklets.at(-1)!;

const workletLabels = () => worklets.map(({ handle }) => handle.node.label);

const overload = (worklet: FakeWorklet, load = 0.9) => worklet.options.onOverload!(load);

const flushPromises = () => vi.advanceTimersByTimeAsync(0);

const finishCreatingLatestWorklet = async () => {
    latestWorklet().finishCreating();
    await flushPromises();
};

const startProcessor = async ({ audioContext = createFakeAudioContext(), trackId = 'microphone track' } = {}) => {
    const reportError = vi.fn();
    const onDisabledForPerformance = vi.fn();
    const onFailed = vi.fn();
    const processor = DeepFilterNetFilter({ reportError, onDisabledForPerformance, onFailed });

    await processor.init({ kind: Track.Kind.Audio, audioContext, track: createTrack(trackId) });
    const worklet = latestWorklet();
    await finishCreatingLatestWorklet();

    return { processor, audioContext, reportError, onDisabledForPerformance, onFailed, worklet };
};

const overloadAndWaitForResume = async () => {
    overload(latestWorklet());
    await vi.advanceTimersByTimeAsync(80 * SECOND);
};

const wiredWorklet = (worklet: string, track = 'microphone track', destination = 'destination 1') => [
    [`source of ${track}`, worklet],
    [worklet, destination],
];

const overloadTags = {
    feature: 'noise-cancellation',
    noiseCancellationModel: 'deepfilternet',
    deepFilterNetSeverity: 'overload',
};

const failureTags = { ...overloadTags, deepFilterNetSeverity: 'failure' };

describe('DeepFilterNetFilter', () => {
    beforeEach(() => {
        connections = [];
        worklets.length = 0;
        vi.useFakeTimers();
        vi.stubGlobal('MediaStream', FakeMediaStream);
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
        devicePerformanceContext.getDevicePerformanceContext.mockReset();
    });

    it('sends the microphone straight to the processed track before the worklet is created, then wires the worklet in', async () => {
        const processor = DeepFilterNetFilter({ reportError: vi.fn() });
        let whenReadyResolved = false;

        await processor.init({
            kind: Track.Kind.Audio,
            audioContext: createFakeAudioContext(),
            track: createTrack('microphone track'),
        });
        void processor.whenReady!().then(() => {
            whenReadyResolved = true;
        });

        expect(processor.processedTrack).toEqual({ id: 'processed track 1' });
        expect(connections).toEqual([['source of microphone track', 'destination 1']]);

        await finishCreatingLatestWorklet();
        expect(connections).toEqual([
            ['source of microphone track', 'worklet 1'],
            ['worklet 1', 'destination 1'],
        ]);
        expect(whenReadyResolved).toBe(false);

        latestWorklet().handle.resolveReady();
        await flushPromises();
        expect(whenReadyResolved).toBe(true);
    });

    it('reports that it could not start, turns noise cancellation off as failed and keeps the microphone flowing when the worklet cannot be created', async () => {
        const reportError = vi.fn();
        const onFailed = vi.fn();
        const processor = DeepFilterNetFilter({ reportError, onFailed });

        await processor.init({
            kind: Track.Kind.Audio,
            audioContext: createFakeAudioContext(),
            track: createTrack('microphone track'),
        });
        latestWorklet().failCreating(new Error('Failed to fetch'));
        await flushPromises();

        expect(onFailed).toHaveBeenCalledTimes(1);
        expect(reportError.mock.calls).toEqual([
            [
                'DeepFilterNet noise suppression could not start',
                { level: 'warning', tags: failureTags, context: { overloadCount: 0, error: 'Failed to fetch' } },
            ],
        ]);
        expect(connections).toEqual([['source of microphone track', 'destination 1']]);
        await expect(processor.whenReady!()).resolves.toBeUndefined();
    });

    it('wires nothing and disposes the late worklet when destroyed while creating it', async () => {
        const processor = DeepFilterNetFilter({ reportError: vi.fn() });

        await processor.init({
            kind: Track.Kind.Audio,
            audioContext: createFakeAudioContext(),
            track: createTrack('microphone track'),
        });
        await processor.destroy();
        await finishCreatingLatestWorklet();

        expect(worklets[0].handle.dispose).toHaveBeenCalledTimes(1);
        expect(processor.processedTrack).toBeUndefined();
        expect(connections).toEqual([]);
    });

    it('wires the second init and disposes the first worklet when a second init lands while the first is creating it', async () => {
        const processor = DeepFilterNetFilter({ reportError: vi.fn() });
        const audioContext = createFakeAudioContext();

        await processor.init({ kind: Track.Kind.Audio, audioContext, track: createTrack('first track') });
        await processor.init({ kind: Track.Kind.Audio, audioContext, track: createTrack('second track') });
        worklets[1].finishCreating();
        worklets[0].finishCreating();
        await flushPromises();

        expect(worklets.map(({ handle }) => handle.dispose.mock.calls.length)).toEqual([1, 0]);
        expect(connections).toEqual([
            ['source of second track', 'worklet 2'],
            ['worklet 2', 'destination 2'],
        ]);
        expect(processor.processedTrack).toEqual({ id: 'processed track 2' });
    });

    it('pauses the worklet, keeps it wired into the same track and reports a pause on the first overload', async () => {
        const { processor, reportError, onDisabledForPerformance, worklet } = await startProcessor();
        await vi.advanceTimersByTimeAsync(5 * SECOND);

        overload(worklet, 0.91234);
        await flushPromises();

        expect(worklet.handle.pause).toHaveBeenCalledTimes(1);
        expect(worklet.handle.resume).not.toHaveBeenCalled();
        expect(worklet.handle.dispose).not.toHaveBeenCalled();
        expect(connections).toEqual(wiredWorklet('worklet 1'));
        expect(processor.processedTrack).toEqual({ id: 'processed track 1' });
        expect(onDisabledForPerformance).not.toHaveBeenCalled();
        expect(reportError.mock.calls).toEqual([
            [
                'DeepFilterNet noise suppression paused after overload',
                {
                    level: 'warning',
                    tags: overloadTags,
                    fingerprint: ['DeepFilterNet noise suppression paused after overload', '1'],
                    context: { overloadCount: 1, load: 0.912, secondsSinceStart: 5, hardwareConcurrency: 4 },
                },
            ],
        ]);
    });

    it('resumes the same worklet 20 s, 40 s and 80 s after the first three overloads, without creating another', async () => {
        const { worklet } = await startProcessor();

        for (const [pauseDurationMs, resumes] of [
            [20 * SECOND, 1],
            [40 * SECOND, 2],
            [80 * SECOND, 3],
        ] as const) {
            overload(worklet);

            await vi.advanceTimersByTimeAsync(pauseDurationMs - 1);
            expect(worklet.handle.resume).toHaveBeenCalledTimes(resumes - 1);

            await vi.advanceTimersByTimeAsync(1);
            expect(worklet.handle.resume).toHaveBeenCalledTimes(resumes);
        }

        expect(workletLabels()).toEqual(['worklet 1']);
        expect(connections).toEqual(wiredWorklet('worklet 1'));
    });

    it('turns noise cancellation off once on the fourth overload, reports it and keeps the worklet wired without pausing it', async () => {
        const { reportError, onDisabledForPerformance, worklet } = await startProcessor();
        await overloadAndWaitForResume();
        await overloadAndWaitForResume();
        await overloadAndWaitForResume();
        await vi.advanceTimersByTimeAsync(3 * SECOND);
        expect(onDisabledForPerformance).not.toHaveBeenCalled();

        overload(latestWorklet(), 0.95);
        expect(onDisabledForPerformance).toHaveBeenCalledTimes(1);

        await vi.advanceTimersByTimeAsync(10 * 60 * SECOND);
        expect(onDisabledForPerformance).toHaveBeenCalledTimes(1);
        expect(reportError.mock.calls.map(([label]) => label)).toEqual([
            'DeepFilterNet noise suppression paused after overload',
            'DeepFilterNet noise suppression paused after overload',
            'DeepFilterNet noise suppression paused after overload',
            'DeepFilterNet noise suppression disabled after repeated overloads',
        ]);
        expect(reportError).toHaveBeenLastCalledWith(
            'DeepFilterNet noise suppression disabled after repeated overloads',
            {
                level: 'warning',
                tags: overloadTags,
                fingerprint: ['DeepFilterNet noise suppression disabled after repeated overloads', '4'],
                context: { overloadCount: 4, load: 0.95, secondsSinceStart: 3, hardwareConcurrency: 4 },
            }
        );
        expect(worklet.handle.pause).toHaveBeenCalledTimes(3);
        expect(worklet.handle.resume).toHaveBeenCalledTimes(3);
        expect(workletLabels()).toEqual(['worklet 1']);
        expect(connections).toEqual(wiredWorklet('worklet 1'));
    });

    it('probes the device only after pausing the worklet on overloads 1 to 3, and after asking to turn noise cancellation off on the fourth', async () => {
        const { onDisabledForPerformance, worklet } = await startProcessor();
        const stateWhenProbingDevice: { pauses: number; onDisabledForPerformanceCalled: boolean }[] = [];
        devicePerformanceContext.getDevicePerformanceContext.mockImplementation(async () => {
            stateWhenProbingDevice.push({
                pauses: worklet.handle.pause.mock.calls.length,
                onDisabledForPerformanceCalled: onDisabledForPerformance.mock.calls.length > 0,
            });
            return { hardwareConcurrency: 4 };
        });

        await overloadAndWaitForResume();
        await overloadAndWaitForResume();
        await overloadAndWaitForResume();
        overload(worklet);

        expect(stateWhenProbingDevice).toEqual([
            { pauses: 1, onDisabledForPerformanceCalled: false },
            { pauses: 2, onDisabledForPerformanceCalled: false },
            { pauses: 3, onDisabledForPerformanceCalled: false },
            { pauses: 3, onDisabledForPerformanceCalled: true },
        ]);
    });

    it('never resumes the worklet of a processor destroyed during a pause, while a paused processor left running resumes', async () => {
        const audioContext = createFakeAudioContext();
        const destroyed = await startProcessor({ audioContext, trackId: 'destroyed track' });
        const running = await startProcessor({ audioContext, trackId: 'running track' });
        overload(destroyed.worklet);
        overload(running.worklet);

        await destroyed.processor.destroy();
        await vi.advanceTimersByTimeAsync(20 * SECOND);

        expect(destroyed.worklet.handle.resume).not.toHaveBeenCalled();
        expect(running.worklet.handle.resume).toHaveBeenCalledTimes(1);
        expect(workletLabels()).toEqual(['worklet 1', 'worklet 2']);
    });

    it('keeps the overload count and the pause through an init during a pause, rewiring the same worklet', async () => {
        const { processor, audioContext, onDisabledForPerformance, worklet } = await startProcessor();
        await overloadAndWaitForResume();
        await overloadAndWaitForResume();
        overload(worklet);

        await processor.init({
            kind: Track.Kind.Audio,
            audioContext,
            track: createTrack('new microphone track'),
        });

        expect(workletLabels()).toEqual(['worklet 1']);
        expect(connections).toEqual(wiredWorklet('worklet 1', 'new microphone track', 'destination 2'));
        expect(worklet.handle.resume).toHaveBeenCalledTimes(2);

        await vi.advanceTimersByTimeAsync(80 * SECOND);
        expect(worklet.handle.resume).toHaveBeenCalledTimes(3);
        expect(onDisabledForPerformance).not.toHaveBeenCalled();

        overload(worklet);
        expect(onDisabledForPerformance).toHaveBeenCalledTimes(1);
    });

    it('pauses the worklet created for a new audio context during a pause, and resumes it when the pause ends', async () => {
        const { processor, worklet } = await startProcessor();
        overload(worklet);

        await processor.init({
            kind: Track.Kind.Audio,
            audioContext: createFakeAudioContext(),
            track: createTrack('microphone track'),
        });
        const newWorklet = latestWorklet();
        await finishCreatingLatestWorklet();

        expect(worklet.handle.dispose).toHaveBeenCalledTimes(1);
        expect(newWorklet.handle.pause).toHaveBeenCalledTimes(1);
        expect(connections).toEqual(wiredWorklet('worklet 2'));

        await vi.advanceTimersByTimeAsync(20 * SECOND);
        expect(newWorklet.handle.resume).toHaveBeenCalledTimes(1);
        expect(worklet.handle.resume).not.toHaveBeenCalled();
    });

    it('ignores an overload from the worklet of a destroyed processor, while a running processor reports and pauses', async () => {
        const audioContext = createFakeAudioContext();
        const destroyed = await startProcessor({ audioContext, trackId: 'destroyed track' });
        const running = await startProcessor({ audioContext, trackId: 'running track' });
        await destroyed.processor.destroy();

        overload(destroyed.worklet);
        overload(running.worklet);
        await flushPromises();

        expect(destroyed.reportError.mock.calls).toEqual([]);
        expect(destroyed.worklet.handle.pause).not.toHaveBeenCalled();
        expect(running.worklet.handle.pause).toHaveBeenCalledTimes(1);
        expect(running.reportError.mock.calls.map(([label]) => label)).toEqual([
            'DeepFilterNet noise suppression paused after overload',
        ]);
    });

    it('reports the failed restart, turns noise cancellation off as failed and keeps the microphone flowing when the worklet for a new audio context cannot be created after an overload', async () => {
        const { processor, reportError, onDisabledForPerformance, onFailed, worklet } = await startProcessor();
        overload(worklet);

        await processor.init({
            kind: Track.Kind.Audio,
            audioContext: createFakeAudioContext(),
            track: createTrack('microphone track'),
        });
        latestWorklet().failCreating(new Error('AudioContext is closed'));
        await flushPromises();

        expect(onFailed).toHaveBeenCalledTimes(1);
        expect(onDisabledForPerformance).not.toHaveBeenCalled();
        expect(reportError).toHaveBeenLastCalledWith(
            'DeepFilterNet noise suppression could not restart after overload',
            {
                level: 'warning',
                tags: failureTags,
                context: { overloadCount: 1, error: 'AudioContext is closed' },
            }
        );
        expect(connections).toEqual([['source of microphone track', 'destination 1']]);
    });

    it.each([
        [
            'posts an error after ready',
            (worklet: FakeWorklet) => {
                worklet.handle.resolveReady();
                postWorkletError(worklet, 'wasm trap');
            },
        ],
        [
            'fires processorerror after ready',
            (worklet: FakeWorklet) => {
                worklet.handle.resolveReady();
                failWorkletProcessor(worklet);
            },
        ],
        ['never gets ready', (worklet: FakeWorklet) => worklet.handle.rejectReady(new Error('ready timed out'))],
    ])(
        'sends the microphone straight to the same track, disposes the worklet, reports it and turns noise cancellation off once when the worklet %s',
        async (_, fail) => {
            const { processor, reportError, onFailed, onDisabledForPerformance, worklet } = await startProcessor();
            await vi.advanceTimersByTimeAsync(7 * SECOND);

            fail(worklet);
            await flushPromises();
            fail(worklet);
            await flushPromises();

            expect(connections).toEqual([['source of microphone track', 'destination 1']]);
            expect(processor.processedTrack).toEqual({ id: 'processed track 1' });
            expect(worklet.handle.dispose).toHaveBeenCalledTimes(1);
            expect(onFailed).toHaveBeenCalledTimes(1);
            expect(onDisabledForPerformance).not.toHaveBeenCalled();
            expect(reportError.mock.calls).toEqual([
                [
                    'DeepFilterNet noise suppression failed',
                    {
                        level: 'warning',
                        tags: failureTags,
                        context: { error: expect.any(String), secondsSinceStart: 7 },
                    },
                ],
            ]);
        }
    );

    it('sends the microphone straight to the processed track and turns noise cancellation off when ready has already rejected as the worklet is created', async () => {
        const reportError = vi.fn();
        const onFailed = vi.fn();
        const processor = DeepFilterNetFilter({ reportError, onFailed });
        await processor.init({
            kind: Track.Kind.Audio,
            audioContext: createFakeAudioContext(),
            track: createTrack('microphone track'),
        });
        const worklet = latestWorklet();

        worklet.finishCreating();
        worklet.handle.rejectReady(new Error('model failed to initialize'));
        await flushPromises();

        expect(connections).toEqual([['source of microphone track', 'destination 1']]);
        expect(worklet.handle.dispose).toHaveBeenCalledTimes(1);
        expect(onFailed).toHaveBeenCalledTimes(1);
        expect(reportError).toHaveBeenCalledWith('DeepFilterNet noise suppression failed', {
            level: 'warning',
            tags: failureTags,
            context: { error: 'model failed to initialize', secondsSinceStart: 0 },
        });
    });

    it('turns noise cancellation off once and never resumes when a paused worklet fails', async () => {
        const { onFailed, worklet } = await startProcessor();
        overload(worklet);
        failWorkletProcessor(worklet);
        await vi.advanceTimersByTimeAsync(10 * 60 * SECOND);

        expect(onFailed).toHaveBeenCalledTimes(1);
        expect(worklet.handle.resume).not.toHaveBeenCalled();
        expect(workletLabels()).toEqual(['worklet 1']);
        expect(connections).toEqual([['source of microphone track', 'destination 1']]);
    });

    it('ignores a failure from the worklet of a destroyed processor', async () => {
        const { processor, reportError, onFailed, worklet } = await startProcessor();
        await processor.destroy();

        failWorkletProcessor(worklet);
        await flushPromises();

        expect(onFailed).not.toHaveBeenCalled();
        expect(reportError).not.toHaveBeenCalled();
    });
});
