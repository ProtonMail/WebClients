import {
    DEEPFILTERNET_SAMPLE_RATE,
    type DeepFilterNetAudioWorkletHandle,
    type LoadReport,
    createDeepFilterNetAudioWorklet,
} from '@workadventure/noise-suppression/deepfilternet';

import type { ReportMeetError } from '@proton/meet/hooks/useMeetErrorReporting';
import { meetingLogger } from '@proton/meet/utils/meetingLogger';
import { SECOND } from '@proton/shared/lib/constants';
import { isMobile } from '@proton/shared/lib/helpers/browser';

import { getDevicePerformanceContext } from '../../getDevicePerformanceContext';
import type { AudioTrackProcessor, CreateProcessorOptions } from '../../types';

export const isDeepFilterNetSupported = (isMobileEnabled: boolean): boolean => {
    return (isMobileEnabled || !isMobile()) && typeof AudioWorklet !== 'undefined';
};

export { DEEPFILTERNET_SAMPLE_RATE };

const SPEECH_ATTENUATION_DB = 25;
const PAUSE_ATTENUATION_DB = SPEECH_ATTENUATION_DB;

const SLOW_FRAME_RATIO_TO_REPORT = 0.1;

const OVERLOAD_PAUSE_DURATIONS_MS = [20 * SECOND, 40 * SECOND, 80 * SECOND];

const REPORT_TAGS = { feature: 'noise-cancellation', noiseCancellationModel: 'deepfilternet' };

type WorkletOverloadHandler = (
    overloadedWorklet: DeepFilterNetAudioWorkletHandle,
    audioContext: AudioContext,
    load: number
) => void;

const getErrorMessage = (error: unknown) => (error instanceof Error ? error.message : String(error));

export const DeepFilterNetFilter = ({
    reportError,
    onDisabledForPerformance,
    onFailed,
}: { reportError: ReportMeetError } & CreateProcessorOptions): AudioTrackProcessor => {
    let currentAudioContext: AudioContext | undefined;
    let sourceNode: MediaStreamAudioSourceNode | undefined;
    let workletHandle: DeepFilterNetAudioWorkletHandle | undefined;
    let destinationNode: MediaStreamAudioDestinationNode | undefined;
    let workletLoading: Promise<void> | undefined;
    let generation = 0;
    let overloadCount = 0;
    let resumeTimer: ReturnType<typeof setTimeout> | null = null;
    let workletStartedAt = 0;

    const isPaused = () => resumeTimer !== null;

    const cancelResume = () => {
        if (resumeTimer) {
            clearTimeout(resumeTimer);
            resumeTimer = null;
        }
    };

    const disconnectNodes = () => {
        generation += 1;
        workletLoading = undefined;
        sourceNode?.disconnect();
        workletHandle?.node.disconnect();
        destinationNode?.disconnect();
        sourceNode = undefined;
        destinationNode = undefined;
    };

    const teardown = () => {
        disconnectNodes();
        workletHandle?.dispose();
        workletHandle = undefined;
    };

    const reportSlowFrames = ({ slowFrames, frames, windows, medianLoad, p95Load, maxLoad }: LoadReport) => {
        const slowFrameRatio = frames > 0 ? slowFrames / frames : 0;

        const context = {
            slowFrames,
            frames,
            slowFrameRatio: Number(slowFrameRatio.toFixed(3)),
            windows,
            medianLoad: Number(medianLoad.toFixed(3)),
            p95Load: Number(p95Load.toFixed(3)),
            maxLoad: Number(maxLoad.toFixed(3)),
            hardwareConcurrency: navigator.hardwareConcurrency,
            deepFilterNetSlowFramesPercent: Math.floor(slowFrameRatio * 10) * 10,
        };

        if (slowFrameRatio < SLOW_FRAME_RATIO_TO_REPORT) {
            meetingLogger.info('DeepFilterNet noise suppression performance', context);
            return;
        }

        reportError('DeepFilterNet noise suppression had slow frames', {
            level: 'warning',
            tags: {
                ...REPORT_TAGS,
                deepFilterNetSeverity: 'slow-frames',
                deepFilterNetSlowFramesPercent: context.deepFilterNetSlowFramesPercent,
            },
            context,
        });
    };

    const reportOverload = async (
        label: string,
        audioContext: AudioContext,
        overloadContext: { overloadCount: number; load: number; secondsSinceStart: number }
    ) => {
        const context = {
            ...overloadContext,
            ...(await getDevicePerformanceContext(audioContext)),
        };

        reportError(label, {
            level: 'warning',
            tags: { ...REPORT_TAGS, deepFilterNetSeverity: 'overload' },
            fingerprint: [label, String(overloadContext.overloadCount)],
            context,
        });
    };

    const bypassWorklet = (worklet: DeepFilterNetAudioWorkletHandle) => {
        sourceNode?.disconnect();
        worklet.dispose();
        workletHandle = undefined;
        if (sourceNode && destinationNode) {
            sourceNode.connect(destinationNode);
        }
    };

    const handleFailure = (failedWorklet: DeepFilterNetAudioWorkletHandle, error: unknown) => {
        if (failedWorklet !== workletHandle) {
            return;
        }

        cancelResume();
        bypassWorklet(failedWorklet);
        reportError('DeepFilterNet noise suppression failed', {
            level: 'warning',
            tags: { ...REPORT_TAGS, deepFilterNetSeverity: 'failure' },
            context: {
                error: getErrorMessage(error),
                secondsSinceStart: Math.round((performance.now() - workletStartedAt) / 1000),
            },
        });
        onFailed?.();
    };

    const createAndWireWorkletUnlessSuperseded = async (
        audioContext: AudioContext,
        onOverload: WorkletOverloadHandler
    ) => {
        const startedGeneration = generation;
        const createdWorklet = await createDeepFilterNetAudioWorklet(audioContext, {
            bypassUntilReady: true,
            speechAttenuationDb: SPEECH_ATTENUATION_DB,
            pauseAttenuationDb: PAUSE_ATTENUATION_DB,
            onOverload: (load) => onOverload(createdWorklet, audioContext, load),
            onLoadReport: reportSlowFrames,
        });

        if (generation !== startedGeneration) {
            createdWorklet.dispose();
            return;
        }

        // Before the listeners: a `ready` that already rejected calls handleFailure in the next microtask,
        // which only acts on the current worklet.
        workletHandle = createdWorklet;
        workletStartedAt = performance.now();
        if (isPaused()) {
            createdWorklet.pause();
        }
        if (sourceNode && destinationNode) {
            sourceNode.disconnect();
            sourceNode.connect(createdWorklet.node).connect(destinationNode);
        }

        // The library stops listening for worklet errors once `ready` settles; a later failure passes the raw
        // microphone through, or silence on `processorerror`.
        createdWorklet.ready.catch((error: unknown) => handleFailure(createdWorklet, error));
        createdWorklet.node.addEventListener('processorerror', () =>
            handleFailure(createdWorklet, new Error('DeepFilterNet worklet processor error'))
        );
        createdWorklet.node.port.addEventListener('message', (event: MessageEvent) => {
            if (event.data?.type === 'error') {
                handleFailure(createdWorklet, new Error(event.data.message));
            }
        });
    };

    const startWorklet = async (audioContext: AudioContext, onOverload: WorkletOverloadHandler) => {
        const startGeneration = generation;

        try {
            await createAndWireWorkletUnlessSuperseded(audioContext, onOverload);
        } catch (error) {
            if (generation !== startGeneration) {
                return;
            }

            const label =
                overloadCount > 0
                    ? 'DeepFilterNet noise suppression could not restart after overload'
                    : 'DeepFilterNet noise suppression could not start';
            reportError(label, {
                level: 'warning',
                tags: { ...REPORT_TAGS, deepFilterNetSeverity: 'failure' },
                context: { overloadCount, error: getErrorMessage(error) },
            });
            onFailed?.();
        }
    };

    const handleOverload: WorkletOverloadHandler = (overloadedWorklet, audioContext, load) => {
        if (overloadedWorklet !== workletHandle) {
            return;
        }

        overloadCount += 1;
        const pauseDurationMs = OVERLOAD_PAUSE_DURATIONS_MS.at(overloadCount - 1);
        const overloadContext = {
            overloadCount,
            load: Number(load.toFixed(3)),
            secondsSinceStart: Math.round((performance.now() - workletStartedAt) / 1000),
        };

        if (pauseDurationMs === undefined) {
            onDisabledForPerformance?.();
            void reportOverload(
                'DeepFilterNet noise suppression disabled after repeated overloads',
                audioContext,
                overloadContext
            );
            return;
        }

        overloadedWorklet.pause();
        resumeTimer = setTimeout(() => {
            resumeTimer = null;
            workletStartedAt = performance.now();
            workletHandle?.resume();
        }, pauseDurationMs);
        void reportOverload('DeepFilterNet noise suppression paused after overload', audioContext, overloadContext);
    };

    const processor: AudioTrackProcessor = {
        name: 'deepfilternet-noise-suppression',
        processedTrack: undefined,

        whenReady: async () => {
            await workletLoading;
            await workletHandle?.ready;
        },

        detach: () => {
            disconnectNodes();
            processor.processedTrack = undefined;
        },

        // Loads the model in the background, sending the microphone straight to the processed track meanwhile:
        // LiveKit holds the track's lock until init resolves, and a cold model download takes seconds.
        async init({ audioContext, track }) {
            if (!audioContext) {
                throw new Error('Cannot initialize DeepFilterNet processor without an AudioContext');
            }

            const canReuseWorklet = !!workletHandle && currentAudioContext === audioContext;

            if (canReuseWorklet) {
                disconnectNodes();
            } else {
                teardown();
            }

            currentAudioContext = audioContext;
            sourceNode = audioContext.createMediaStreamSource(new MediaStream([track]));
            destinationNode = audioContext.createMediaStreamDestination();
            processor.processedTrack = destinationNode.stream.getAudioTracks()[0];

            if (workletHandle) {
                sourceNode.connect(workletHandle.node).connect(destinationNode);
                workletStartedAt = performance.now();
            } else {
                sourceNode.connect(destinationNode);
                workletLoading = startWorklet(audioContext, handleOverload);
            }
        },

        async restart(opts) {
            const audioContext =
                opts.audioContext?.sampleRate === DEEPFILTERNET_SAMPLE_RATE ? opts.audioContext : currentAudioContext;

            if (!audioContext) {
                throw new Error('Cannot restart DeepFilterNet processor without an AudioContext');
            }

            await processor.init({ ...opts, audioContext });
        },

        async destroy() {
            teardown();
            cancelResume();
            overloadCount = 0;
            processor.processedTrack = undefined;
        },
    };

    return processor;
};
