import { act, renderHook } from '@testing-library/react';
import { ConnectionState, type Room } from 'livekit-client';
import { type Mock, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { setAudioPlaybackStatus } from '@proton/meet/store/slices/deviceManagementSlice';
import { TelemetryMeetActionsEvents } from '@proton/meet/telemetry/meetTelemetry';
import { wait } from '@proton/shared/lib/helpers/promise';

import { useAudioContextOutput } from './useAudioContextOutput';

const telemetryMocks = vi.hoisted(() => ({ sendMeetActionsEvent: vi.fn() }));
vi.mock('@proton/meet/telemetry/meetTelemetry', async (importOriginal) => ({
    ...(await importOriginal<Record<string, unknown>>()),
    sendMeetActionsEvent: telemetryMocks.sendMeetActionsEvent,
}));

const storeMocks = vi.hoisted(() => ({
    useMeetSelector: vi.fn((_selector: unknown): unknown => undefined),
    useMeetDispatch: vi.fn(),
}));
vi.mock('@proton/meet/store/hooks', () => storeMocks);

const browserMocks = vi.hoisted(() => ({ supportsSetSinkId: vi.fn(() => true) }));
vi.mock('../../../utils/browser', () => browserMocks);

const browserHelpersMocks = vi.hoisted(() => ({ isFirefox: vi.fn() }));
vi.mock('@proton/shared/lib/helpers/browser', async (importOriginal) => ({
    ...(await importOriginal<Record<string, unknown>>()),
    isFirefox: browserHelpersMocks.isFirefox,
}));

const unleashMocks = vi.hoisted(() => ({ useFlag: vi.fn() }));
vi.mock('@proton/unleash/useFlag', () => unleashMocks);

type ContextState = 'suspended' | 'running' | 'closed' | 'interrupted';

const SAMPLE_RATE = 48_000;

const SWITCH_RESOLVES_AFTER_MS = 25;

const RUNNING_AFTER_SINK_CHANGE_MS = 30;

// LiveKit's startAudio() races resume() against this sleep, so a resume that never settles does not block it
const LIVEKIT_RESUME_RACE_MS = 200;

const SLOWEST_MEASURED_WAKE_UP_MS = 1_360;

// Chrome on macOS sometimes advances the clock by exactly 256 frames per second after an output change
const MAC_CRAWL_FRAMES_PER_SECOND = 256;

const STALLED_AFTER_OUTPUT_CHANGE = 'Audio context clock stalled after an output change';

const FROZE_WHILE_RUNNING = 'Audio context clock froze while running';

const RECOVERED_AFTER_BEING_FROZEN = 'Audio context clock recovered after being frozen';

/**
 * Reproduces how Chromium's AudioContext behaved on Edge 158 (Windows 11) and Chrome (macOS) when we
 * measured it on real devices. These specs keep passing if a browser changes one of these behaviors,
 * so they have to be measured again on real devices from time to time.
 */
const createBrowserAudioContext = ({
    sinkId,
    wakeUpMsByDevice,
}: {
    sinkId: string;
    wakeUpMsByDevice: Record<string, number>;
}) => {
    const listeners = new Map<string, Set<() => void>>();
    let state: ContextState = 'running';
    let currentSinkId = sinkId;
    let clockSeconds = 0;
    let clockSyncedAtMs = Date.now();
    let stillUntilMs = 0;
    let isClockStopped = false;
    let isRevivedByRestart = true;
    let restartNudgeSeconds = 0;
    let crawlFramesPerSecond: number | undefined;
    let ignoresResumeUntilMs = 0;
    let isOutputLost = false;
    let switchesThisTick = 0;
    let switchesInFlight = 0;
    let runsAfterSwitches = false;

    const syncClock = () => {
        const nowMs = Date.now();
        const fromMs = Math.max(clockSyncedAtMs, stillUntilMs);

        if (state === 'running' && !isClockStopped && nowMs > fromMs) {
            const elapsedSeconds = (nowMs - fromMs) / 1_000;
            clockSeconds +=
                crawlFramesPerSecond === undefined
                    ? elapsedSeconds
                    : (elapsedSeconds * crawlFramesPerSecond) / SAMPLE_RATE;
        }

        clockSyncedAtMs = nowMs;
    };

    const emit = (type: string) => {
        listeners.get(type)?.forEach((listener) => listener());
    };

    const goTo = (nextState: ContextState) => {
        syncClock();
        state = nextState;
        emit('statechange');
    };

    const context = {
        get state() {
            return state;
        },
        get sinkId() {
            return currentSinkId;
        },
        sampleRate: SAMPLE_RATE,
        get currentTime() {
            syncClock();
            return clockSeconds;
        },
        addEventListener: (type: string, listener: () => void) => {
            const forType = listeners.get(type) ?? new Set<() => void>();
            forType.add(listener);
            listeners.set(type, forType);
        },
        removeEventListener: (type: string, listener: () => void) => {
            listeners.get(type)?.delete(listener);
        },
        suspend: vi.fn(async () => {
            goTo('suspended');
        }),
        resume: vi.fn(async () => {
            // While the OS is still settling a lost device, resume() neither settles nor resumes. On Edge a
            // resume() 1.7 s after the loss stayed pending, and only a later one brought the context back.
            if (Date.now() < ignoresResumeUntilMs) {
                return new Promise<void>(() => {});
            }

            if (state !== 'suspended') {
                return;
            }

            if (isClockStopped && isRevivedByRestart) {
                isClockStopped = false;
            } else if (isClockStopped) {
                clockSeconds += restartNudgeSeconds;
            }

            goTo('running');
        }),
        // Chromium suspends and resumes the context on every setSinkId, the same id included, and fires
        // sinkchange one task after the promise resolves, while the context is still suspended.
        setSinkId: vi.fn(async (deviceId: string) => {
            switchesThisTick++;
            if (switchesThisTick === 1) {
                setTimeout(() => {
                    switchesThisTick = 0;
                }, 0);
            }
            const isSecondSwitchInTick = switchesThisTick > 1;

            // After the device it renders to goes away, a switch does not bring the context back to running.
            // The browser resumes it on its own later (60 ms to 1.5 s on Edge), or never.
            if (switchesInFlight === 0) {
                runsAfterSwitches = state === 'running' && !isOutputLost;
            }
            switchesInFlight++;
            goTo('suspended');

            await wait(SWITCH_RESOLVES_AFTER_MS);

            currentSinkId = deviceId;
            // Two calls in the same tick (the current id, then another) leave the clock stopped while the
            // context reports running, until suspend() and resume() or another switch.
            isClockStopped = isSecondSwitchInTick;
            isRevivedByRestart = true;
            switchesInFlight--;

            const isLastSwitch = switchesInFlight === 0;
            // An output that sat idle can take over a second to wake up, with the clock still while the context
            // reports running (Intel laptop speakers on Windows: 0.9 to 1.36 s).
            const wakeUpMs = wakeUpMsByDevice[deviceId] ?? 0;

            setTimeout(() => {
                emit('sinkchange');

                if (!isLastSwitch || !runsAfterSwitches) {
                    return;
                }

                setTimeout(() => {
                    goTo('running');
                    stillUntilMs = Date.now() + wakeUpMs;
                }, RUNNING_AFTER_SINK_CHANGE_MS);
            }, 0);
        }),
        stopClockUntilRestart: () => {
            syncClock();
            isClockStopped = true;
            isRevivedByRestart = true;
        },
        stopClockForGood: ({ nudgeOnRestartSeconds = 0 } = {}) => {
            syncClock();
            isClockStopped = true;
            isRevivedByRestart = false;
            restartNudgeSeconds = nudgeOnRestartSeconds;
        },
        keepClockStillFor: (ms: number) => {
            syncClock();
            stillUntilMs = Date.now() + ms;
        },
        crawlClock: (framesPerSecond: number) => {
            syncClock();
            crawlFramesPerSecond = framesPerSecond;
        },
        // Chromium fires error and then suspends the context, and sinkId keeps the device that went away
        loseDevice: ({ ignoresResumeForMs }: { ignoresResumeForMs: number }) => {
            isOutputLost = true;
            ignoresResumeUntilMs = Date.now() + ignoresResumeForMs;
            emit('error');
            goTo('suspended');
        },
        resumeOnItsOwn: () => {
            isOutputLost = false;
            goTo('running');
        },
    };

    return context;
};

const setup = ({
    sinkId = 'headphones',
    activeAudioOutputId,
    wakeUpMsByDevice = {},
}: {
    sinkId?: string;
    activeAudioOutputId?: string;
    wakeUpMsByDevice?: Record<string, number>;
} = {}) => {
    const audioContext = createBrowserAudioContext({ sinkId, wakeUpMsByDevice });
    const mediaDevices = new EventTarget();
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: mediaDevices });

    const meetAudioContext = {
        audioContext: audioContext as unknown as AudioContext,
        setSinkId: vi.fn(async (deviceId: string) => {
            if (deviceId !== audioContext.sinkId) {
                await audioContext.setSinkId(deviceId);
            }
            return true;
        }),
        cleanup: vi.fn(),
    };

    const startAudio = vi.fn(async () => {
        if (audioContext.state === 'suspended') {
            await Promise.race([audioContext.resume(), wait(LIVEKIT_RESUME_RACE_MS)]);
        }
    });

    const switchActiveDevice = vi.fn(async (_kind: string, deviceId: string) => {
        await audioContext.setSinkId(deviceId);
        return true;
    });

    const room = {
        startAudio,
        switchActiveDevice,
        getActiveDevice: vi.fn(),
        remoteParticipants: new Map(),
        state: ConnectionState.Connected,
        options: { webAudioMix: { audioContext } },
    } as unknown as Room;

    const reportMeetError = vi.fn();
    const dispatch = vi.fn();

    storeMocks.useMeetSelector.mockReturnValue(activeAudioOutputId ?? sinkId);
    storeMocks.useMeetDispatch.mockReturnValue(dispatch);

    const { rerender } = renderHook(() => useAudioContextOutput({ meetAudioContext, room, reportMeetError }));

    const advance = async (ms: number) => {
        await act(async () => {
            await vi.advanceTimersByTimeAsync(ms);
        });
    };

    const pickOutput = (deviceId: string) => {
        storeMocks.useMeetSelector.mockReturnValue(deviceId);
        rerender();
    };

    const switchTwiceInOneTick = (currentDeviceId: string, nextDeviceId: string) => {
        act(() => {
            void audioContext.setSinkId(currentDeviceId);
            void audioContext.setSinkId(nextDeviceId);
        });
    };

    const clockAdvanceOver = async (ms: number) => {
        const startTime = audioContext.currentTime;
        await advance(ms);
        return audioContext.currentTime - startTime;
    };

    return { audioContext, reportMeetError, dispatch, advance, pickOutput, switchTwiceInOneTick, clockAdvanceOver };
};

const reportedLabels = (reportMeetError: Mock) => reportMeetError.mock.calls.map(([label]) => label);

const playbackStatuses = (dispatch: Mock) =>
    dispatch.mock.calls
        .map(([action]) => action)
        .filter((action) => action.type === setAudioPlaybackStatus.type)
        .map((action) => action.payload);

describe('useAudioContextOutput playback cases', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        browserMocks.supportsSetSinkId.mockReturnValue(true);
        browserHelpersMocks.isFirefox.mockReturnValue(false);
        unleashMocks.useFlag.mockReturnValue(false);
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.clearAllMocks();
    });

    it('restarts a clock that an output switch left stopped, after it has been still for two seconds', async () => {
        const { audioContext, reportMeetError, dispatch, advance, switchTwiceInOneTick, clockAdvanceOver } = setup();

        switchTwiceInOneTick('headphones', 'speakers');
        await advance(1_900);

        expect(audioContext.suspend).not.toHaveBeenCalled();

        await advance(1_600);

        expect(audioContext.suspend).toHaveBeenCalledTimes(1);
        expect(await clockAdvanceOver(1_000)).toBeCloseTo(1);
        expect(reportedLabels(reportMeetError)).toEqual([STALLED_AFTER_OUTPUT_CHANGE, RECOVERED_AFTER_BEING_FROZEN]);
        expect(playbackStatuses(dispatch).at(-1)).toBe('running');
        expect(telemetryMocks.sendMeetActionsEvent).toHaveBeenCalledWith(
            TelemetryMeetActionsEvents.audio_playback_recovered,
            expect.objectContaining({ trigger: 'clock_restart' })
        );
    });

    it('leaves alone a clock that waits for a sleeping output device to wake up', async () => {
        const { audioContext, reportMeetError, advance, pickOutput } = setup({
            wakeUpMsByDevice: { speakers: SLOWEST_MEASURED_WAKE_UP_MS },
        });

        pickOutput('speakers');
        await advance(6_000);

        expect(audioContext.suspend).not.toHaveBeenCalled();
        expect(reportMeetError).not.toHaveBeenCalled();
    });

    it('leaves alone a clock that crawls after an output switch', async () => {
        const { audioContext, reportMeetError, advance, pickOutput } = setup();

        audioContext.crawlClock(MAC_CRAWL_FRAMES_PER_SECOND);
        pickOutput('speakers');
        await advance(15_000);

        expect(audioContext.suspend).not.toHaveBeenCalled();
        expect(reportMeetError).not.toHaveBeenCalled();
    });

    it('does not restart a context that the browser brings back on its own after its output device is lost', async () => {
        const { audioContext, reportMeetError, advance, clockAdvanceOver } = setup();

        // On Edge the context came back on its own right before the hook's first clock check, while the OS
        // kept settling the lost device for another 2.4 s
        audioContext.loseDevice({ ignoresResumeForMs: 2_400 });
        await advance(990);
        audioContext.resumeOnItsOwn();
        await advance(1_010);

        expect(audioContext.suspend).not.toHaveBeenCalled();
        expect(audioContext.state).toBe('running');
        expect(await clockAdvanceOver(1_000)).toBeCloseTo(1);
        expect(reportedLabels(reportMeetError)).not.toContain(STALLED_AFTER_OUTPUT_CHANGE);
    });

    it('does not count a still clock from before an output switch', async () => {
        const { audioContext, advance, pickOutput } = setup({ sinkId: '', activeAudioOutputId: '' });

        // A Bluetooth headset that turns off stops the clock up to 1.5 s before the browser reports the device change
        audioContext.keepClockStillFor(1_500);
        await advance(1_500);
        pickOutput('speakers');
        await advance(5_000);

        expect(audioContext.suspend).not.toHaveBeenCalled();
    });

    it('leaves alone a short still clock that comes long after an output switch', async () => {
        const { audioContext, advance, pickOutput } = setup({ sinkId: '', activeAudioOutputId: '' });

        pickOutput('speakers');
        await advance(7_000);
        // Windows stops the clock for up to 1.5 s when the OS default output changes by hand
        audioContext.keepClockStillFor(1_500);
        await advance(5_000);

        expect(audioContext.suspend).not.toHaveBeenCalled();
    });

    it('leaves alone short stops with no output switch, like a Bluetooth headset turning on its microphone', async () => {
        const { audioContext, reportMeetError, advance } = setup();

        await advance(5_000);
        // The two stops measured right after unmuting with a Sony WH-1000XM4 microphone on Windows
        audioContext.keepClockStillFor(1_000);
        await advance(2_000);
        audioContext.keepClockStillFor(1_240);
        await advance(10_000);

        expect(audioContext.suspend).not.toHaveBeenCalled();
        expect(reportMeetError).not.toHaveBeenCalled();
    });

    it('restarts a clock that freezes mid-call once it has been still for ten seconds', async () => {
        const { audioContext, reportMeetError, dispatch, advance, clockAdvanceOver } = setup();

        await advance(5_000);
        audioContext.stopClockUntilRestart();
        await advance(9_000);

        expect(audioContext.suspend).not.toHaveBeenCalled();

        await advance(3_000);

        expect(audioContext.suspend).toHaveBeenCalledTimes(1);
        expect(await clockAdvanceOver(1_000)).toBeCloseTo(1);
        expect(reportedLabels(reportMeetError)).toEqual([FROZE_WHILE_RUNNING, RECOVERED_AFTER_BEING_FROZEN]);
        expect(playbackStatuses(dispatch).at(-1)).toBe('running');
        expect(telemetryMocks.sendMeetActionsEvent).toHaveBeenCalledWith(
            TelemetryMeetActionsEvents.audio_playback_recovered,
            expect.objectContaining({ trigger: 'clock_restart' })
        );
    });

    it('restarts a frozen clock only once when the restart barely moves it', async () => {
        const { audioContext, advance } = setup();

        await advance(5_000);
        // Some restarts that failed in the field moved the clock a few milliseconds before it froze again
        audioContext.stopClockForGood({ nudgeOnRestartSeconds: 0.01 });
        await advance(40_000);

        expect(audioContext.suspend).toHaveBeenCalledTimes(1);
    });

    it('shows the frozen banner in Firefox and does not restart the clock there', async () => {
        browserMocks.supportsSetSinkId.mockReturnValue(false);
        browserHelpersMocks.isFirefox.mockReturnValue(true);
        unleashMocks.useFlag.mockReturnValue(true);
        const { audioContext, reportMeetError, dispatch, advance } = setup();

        await advance(5_000);
        audioContext.stopClockForGood();
        await advance(12_000);

        expect(playbackStatuses(dispatch)).toContain('frozen');
        expect(reportedLabels(reportMeetError)).toEqual([FROZE_WHILE_RUNNING]);
        expect(audioContext.suspend).not.toHaveBeenCalled();
    });

    it('does not count the time the computer slept', async () => {
        const { audioContext, reportMeetError, advance } = setup();
        const sleepMs = 3_600_000;

        await advance(5_000);
        audioContext.keepClockStillFor(sleepMs);
        vi.setSystemTime(Date.now() + sleepMs);
        await advance(15_000);

        expect(audioContext.suspend).not.toHaveBeenCalled();
        expect(reportMeetError).not.toHaveBeenCalled();
    });
});
