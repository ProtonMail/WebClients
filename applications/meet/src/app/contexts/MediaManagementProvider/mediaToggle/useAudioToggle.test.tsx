import { act, renderHook } from '@testing-library/react';
import { Track } from 'livekit-client';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
    selectActiveMicrophoneId,
    selectInitialAudioState,
    selectMicrophoneState,
    selectMicrophones,
} from '@proton/meet/store/slices/deviceManagementSlice/selectors';

import type { AudioTrackProcessor, CreateProcessorOptions } from '../../../processors/noise-cancellation/types';
import { useAudioToggle } from './useAudioToggle';

const livekitReact = vi.hoisted(() => ({
    useLocalParticipant: vi.fn(),
    useRoomContext: vi.fn(),
}));
vi.mock('@livekit/components-react', () => livekitReact);

const errorReporting = vi.hoisted(() => ({ reportMeetError: vi.fn() }));
vi.mock('@proton/meet/hooks/useMeetErrorReporting', () => ({
    useMeetErrorReporting: () => errorReporting,
}));

const notifications = vi.hoisted(() => ({ createNotification: vi.fn() }));
vi.mock('@proton/app-context/useNotifications', () => ({
    useNotifications: () => notifications,
}));

const storeMocks = vi.hoisted(() => ({
    useMeetSelector: vi.fn((_selector: unknown): unknown => undefined),
    useMeetStore: () => ({ getState: () => ({}) }),
}));
vi.mock('@proton/meet/store/hooks', () => storeMocks);

const noiseCancellationModel = vi.hoisted(() => ({
    id: 'krisp',
    isNative: false,
    createProcessor: (_options?: CreateProcessorOptions): AudioTrackProcessor | null => null,
}));
vi.mock('../../../processors/noise-cancellation/useNoiseCancellationModel', () => ({
    useNoiseCancellationModel: () => noiseCancellationModel,
}));

const deviceTrack = vi.hoisted(() => ({
    waitForPendingDeviceTrack: vi.fn((): Promise<boolean> => Promise.resolve(false)),
}));
vi.mock('../../../utils/enableDeviceTrack', () => deviceTrack);

const flags = vi.hoisted(() => ({ MeetDisableBuiltInBrowserNoiseCancellation: true }));
vi.mock('@proton/unleash/useFlag', () => ({
    useFlag: (name: keyof typeof flags) => flags[name],
}));

vi.mock('../../../processors/noise-cancellation/useIsNoiseCancellationDisabledByDefault', () => ({
    useIsNoiseCancellationDisabledByDefault: () => false,
}));

const BUILT_IN_MICROPHONE = {
    deviceId: 'built-in',
    groupId: 'built-in-group',
    kind: 'audioinput',
    label: 'MacBook Pro Microphone',
};
const HEADSET_MICROPHONE_ID = 'headset';

const NOISE_FILTER_PROCESSOR = { name: 'livekit-noise-filter' };

const createOverconstrainedError = () => new DOMException('', 'OverconstrainedError');

const createMicrophoneTrack = ({
    captureTrackState,
    sentTrackState,
    processor,
    unmute = () => Promise.resolve(),
}: {
    captureTrackState: MediaStreamTrackState;
    sentTrackState: MediaStreamTrackState;
    processor?: typeof NOISE_FILTER_PROCESSOR;
    unmute?: () => Promise<void>;
}) => {
    const captureTrack = { readyState: captureTrackState };

    return {
        mediaStream: { getAudioTracks: () => [captureTrack] },
        mediaStreamTrack: {
            readyState: sentTrackState,
            getSettings: () => ({ echoCancellation: true }),
            addEventListener: vi.fn(),
            removeEventListener: vi.fn(),
        },
        getProcessor: () => processor,
        unmute: vi.fn(unmute),
        mute: vi.fn().mockResolvedValue(undefined),
    };
};

type MicrophoneTrack = ReturnType<typeof createMicrophoneTrack>;

/**
 * Runs setProcessor and stopProcessor one after the other, like LiveKit's track change lock, and stops the
 * current processor before starting a new one.
 */
const createTrackTakingProcessors = () => {
    let lock = Promise.resolve();
    const runLocked = (step: () => Promise<void>) => {
        const run = lock.then(step);
        lock = run.catch(() => undefined);
        return run;
    };
    let processor: AudioTrackProcessor | undefined;

    return {
        ...createMicrophoneTrack({ captureTrackState: 'live', sentTrackState: 'live' }),
        id: 'microphone track',
        getProcessor: () => processor,
        setAudioContext: vi.fn((_audioContext: AudioContext | undefined) => Promise.resolve()),
        setProcessor: vi.fn((newProcessor: AudioTrackProcessor) =>
            runLocked(async () => {
                await processor?.destroy();
                processor = undefined;
                await newProcessor.init({ kind: Track.Kind.Audio } as Parameters<AudioTrackProcessor['init']>[0]);
                processor = newProcessor;
            })
        ),
        stopProcessor: vi.fn(() =>
            runLocked(async () => {
                await processor?.destroy();
                processor = undefined;
            })
        ),
    };
};

const createSlowProcessor = () => {
    const initialized = Promise.withResolvers<void>();
    const processor = {
        name: 'slow noise filter',
        processedTrack: undefined,
        init: vi.fn(() => initialized.promise),
        restart: vi.fn(() => Promise.resolve()),
        destroy: vi.fn(() => Promise.resolve()),
    } satisfies AudioTrackProcessor;
    let options: CreateProcessorOptions | undefined;
    noiseCancellationModel.createProcessor = (createOptions) => {
        options = createOptions;
        return processor;
    };

    return {
        processor,
        finishInit: () => initialized.resolve(),
        failInit: (error: Error) => initialized.reject(error),
        reportFailure: () => options?.onFailed?.(),
    };
};

type AudioPublication = {
    kind: Track.Kind;
    source: Track.Source;
    isMuted: boolean;
    audioTrack: MicrophoneTrack | ReturnType<typeof createTrackTakingProcessors>;
};

const setup = ({
    track,
    activeMicrophoneId,
    isMicrophoneEnabled = false,
    screenShareAudioTrack,
    isScreenShareAudioPublishedFirst = false,
    isScreenShareAudioMuted = false,
    audioContext = {} as AudioContext,
}: {
    track: MicrophoneTrack | ReturnType<typeof createTrackTakingProcessors>;
    activeMicrophoneId: string;
    isMicrophoneEnabled?: boolean;
    screenShareAudioTrack?: MicrophoneTrack;
    isScreenShareAudioPublishedFirst?: boolean;
    isScreenShareAudioMuted?: boolean;
    audioContext?: AudioContext;
}) => {
    storeMocks.useMeetSelector.mockImplementation((selector: unknown) => {
        switch (selector) {
            case selectActiveMicrophoneId:
                return activeMicrophoneId;
            case selectInitialAudioState:
                return false;
            case selectMicrophones:
                return [BUILT_IN_MICROPHONE];
            case selectMicrophoneState:
                return { systemDefault: BUILT_IN_MICROPHONE };
            default:
                return undefined;
        }
    });

    Object.defineProperty(navigator, 'mediaDevices', {
        configurable: true,
        value: {
            enumerateDevices: () => Promise.resolve([BUILT_IN_MICROPHONE]),
            addEventListener: vi.fn(),
            removeEventListener: vi.fn(),
        },
    });

    const microphoneEntry: [string, AudioPublication] = [
        'microphone',
        { kind: Track.Kind.Audio, source: Track.Source.Microphone, isMuted: !isMicrophoneEnabled, audioTrack: track },
    ];
    const screenShareAudioEntries: [string, AudioPublication][] = screenShareAudioTrack
        ? [
              [
                  'screen_share_audio',
                  {
                      kind: Track.Kind.Audio,
                      source: Track.Source.ScreenShareAudio,
                      isMuted: isScreenShareAudioMuted,
                      audioTrack: screenShareAudioTrack,
                  },
              ],
          ]
        : [];
    const publications = new Map(
        isScreenShareAudioPublishedFirst
            ? [...screenShareAudioEntries, microphoneEntry]
            : [microphoneEntry, ...screenShareAudioEntries]
    );

    const unmuteExistingOrPublishNew = async (enabled: boolean) => {
        const publication = publications.get('microphone');

        if (publication) {
            if (enabled) {
                await publication.audioTrack.unmute();
            }
            return;
        }

        if (enabled) {
            publications.set('microphone', {
                kind: Track.Kind.Audio,
                source: Track.Source.Microphone,
                isMuted: false,
                audioTrack: createMicrophoneTrack({ captureTrackState: 'live', sentTrackState: 'live' }),
            });
        }
    };

    const localParticipant = {
        audioTrackPublications: publications,
        setMicrophoneEnabled: vi.fn(unmuteExistingOrPublishNew),
        unpublishTrack: vi.fn(async () => {
            publications.delete('microphone');
        }),
    };

    livekitReact.useRoomContext.mockReturnValue({ localParticipant });
    livekitReact.useLocalParticipant.mockReturnValue({ isMicrophoneEnabled, localParticipant });

    const switchActiveDevice = vi.fn().mockResolvedValue(undefined);
    const meetAudioContext = { audioContext, setSinkId: vi.fn(), cleanup: vi.fn() };

    const { result, rerender } = renderHook(() => useAudioToggle(switchActiveDevice, meetAudioContext));

    return { result, rerender, localParticipant, publications };
};

describe('useAudioToggle — the join still starting the microphone', () => {
    afterEach(() => {
        vi.clearAllMocks();
    });

    it('acts on the track the join publishes instead of opening a second one', async () => {
        const joinTrack = createMicrophoneTrack({ captureTrackState: 'live', sentTrackState: 'live' });
        const { result, localParticipant, publications } = setup({
            track: joinTrack,
            activeMicrophoneId: BUILT_IN_MICROPHONE.deviceId,
        });
        const publication = publications.get('microphone')!;
        publications.delete('microphone');
        let publishJoinTrack = () => {};
        deviceTrack.waitForPendingDeviceTrack.mockReturnValueOnce(
            new Promise<boolean>((resolve) => {
                publishJoinTrack = () => {
                    publications.set('microphone', publication);
                    resolve(false);
                };
            })
        );

        let toggleResult: boolean | undefined;
        await act(async () => {
            const toggling = result.current.toggleAudio({
                isEnabled: true,
                audioDeviceId: BUILT_IN_MICROPHONE.deviceId,
                preserveCache: true,
            });
            publishJoinTrack();
            toggleResult = await toggling;
        });

        expect(deviceTrack.waitForPendingDeviceTrack).toHaveBeenCalledWith(localParticipant, Track.Source.Microphone);
        expect(toggleResult).toBe(true);
        expect(publications.size).toBe(1);
        expect(publications.get('microphone')?.audioTrack).toBe(joinTrack);
        expect(joinTrack.unmute).toHaveBeenCalled();
    });

    it('does not open the microphone again once the join stopped it because the user left', async () => {
        const { result, localParticipant, publications } = setup({
            track: createMicrophoneTrack({ captureTrackState: 'live', sentTrackState: 'live' }),
            activeMicrophoneId: BUILT_IN_MICROPHONE.deviceId,
        });
        publications.delete('microphone');
        deviceTrack.waitForPendingDeviceTrack.mockResolvedValueOnce(true);

        let toggleResult: boolean | undefined;
        await act(async () => {
            toggleResult = await result.current.toggleAudio({
                isEnabled: true,
                audioDeviceId: BUILT_IN_MICROPHONE.deviceId,
                preserveCache: true,
            });
        });

        expect(toggleResult).toBe(false);
        expect(localParticipant.setMicrophoneEnabled).not.toHaveBeenCalled();
    });
});

describe('useAudioToggle — microphone unplugged while muted', () => {
    afterEach(() => {
        vi.clearAllMocks();
    });

    it('recreates the microphone on the remaining device when the capture track ended behind a noise filter', async () => {
        const deadTrack = createMicrophoneTrack({
            captureTrackState: 'ended',
            sentTrackState: 'live',
            processor: NOISE_FILTER_PROCESSOR,
            unmute: () => Promise.reject(createOverconstrainedError()),
        });
        const { result, localParticipant } = setup({ track: deadTrack, activeMicrophoneId: HEADSET_MICROPHONE_ID });

        let toggleResult: boolean | undefined;
        await act(async () => {
            toggleResult = await result.current.toggleAudio({
                isEnabled: true,
                audioDeviceId: HEADSET_MICROPHONE_ID,
                preserveCache: true,
            });
        });

        expect(toggleResult).toBe(true);
        expect(localParticipant.unpublishTrack).toHaveBeenCalledWith(deadTrack, true);
        expect(localParticipant.setMicrophoneEnabled).toHaveBeenCalledWith(
            true,
            expect.objectContaining({ deviceId: { exact: BUILT_IN_MICROPHONE.deviceId } }),
            expect.anything()
        );
        expect(deadTrack.unmute).not.toHaveBeenCalled();
    });

    it('keeps the published track when the capture track is still live', async () => {
        const liveTrack = createMicrophoneTrack({
            captureTrackState: 'live',
            sentTrackState: 'live',
            processor: NOISE_FILTER_PROCESSOR,
        });
        const { result, localParticipant } = setup({
            track: liveTrack,
            activeMicrophoneId: BUILT_IN_MICROPHONE.deviceId,
        });

        let toggleResult: boolean | undefined;
        await act(async () => {
            toggleResult = await result.current.toggleAudio({
                isEnabled: true,
                audioDeviceId: BUILT_IN_MICROPHONE.deviceId,
                preserveCache: true,
            });
        });

        expect(toggleResult).toBe(true);
        expect(liveTrack.unmute).toHaveBeenCalled();
        expect(localParticipant.unpublishTrack).not.toHaveBeenCalled();
    });

    it('reports the failed step and the track state when switching to a device that is gone', async () => {
        const trackWithStaleDevice = createMicrophoneTrack({
            captureTrackState: 'live',
            sentTrackState: 'live',
            unmute: () => Promise.reject(createOverconstrainedError()),
        });
        const { result } = setup({ track: trackWithStaleDevice, activeMicrophoneId: HEADSET_MICROPHONE_ID });

        let toggleResult: boolean | undefined;
        await act(async () => {
            toggleResult = await result.current.toggleAudio({
                isEnabled: false,
                audioDeviceId: BUILT_IN_MICROPHONE.deviceId,
                preserveCache: true,
            });
        });

        expect(toggleResult).toBe(false);
        expect(errorReporting.reportMeetError).toHaveBeenCalledWith('Failed to toggle audio', {
            context: { error: expect.objectContaining({ name: 'OverconstrainedError' }) },
            tags: {
                isEnabled: false,
                failedStep: 'recreate-enable-microphone-relaxed',
                isTrackEnded: false,
                hasTrackProcessor: false,
            },
        });
    });
});

describe('useAudioToggle — sharing the screen with audio', () => {
    afterEach(() => {
        vi.clearAllMocks();
    });

    it('mutes the recreated microphone and not the screen share audio', async () => {
        const screenShareAudioTrack = createMicrophoneTrack({ captureTrackState: 'live', sentTrackState: 'live' });
        const { result, publications } = setup({
            track: createMicrophoneTrack({ captureTrackState: 'ended', sentTrackState: 'live' }),
            activeMicrophoneId: HEADSET_MICROPHONE_ID,
            screenShareAudioTrack,
        });

        await act(async () => {
            await result.current.toggleAudio({
                isEnabled: false,
                audioDeviceId: BUILT_IN_MICROPHONE.deviceId,
                preserveCache: true,
            });
        });

        expect(publications.get('microphone')?.audioTrack.mute).toHaveBeenCalled();
        expect(screenShareAudioTrack.mute).not.toHaveBeenCalled();
    });

    it('reports the audio as enabled when the microphone is unmuted and a muted screen share audio was published first', () => {
        const { result } = setup({
            track: createMicrophoneTrack({ captureTrackState: 'live', sentTrackState: 'live' }),
            activeMicrophoneId: BUILT_IN_MICROPHONE.deviceId,
            isMicrophoneEnabled: true,
            screenShareAudioTrack: createMicrophoneTrack({ captureTrackState: 'live', sentTrackState: 'live' }),
            isScreenShareAudioPublishedFirst: true,
            isScreenShareAudioMuted: true,
        });

        expect(result.current.isAudioEnabled).toBe(true);
    });
});

describe('useAudioToggle — the browser noise suppression on the microphone', () => {
    afterEach(() => {
        vi.clearAllMocks();
        noiseCancellationModel.isNative = false;
        flags.MeetDisableBuiltInBrowserNoiseCancellation = true;
        localStorage.clear();
    });

    it.each([
        { flag: true, isNative: false, noiseCancellation: 'on', expected: false },
        { flag: true, isNative: false, noiseCancellation: 'off', expected: false },
        { flag: true, isNative: true, noiseCancellation: 'on', expected: true },
        { flag: true, isNative: true, noiseCancellation: 'off', expected: true },
        { flag: false, isNative: false, noiseCancellation: 'on', expected: true },
        { flag: false, isNative: true, noiseCancellation: 'off', expected: true },
    ])(
        'is $expected on the first open with the flag $flag for a model with isNative $isNative and noise cancellation $noiseCancellation',
        async ({ flag, isNative, noiseCancellation, expected }) => {
            flags.MeetDisableBuiltInBrowserNoiseCancellation = flag;
            noiseCancellationModel.isNative = isNative;
            const { result } = setup({
                track: createMicrophoneTrack({ captureTrackState: 'live', sentTrackState: 'live' }),
                activeMicrophoneId: BUILT_IN_MICROPHONE.deviceId,
            });

            if (noiseCancellation === 'off') {
                await act(async () => {
                    await result.current.toggleNoiseFilter();
                });
            }

            expect(result.current.initialMicrophoneNoiseSuppression).toBe(expected);
        }
    );
});

describe('useAudioToggle — attaching the noise filter', () => {
    const FAILURE_NOTIFICATION = expect.objectContaining({ key: 'noise-cancellation-failed', type: 'warning' });

    const setupUnmutedMicrophone = async (audioContext?: AudioContext) => {
        const track = createTrackTakingProcessors();
        const view = setup({
            track,
            activeMicrophoneId: BUILT_IN_MICROPHONE.deviceId,
            isMicrophoneEnabled: true,
            audioContext,
        });
        await act(async () => {
            await view.result.current.toggleNoiseFilter();
        });
        expect(view.result.current.noiseFilter).toBe(false);
        return { ...view, track };
    };

    const startTurningNoiseFilterOn = (result: Awaited<ReturnType<typeof setupUnmutedMicrophone>>['result']) => {
        let turningOn: Promise<void> = Promise.resolve();
        act(() => {
            turningOn = result.current.toggleNoiseFilter();
        });
        return turningOn;
    };

    beforeEach(() => {
        vi.useFakeTimers();
        localStorage.clear();
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.clearAllMocks();
        noiseCancellationModel.createProcessor = () => null;
    });

    it('keeps a processor that takes longer than 3 s to start attached, without telling the user anything', async () => {
        const { result, track } = await setupUnmutedMicrophone();
        track.stopProcessor.mockClear();
        const { processor, finishInit } = createSlowProcessor();

        const turningOn = startTurningNoiseFilterOn(result);
        await act(async () => {
            await vi.advanceTimersByTimeAsync(10_000);
            finishInit();
            await turningOn;
        });

        expect(track.getProcessor()).toBe(processor);
        expect(track.setAudioContext).not.toHaveBeenCalledWith(undefined);
        expect(track.stopProcessor).not.toHaveBeenCalled();
        expect(result.current.noiseFilter).toBe(true);
        expect(notifications.createNotification).not.toHaveBeenCalled();
    });

    it('stops the processor once it attaches when noise cancellation is turned off while it starts', async () => {
        const { result, track } = await setupUnmutedMicrophone();
        const { processor, finishInit } = createSlowProcessor();

        const turningOn = startTurningNoiseFilterOn(result);
        await act(async () => {
            const turningOff = result.current.toggleNoiseFilter();
            finishInit();
            await turningOn;
            await turningOff;
        });

        expect(result.current.noiseFilter).toBe(false);
        expect(processor.destroy).toHaveBeenCalledTimes(1);
        expect(track.getProcessor()).toBeUndefined();
    });

    it('never attaches the processor when noise cancellation is turned off while the audio context resumes', async () => {
        const resumed = Promise.withResolvers<void>();
        const suspendedContext = {
            state: 'suspended',
            resume: vi.fn(() => resumed.promise),
        } as unknown as AudioContext;
        const { result, track } = await setupUnmutedMicrophone(suspendedContext);
        const { processor, finishInit } = createSlowProcessor();

        const turningOn = startTurningNoiseFilterOn(result);
        await act(async () => {
            const turningOff = result.current.toggleNoiseFilter();
            resumed.resolve();
            finishInit();
            await turningOn;
            await turningOff;
        });

        expect(suspendedContext.resume).toHaveBeenCalled();
        expect(result.current.noiseFilter).toBe(false);
        expect(track.setProcessor).not.toHaveBeenCalledWith(processor);
        expect(track.getProcessor()).toBeUndefined();
    });

    it('keeps the second processor attached when noise cancellation is turned off and back on while the first one starts', async () => {
        const { result, track } = await setupUnmutedMicrophone();
        const first = createSlowProcessor();
        const turningOn = startTurningNoiseFilterOn(result);
        const turningOff = startTurningNoiseFilterOn(result);
        const second = createSlowProcessor();
        const turningOnAgain = startTurningNoiseFilterOn(result);

        await act(async () => {
            first.finishInit();
            second.finishInit();
            await Promise.all([turningOn, turningOff, turningOnAgain]);
        });

        expect(result.current.noiseFilter).toBe(true);
        expect(track.getProcessor()).toBe(second.processor);
        expect(first.processor.destroy).toHaveBeenCalledTimes(1);
        expect(second.processor.destroy).not.toHaveBeenCalled();
        expect(notifications.createNotification).not.toHaveBeenCalled();
    });

    it('stops the second processor when noise cancellation is turned off again after it attached', async () => {
        const { result, track } = await setupUnmutedMicrophone();
        const first = createSlowProcessor();
        const turningOn = startTurningNoiseFilterOn(result);
        const turningOff = startTurningNoiseFilterOn(result);
        const second = createSlowProcessor();
        const turningOnAgain = startTurningNoiseFilterOn(result);
        await act(async () => {
            first.finishInit();
            second.finishInit();
            await Promise.all([turningOn, turningOff, turningOnAgain]);
        });

        await act(async () => {
            await result.current.toggleNoiseFilter();
        });

        expect(result.current.noiseFilter).toBe(false);
        expect(second.processor.destroy).toHaveBeenCalledTimes(1);
        expect(track.getProcessor()).toBeUndefined();
    });

    it('finishes turning noise cancellation off when the processor does not finish starting, and stops it once it does', async () => {
        const { result, track } = await setupUnmutedMicrophone();
        const { processor, finishInit } = createSlowProcessor();
        const turningOn = startTurningNoiseFilterOn(result);

        let turnedOff = false;
        await act(async () => {
            void result.current.toggleNoiseFilter().then(() => {
                turnedOff = true;
            });
            await vi.advanceTimersByTimeAsync(10_000);
        });
        expect(turnedOff).toBe(true);
        expect(result.current.noiseFilter).toBe(false);

        await act(async () => {
            finishInit();
            await turningOn;
        });
        expect(processor.destroy).toHaveBeenCalledTimes(1);
        expect(track.getProcessor()).toBeUndefined();
    });

    it('shows the failure notification at once when the processor fails while it is still starting', async () => {
        const { result } = await setupUnmutedMicrophone();
        const { reportFailure } = createSlowProcessor();
        void startTurningNoiseFilterOn(result);

        await act(async () => {
            reportFailure();
            await vi.advanceTimersByTimeAsync(0);
        });

        expect(result.current.noiseFilter).toBe(false);
        expect(notifications.createNotification).toHaveBeenCalledWith(FAILURE_NOTIFICATION);
    });

    it('keeps noise cancellation on without a notification when the attach fails because the track ended', async () => {
        const { result, track } = await setupUnmutedMicrophone();
        const { failInit } = createSlowProcessor();

        const turningOn = startTurningNoiseFilterOn(result);
        await act(async () => {
            track.mediaStreamTrack.readyState = 'ended';
            failInit(new Error('track ended'));
            await turningOn;
        });

        expect(result.current.noiseFilter).toBe(true);
        expect(notifications.createNotification).not.toHaveBeenCalled();
    });

    it('stops a processor still attaching when noise cancellation is turned off after muting', async () => {
        const { result, rerender, track, localParticipant } = await setupUnmutedMicrophone();
        const { processor, finishInit } = createSlowProcessor();
        const turningOn = startTurningNoiseFilterOn(result);
        livekitReact.useLocalParticipant.mockReturnValue({ isMicrophoneEnabled: false, localParticipant });
        rerender();

        await act(async () => {
            const turningOff = result.current.toggleNoiseFilter();
            finishInit();
            await turningOn;
            await turningOff;
        });

        expect(result.current.noiseFilter).toBe(false);
        expect(processor.destroy).toHaveBeenCalledTimes(1);
        expect(track.getProcessor()).toBeUndefined();
    });

    it('reports it and turns noise cancellation off with a notification when the processor cannot start', async () => {
        const { result, track } = await setupUnmutedMicrophone();
        const { failInit } = createSlowProcessor();

        const turningOn = startTurningNoiseFilterOn(result);
        await act(async () => {
            failInit(new Error('model download failed'));
            await turningOn;
        });

        expect(result.current.noiseFilter).toBe(false);
        expect(track.getProcessor()).toBeUndefined();
        expect(track.setAudioContext).not.toHaveBeenCalledWith(undefined);
        expect(notifications.createNotification).toHaveBeenCalledTimes(1);
        expect(notifications.createNotification).toHaveBeenCalledWith(FAILURE_NOTIFICATION);
        expect(errorReporting.reportMeetError).toHaveBeenCalledWith('Noise cancellation could not be attached', {
            level: 'warning',
            tags: { feature: 'noise-cancellation', noiseCancellationModel: 'krisp' },
            context: { error: 'Error: model download failed' },
        });
    });

    it('stops the processor and turns noise cancellation off with a notification when the attached processor fails', async () => {
        const { result, track } = await setupUnmutedMicrophone();
        const { processor, finishInit, reportFailure } = createSlowProcessor();

        const turningOn = startTurningNoiseFilterOn(result);
        await act(async () => {
            finishInit();
            await turningOn;
        });
        await act(async () => {
            reportFailure();
            await vi.advanceTimersByTimeAsync(0);
        });

        expect(result.current.noiseFilter).toBe(false);
        expect(processor.destroy).toHaveBeenCalledTimes(1);
        expect(track.getProcessor()).toBeUndefined();
        expect(notifications.createNotification).toHaveBeenCalledTimes(1);
        expect(notifications.createNotification).toHaveBeenCalledWith(FAILURE_NOTIFICATION);
    });
});
