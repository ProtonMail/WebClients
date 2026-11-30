import { act, renderHook } from '@testing-library/react';
import { ConnectionState, type Room } from 'livekit-client';
import { type Mock, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { setAudioPlaybackStatus } from '@proton/meet/store/slices/deviceManagementSlice';
import { TelemetryMeetActionsEvents } from '@proton/meet/telemetry/meetTelemetry';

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

type FakeState = 'suspended' | 'running' | 'closed' | 'interrupted';

// Mirrors RECOVERY_DELAYS_MS in the hook
const DELAYS_MS = [250, 500, 1_000, 2_000];

const CLOCK_SAMPLE_MS = 1_000;

const FROZEN_CLOCK_MS = 10_000;

const createFakeAudioContext = (initialState: FakeState) => {
    const listeners = new Map<string, Set<() => void>>();

    const fake = {
        state: initialState as FakeState,
        isClockFrozen: false,
        frozenTime: 0,
        get currentTime() {
            return fake.isClockFrozen ? fake.frozenTime : Date.now() / 1000;
        },
        freezeClock: () => {
            fake.frozenTime = Date.now() / 1000;
            fake.isClockFrozen = true;
        },
        unfreezeClock: () => {
            fake.isClockFrozen = false;
        },
        suspend: vi.fn(async () => {
            fake.goTo('suspended');
        }),
        resume: vi.fn(async () => {
            fake.isClockFrozen = false;
            fake.goTo('running');
        }),
        addEventListener: (type: string, listener: () => void) => {
            const forType = listeners.get(type) ?? new Set<() => void>();
            forType.add(listener);
            listeners.set(type, forType);
        },
        removeEventListener: (type: string, listener: () => void) => {
            listeners.get(type)?.delete(listener);
        },
        emit: (type: string) => {
            listeners.get(type)?.forEach((listener) => listener());
        },
        goTo: (state: FakeState) => {
            fake.state = state;
            fake.emit('statechange');
        },
        listenerCount: () => [...listeners.values()].reduce((total, forType) => total + forType.size, 0),
    };

    return fake;
};

type SetSinkIdMock = Mock<(deviceId: string) => Promise<boolean>>;

const createSetSinkIdMock = () => vi.fn<(deviceId: string) => Promise<boolean>>();

const setup = ({
    initialState = 'suspended' as FakeState,
    startAudio = vi.fn().mockResolvedValue(undefined),
    roomState = ConnectionState.Connected,
    activeAudioOutputId = null as string | null,
    isPlaybackContext = true,
    sinkIdApplied = true,
    setSinkId = null as SetSinkIdMock | null,
} = {}) => {
    const audioContext = createFakeAudioContext(initialState);
    const setSinkIdMock = setSinkId ?? createSetSinkIdMock().mockResolvedValue(sinkIdApplied);
    const meetAudioContext = {
        audioContext: audioContext as unknown as AudioContext,
        setSinkId: setSinkIdMock,
        cleanup: vi.fn(),
    };
    const switchActiveDevice = vi.fn().mockResolvedValue(true);
    const room = {
        startAudio,
        switchActiveDevice,
        getActiveDevice: vi.fn(),
        remoteParticipants: new Map(),
        state: roomState,
        options: { webAudioMix: isPlaybackContext ? { audioContext } : false },
    } as unknown as Room;
    const reportMeetError = vi.fn();
    const dispatch = vi.fn();

    storeMocks.useMeetSelector.mockReturnValue(activeAudioOutputId);
    storeMocks.useMeetDispatch.mockReturnValue(dispatch);

    const { unmount, rerender: rerenderWith } = renderHook(
        (reporter: typeof reportMeetError) =>
            useAudioContextOutput({ meetAudioContext, room, reportMeetError: reporter }),
        { initialProps: reportMeetError }
    );
    const rerender = (reporter = reportMeetError) => rerenderWith(reporter);

    const advance = async (ms: number) => {
        await act(async () => {
            await vi.advanceTimersByTimeAsync(ms);
        });
    };

    return {
        audioContext,
        startAudio,
        setSinkId: setSinkIdMock,
        switchActiveDevice,
        reportMeetError,
        dispatch,
        unmount,
        rerender,
        advance,
    };
};

const playbackStatuses = (dispatch: Mock) =>
    dispatch.mock.calls
        .map(([action]) => action)
        .filter((action) => action.type === setAudioPlaybackStatus.type)
        .map((action) => action.payload);

describe('useAudioContextOutput', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        browserHelpersMocks.isFirefox.mockReturnValue(false);
        unleashMocks.useFlag.mockReturnValue(false);
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.clearAllMocks();
    });

    it('points the context at the active output device', () => {
        const { setSinkId } = setup({ activeAudioOutputId: 'jabra' });

        expect(setSinkId).toHaveBeenCalledWith('jabra');
    });

    it('leaves the sink alone while no output has been applied yet', () => {
        const { setSinkId } = setup({ activeAudioOutputId: null });

        expect(setSinkId).not.toHaveBeenCalled();
    });

    // Without this the context keeps the device it resolved at construction, and the system default
    // is the one output the user never switches away from, so nothing else would ever re-route it
    it('pins the context at the system default', () => {
        const { setSinkId } = setup({ activeAudioOutputId: '' });

        expect(setSinkId).toHaveBeenCalledWith('');
    });

    // Chrome takes its reference from the remote audio elements, so a fallback that only re-points
    // this context would leave the reference on a device that is no longer playing
    it('falls back through LiveKit when the pin fails, so the remote elements follow', async () => {
        const { switchActiveDevice, advance } = setup({ activeAudioOutputId: 'jabra', sinkIdApplied: false });

        await advance(0);

        expect(switchActiveDevice).toHaveBeenCalledWith('audiooutput', '');
    });

    // Chrome fires 'error' when the device this context renders to goes away, and the remote
    // elements are still pinned to it, so the whole output has to move
    it('moves the whole output to the default when the pinned device goes away', async () => {
        const { audioContext, switchActiveDevice, advance } = setup({ activeAudioOutputId: 'jabra' });

        await advance(0);
        audioContext.emit('error');
        await advance(0);

        expect(switchActiveDevice).toHaveBeenCalledWith('audiooutput', '');
    });

    // A pin that resolves after the user picked another device would otherwise drop the output to
    // the system default and discard that choice
    it('ignores a stale pin failure after the active device changed', async () => {
        let failFirstPin = () => {};
        const setSinkId = createSetSinkIdMock()
            .mockImplementationOnce(
                () =>
                    new Promise<boolean>((resolve) => {
                        failFirstPin = () => resolve(false);
                    })
            )
            .mockResolvedValue(true);

        const { switchActiveDevice, rerender, advance } = setup({ activeAudioOutputId: 'jabra', setSinkId });

        storeMocks.useMeetSelector.mockReturnValue('airpods');
        rerender();

        failFirstPin();
        await advance(0);

        expect(setSinkId).toHaveBeenLastCalledWith('airpods');
        expect(switchActiveDevice).not.toHaveBeenCalled();
    });

    it('recovers a lost device before any output has been applied', async () => {
        const { audioContext, switchActiveDevice, advance } = setup({ activeAudioOutputId: null });

        audioContext.emit('error');
        await advance(0);

        expect(switchActiveDevice).toHaveBeenCalledWith('audiooutput', '');
    });

    it('does not stack recoveries while one is in flight', async () => {
        const { audioContext, switchActiveDevice, advance } = setup({ activeAudioOutputId: 'jabra' });

        await advance(0);
        audioContext.emit('error');
        audioContext.emit('error');
        await advance(0);

        expect(switchActiveDevice).toHaveBeenCalledTimes(1);
    });

    it('leaves the output alone when the pin succeeds', async () => {
        const { switchActiveDevice, advance } = setup({ activeAudioOutputId: 'jabra' });

        await advance(0);

        expect(switchActiveDevice).not.toHaveBeenCalled();
    });

    it('restarts a context whose clock stopped after an output change, and reports that the clock came back', async () => {
        const { audioContext, reportMeetError, advance } = setup({
            initialState: 'running',
            activeAudioOutputId: 'speakers',
        });

        audioContext.freezeClock();
        await advance(1_000);

        expect(audioContext.suspend).toHaveBeenCalledTimes(1);
        expect(audioContext.resume).toHaveBeenCalledTimes(1);
        expect(reportMeetError).not.toHaveBeenCalled();

        await advance(1_000);

        expect(reportMeetError).toHaveBeenCalledTimes(1);
        expect(reportMeetError).toHaveBeenCalledWith('Audio context clock stalled after an output change', {
            level: 'warning',
            tags: { restartRecoveredClock: 'true' },
            context: { clockAdvancedSeconds: 0, clockAdvancedAfterRestartSeconds: expect.closeTo(1) },
        });
    });

    it('reports that the restart did not bring back a clock that stays stopped', async () => {
        const { audioContext, reportMeetError, advance } = setup({
            initialState: 'running',
            activeAudioOutputId: 'speakers',
        });
        audioContext.resume.mockImplementation(async () => audioContext.goTo('running'));

        audioContext.freezeClock();
        await advance(2_000);

        expect(reportMeetError).toHaveBeenCalledTimes(1);
        expect(reportMeetError).toHaveBeenCalledWith(
            'Audio context clock stalled after an output change',
            expect.objectContaining({ tags: { restartRecoveredClock: 'false' } })
        );
    });

    it('reports a failed restart of a stopped clock instead of leaving it unhandled', async () => {
        const { audioContext, reportMeetError, advance } = setup({
            initialState: 'running',
            activeAudioOutputId: 'speakers',
        });
        const error = new Error('context closed');
        audioContext.resume.mockRejectedValueOnce(error);

        audioContext.freezeClock();
        await advance(2_000);

        expect(reportMeetError).toHaveBeenCalledWith(
            'Error restarting a stalled audio context',
            expect.objectContaining({ context: { error } })
        );
        expect(reportMeetError).toHaveBeenCalledWith(
            'Audio context clock stalled after an output change',
            expect.objectContaining({ tags: { restartRecoveredClock: 'false' } })
        );
    });

    it('leaves a context alone when its clock keeps moving after an output change', async () => {
        const { audioContext, reportMeetError, advance } = setup({
            initialState: 'running',
            activeAudioOutputId: 'speakers',
        });

        await advance(1_000);

        expect(audioContext.suspend).not.toHaveBeenCalled();
        expect(reportMeetError).not.toHaveBeenCalled();
    });

    it('leaves a stopped clock to the newer output change when the device changed meanwhile', async () => {
        const { audioContext, rerender, advance } = setup({
            initialState: 'running',
            activeAudioOutputId: 'speakers',
        });

        audioContext.freezeClock();
        await advance(500);
        storeMocks.useMeetSelector.mockReturnValue('jabra');
        rerender();
        await advance(500);

        expect(audioContext.suspend).not.toHaveBeenCalled();

        await advance(500);

        expect(audioContext.suspend).toHaveBeenCalledTimes(1);
    });

    // Pinning a sink on an idle context hands Chrome a silent echo cancellation reference
    it('leaves the sink alone when the room does not render through this context', () => {
        const { setSinkId } = setup({ activeAudioOutputId: 'jabra', isPlaybackContext: false });

        expect(setSinkId).not.toHaveBeenCalled();
    });

    it('waits before the first attempt, because the device is still going away', async () => {
        const { audioContext, startAudio, advance } = setup({ initialState: 'running' });

        audioContext.goTo('suspended');
        expect(startAudio).not.toHaveBeenCalled();

        await advance(DELAYS_MS[0]);

        expect(startAudio).toHaveBeenCalledTimes(1);
    });

    it('keeps trying while the context stays silent', async () => {
        const { audioContext, startAudio, advance } = setup({ initialState: 'running' });

        audioContext.goTo('suspended');

        for (const [index, delay] of DELAYS_MS.entries()) {
            await advance(delay);
            expect(startAudio).toHaveBeenCalledTimes(index + 1);
        }

        // Every delay is spent, so nothing else should be attempted
        await advance(10_000);

        expect(startAudio).toHaveBeenCalledTimes(DELAYS_MS.length);
    });

    // startAudio() resolves even when the resume lost LiveKit's internal 200ms race, so a resolved
    // promise says nothing. Only the state does.
    it('stops as soon as the context is running again, not when startAudio resolves', async () => {
        const { audioContext, startAudio, advance } = setup({ initialState: 'running' });

        audioContext.goTo('suspended');
        await advance(DELAYS_MS[0]);
        expect(startAudio).toHaveBeenCalledTimes(1);

        audioContext.goTo('running');
        await advance(10_000);

        expect(startAudio).toHaveBeenCalledTimes(1);
    });

    it('reports when the context never comes back', async () => {
        const { audioContext, reportMeetError, advance } = setup({ initialState: 'running' });

        audioContext.goTo('suspended');
        await advance(10_000);

        expect(reportMeetError).toHaveBeenCalledWith(
            'Audio context stayed suspended after recovery attempts',
            expect.objectContaining({ tags: { audioContextState: 'suspended' } })
        );
    });

    it('reports how long playback took to come back after the recovery gave up', async () => {
        const { audioContext, reportMeetError, advance } = setup({ initialState: 'running' });

        audioContext.goTo('suspended');
        await advance(DELAYS_MS.reduce((total, delay) => total + delay, 0));
        expect(reportMeetError).toHaveBeenCalledTimes(1);
        expect(reportMeetError).toHaveBeenCalledWith(
            'Audio context stayed suspended after recovery attempts',
            expect.anything()
        );

        await advance(5_000);
        audioContext.goTo('running');

        expect(reportMeetError).toHaveBeenCalledTimes(2);
        expect(reportMeetError).toHaveBeenLastCalledWith('Audio context recovered after recovery attempts failed', {
            level: 'warning',
            context: { recoveredAfterMs: 5_000 },
        });
    });

    it('reports that comeback once, not again when the retry recovers a later drop', async () => {
        const { audioContext, reportMeetError, advance } = setup({ initialState: 'running' });

        audioContext.goTo('suspended');
        await advance(10_000);
        audioContext.goTo('running');

        audioContext.goTo('suspended');
        await advance(DELAYS_MS[0]);
        audioContext.goTo('running');
        await advance(10_000);

        expect(reportMeetError).toHaveBeenCalledTimes(2);
        expect(reportMeetError).toHaveBeenLastCalledWith(
            'Audio context recovered after recovery attempts failed',
            expect.anything()
        );
    });

    it('counts the comeback from the first give-up when the recovery gives up again before it', async () => {
        const { audioContext, reportMeetError, advance } = setup({ initialState: 'running' });
        const recoveryMs = DELAYS_MS.reduce((total, delay) => total + delay, 0);

        audioContext.goTo('interrupted');
        await advance(recoveryMs);

        await advance(20_000);
        audioContext.goTo('suspended');
        await advance(recoveryMs);

        await advance(5_000);
        audioContext.goTo('running');

        expect(reportMeetError).toHaveBeenCalledTimes(3);
        expect(reportMeetError).toHaveBeenLastCalledWith('Audio context recovered after recovery attempts failed', {
            level: 'warning',
            context: { recoveredAfterMs: 28_750 },
        });
    });

    it('stays quiet when the context recovers', async () => {
        const { audioContext, reportMeetError, advance } = setup({ initialState: 'running' });

        audioContext.goTo('suspended');
        await advance(DELAYS_MS[0]);
        audioContext.goTo('running');
        await advance(10_000);

        expect(reportMeetError).not.toHaveBeenCalled();
    });

    it('does not start a second loop while one is in flight', async () => {
        const { audioContext, startAudio, advance } = setup({ initialState: 'running' });

        audioContext.goTo('suspended');
        audioContext.goTo('suspended');
        audioContext.goTo('suspended');

        await advance(DELAYS_MS[0]);

        expect(startAudio).toHaveBeenCalledTimes(1);
    });

    it('recovers again after a later interruption', async () => {
        const { audioContext, startAudio, advance } = setup({ initialState: 'running' });

        audioContext.goTo('suspended');
        await advance(DELAYS_MS[0]);
        audioContext.goTo('running');

        // Let the loop in flight wind down before interrupting again
        await advance(10_000);
        const callsSoFar = startAudio.mock.calls.length;

        audioContext.goTo('suspended');
        await advance(DELAYS_MS[0]);

        expect(startAudio).toHaveBeenCalledTimes(callsSoFar + 1);
    });

    // Overlapping loops would stack attempts on a system that is already struggling to hand out the
    // device, and the loop in flight re-checks the state before every attempt anyway.
    it('lets the loop in flight cover a new interruption instead of stacking another one', async () => {
        const { audioContext, startAudio, advance } = setup({ initialState: 'running' });

        audioContext.goTo('suspended');
        await advance(DELAYS_MS[0]);
        expect(startAudio).toHaveBeenCalledTimes(1);

        audioContext.goTo('running');
        audioContext.goTo('suspended');

        await advance(DELAYS_MS[1]);

        expect(startAudio).toHaveBeenCalledTimes(2);
    });

    it("recovers Safari's interrupted state", async () => {
        const { audioContext, startAudio, advance } = setup({ initialState: 'running' });

        audioContext.goTo('interrupted');
        await advance(DELAYS_MS[0]);

        expect(startAudio).toHaveBeenCalledTimes(1);
    });

    it('leaves a disconnected room alone, because connecting resumes the context anyway', async () => {
        const { audioContext, startAudio, reportMeetError, advance } = setup({
            initialState: 'running',
            roomState: ConnectionState.Disconnected,
        });

        act(() => {
            audioContext.goTo('suspended');
        });
        await advance(DELAYS_MS.reduce((total, delay) => total + delay, 0));

        expect(startAudio).not.toHaveBeenCalled();
        expect(reportMeetError).not.toHaveBeenCalled();
    });

    it('still recovers while the room is reconnecting', async () => {
        const { audioContext, startAudio, advance } = setup({
            initialState: 'running',
            roomState: ConnectionState.Reconnecting,
        });

        act(() => {
            audioContext.goTo('suspended');
        });
        await advance(DELAYS_MS[0]);

        expect(startAudio).toHaveBeenCalled();
    });

    it('leaves the autoplay policy alone before anything has played', async () => {
        const { audioContext, startAudio, advance } = setup();

        audioContext.goTo('suspended');
        await advance(10_000);

        expect(startAudio).not.toHaveBeenCalled();
    });

    it('does not try to revive a closed context', async () => {
        const { audioContext, startAudio, reportMeetError, advance } = setup({ initialState: 'running' });

        audioContext.goTo('closed');
        await advance(10_000);

        expect(startAudio).not.toHaveBeenCalled();
        expect(reportMeetError).not.toHaveBeenCalled();
    });

    it('stops attempting once unmounted', async () => {
        const { audioContext, startAudio, unmount, advance } = setup({ initialState: 'running' });

        audioContext.goTo('suspended');
        unmount();
        await advance(10_000);

        expect(audioContext.listenerCount()).toBe(0);
        expect(startAudio).not.toHaveBeenCalled();
    });

    describe('playback status', () => {
        it('reports a context that already runs as running', () => {
            const { dispatch } = setup({ initialState: 'running' });

            expect(playbackStatuses(dispatch)).toEqual(['running']);
        });

        it('reports a context that is still suspended as blocked, then running once it starts', () => {
            const { audioContext, dispatch } = setup({ initialState: 'suspended' });

            audioContext.goTo('running');

            expect(playbackStatuses(dispatch)).toEqual(['blocked', 'running']);
        });

        it('reports recovering, never blocked, while a lost output comes back on its own', async () => {
            const { audioContext, dispatch, advance } = setup({ initialState: 'running' });

            audioContext.goTo('suspended');
            await advance(DELAYS_MS[0] / 2);
            audioContext.goTo('running');
            await advance(10_000);

            expect(playbackStatuses(dispatch)).toEqual(['running', 'recovering', 'running']);
        });

        it('reports blocked once the recovery gives up', async () => {
            const { audioContext, dispatch, advance } = setup({ initialState: 'running' });

            audioContext.goTo('suspended');
            await advance(10_000);

            expect(playbackStatuses(dispatch)).toEqual(['running', 'recovering', 'blocked']);
        });

        it('reports recovering again when the context drops while a recovery is still running', async () => {
            const { audioContext, dispatch, advance } = setup({ initialState: 'running' });

            audioContext.goTo('suspended');
            await advance(DELAYS_MS[0] / 2);
            audioContext.goTo('running');
            audioContext.goTo('suspended');
            await advance(10_000);

            expect(playbackStatuses(dispatch)).toEqual(['running', 'recovering', 'running', 'recovering', 'blocked']);
        });

        it('reports blocked when the context is suspended before anything has played', () => {
            const { audioContext, dispatch } = setup({ initialState: 'suspended' });

            audioContext.goTo('suspended');

            expect(playbackStatuses(dispatch)).toEqual(['blocked', 'blocked']);
        });

        it('keeps an interrupted context out of blocked, since the button only covers a suspended one', async () => {
            const { audioContext, dispatch, advance } = setup({ initialState: 'interrupted' });

            audioContext.goTo('running');
            audioContext.goTo('interrupted');
            await advance(10_000);

            expect(playbackStatuses(dispatch)).toEqual(['recovering', 'running', 'recovering', 'recovering']);
        });

        it('keeps recovering after the hook runs again in the middle of a recovery', async () => {
            const { audioContext, dispatch, rerender, advance } = setup({ initialState: 'running' });

            audioContext.goTo('suspended');
            rerender(vi.fn());
            audioContext.goTo('running');
            audioContext.goTo('suspended');
            await advance(10_000);

            expect(playbackStatuses(dispatch).at(-1)).toBe('blocked');
        });

        it('reports blocked in a disconnected room, which only resumes the context when it connects', () => {
            const { audioContext, dispatch } = setup({
                initialState: 'running',
                roomState: ConnectionState.Disconnected,
            });

            audioContext.goTo('suspended');

            expect(playbackStatuses(dispatch)).toEqual(['running', 'blocked']);
        });

        it('leaves the status alone when the context closes', () => {
            const { audioContext, dispatch, startAudio } = setup({ initialState: 'running' });

            audioContext.goTo('closed');

            expect(playbackStatuses(dispatch)).toEqual(['running']);
            expect(startAudio).not.toHaveBeenCalled();
        });
    });

    describe('frozen playback clock', () => {
        const FROZEN_REPORT = 'Audio context clock froze while running';

        const RECOVERED_REPORT = 'Audio context clock recovered after being frozen';

        beforeEach(() => {
            browserHelpersMocks.isFirefox.mockReturnValue(true);
            unleashMocks.useFlag.mockImplementation((flag: string) => flag === 'MeetFrozenAudioPlaybackBanner');
        });

        const setupRunningWatch = (options: Parameters<typeof setup>[0] = {}) => {
            const rendered = setup({ initialState: 'running', ...options });
            const startWatching = () => rendered.advance(CLOCK_SAMPLE_MS);
            return { ...rendered, startWatching };
        };

        const frozenReports = (reportMeetError: Mock) =>
            reportMeetError.mock.calls.filter(([message]) => message === FROZEN_REPORT);

        it('marks playback frozen when the running clock stands still for 10 seconds', async () => {
            const { audioContext, dispatch, reportMeetError, advance, startWatching } = setupRunningWatch();

            await startWatching();
            audioContext.freezeClock();
            await advance(FROZEN_CLOCK_MS);

            expect(playbackStatuses(dispatch).at(-1)).toBe('frozen');
            expect(reportMeetError).toHaveBeenCalledTimes(1);
            expect(reportMeetError).toHaveBeenCalledWith(FROZEN_REPORT, { level: 'warning' });
        });

        it('does not flag a clock that recovers before 10 seconds', async () => {
            const { audioContext, dispatch, reportMeetError, advance, startWatching } = setupRunningWatch();

            await startWatching();
            audioContext.freezeClock();
            await advance(6_000);
            audioContext.unfreezeClock();
            await advance(FROZEN_CLOCK_MS);

            expect(playbackStatuses(dispatch)).not.toContain('frozen');
            expect(reportMeetError).not.toHaveBeenCalled();
        });

        it('reports a freeze once however long it lasts', async () => {
            const { audioContext, dispatch, reportMeetError, advance, startWatching } = setupRunningWatch();

            await startWatching();
            audioContext.freezeClock();
            await advance(60_000);

            expect(playbackStatuses(dispatch).filter((status) => status === 'frozen')).toHaveLength(1);
            expect(frozenReports(reportMeetError)).toHaveLength(1);
        });

        it('goes back to running when the clock advances again, and reports how long it was frozen', async () => {
            const { audioContext, dispatch, reportMeetError, advance, startWatching } = setupRunningWatch();
            const freezeMs = 25_000;

            await startWatching();
            audioContext.freezeClock();
            await advance(freezeMs);
            audioContext.unfreezeClock();
            await advance(CLOCK_SAMPLE_MS);

            expect(playbackStatuses(dispatch)).toEqual(['running', 'frozen', 'running']);
            expect(reportMeetError).toHaveBeenLastCalledWith(RECOVERED_REPORT, {
                level: 'warning',
                context: { frozenForMs: freezeMs + CLOCK_SAMPLE_MS },
            });
        });

        it('reports a second freeze after a recovery', async () => {
            const { audioContext, reportMeetError, advance, startWatching } = setupRunningWatch();

            await startWatching();
            audioContext.freezeClock();
            await advance(FROZEN_CLOCK_MS);
            audioContext.unfreezeClock();
            await advance(CLOCK_SAMPLE_MS);
            audioContext.freezeClock();
            await advance(FROZEN_CLOCK_MS);

            expect(reportMeetError.mock.calls.map(([message]) => message)).toEqual([
                FROZEN_REPORT,
                RECOVERED_REPORT,
                FROZEN_REPORT,
            ]);
        });

        it.each([
            { setting: 'outside Firefox', isFirefox: false, isFlagOn: true },
            { setting: 'in Firefox with the flag off', isFirefox: true, isFlagOn: false },
        ])(
            'reports a frozen clock and its recovery $setting without marking playback frozen',
            async ({ isFirefox, isFlagOn }) => {
                browserHelpersMocks.isFirefox.mockReturnValue(isFirefox);
                unleashMocks.useFlag.mockReturnValue(isFlagOn);
                const { audioContext, dispatch, reportMeetError, advance, startWatching } = setupRunningWatch();

                await startWatching();
                audioContext.freezeClock();
                await advance(FROZEN_CLOCK_MS);
                audioContext.unfreezeClock();
                await advance(CLOCK_SAMPLE_MS);

                expect(playbackStatuses(dispatch)).not.toContain('frozen');
                expect(reportMeetError.mock.calls).toEqual([
                    [FROZEN_REPORT, { level: 'warning' }],
                    [
                        RECOVERED_REPORT,
                        { level: 'warning', context: { frozenForMs: FROZEN_CLOCK_MS + CLOCK_SAMPLE_MS } },
                    ],
                ]);
            }
        );

        it('leaves a suspended context to recovery', async () => {
            const { audioContext, dispatch, reportMeetError, advance, startWatching } = setupRunningWatch();

            await startWatching();
            audioContext.freezeClock();
            audioContext.goTo('suspended');
            await advance(2 * FROZEN_CLOCK_MS);

            expect(playbackStatuses(dispatch)).toEqual(['running', 'recovering', 'blocked']);
            expect(frozenReports(reportMeetError)).toHaveLength(0);
        });

        it('does not watch a context that is not the playback context', async () => {
            const { audioContext, dispatch, reportMeetError, advance, startWatching } = setupRunningWatch({
                isPlaybackContext: false,
            });

            await startWatching();
            audioContext.freezeClock();
            await advance(2 * FROZEN_CLOCK_MS);

            expect(playbackStatuses(dispatch)).not.toContain('frozen');
            expect(reportMeetError).not.toHaveBeenCalled();
        });

        it('does not count time the page was asleep', async () => {
            const { audioContext, dispatch, reportMeetError, advance, startWatching } = setupRunningWatch();

            await startWatching();
            audioContext.freezeClock();
            vi.setSystemTime(Date.now() + 60_000);
            await advance(CLOCK_SAMPLE_MS);
            audioContext.unfreezeClock();
            await advance(CLOCK_SAMPLE_MS);

            expect(playbackStatuses(dispatch)).not.toContain('frozen');
            expect(reportMeetError).not.toHaveBeenCalled();
        });

        it('stops watching on unmount', async () => {
            const { audioContext, dispatch, reportMeetError, unmount, advance, startWatching } = setupRunningWatch();

            await startWatching();
            audioContext.freezeClock();
            unmount();
            await advance(2 * FROZEN_CLOCK_MS);

            expect(playbackStatuses(dispatch)).not.toContain('frozen');
            expect(reportMeetError).not.toHaveBeenCalled();
        });
    });

    describe('recovery telemetry', () => {
        it('reports a recovery by the retry with the state the context was in', async () => {
            const { audioContext, advance } = setup({ initialState: 'running' });

            audioContext.goTo('interrupted');
            await advance(DELAYS_MS[0]);
            audioContext.goTo('running');
            await advance(10_000);

            expect(telemetryMocks.sendMeetActionsEvent).toHaveBeenCalledWith(
                TelemetryMeetActionsEvents.audio_playback_recovered,
                { trigger: 'retry', fromState: 'interrupted' }
            );
        });

        it('does not report a recovery when the context comes back before any retry', async () => {
            const { audioContext, advance } = setup({ initialState: 'running' });

            audioContext.goTo('suspended');
            await advance(DELAYS_MS[0] / 2);
            audioContext.goTo('running');
            await advance(10_000);

            expect(telemetryMocks.sendMeetActionsEvent).not.toHaveBeenCalled();
        });

        it('does not report a recovery when the retry gives up', async () => {
            const { audioContext, advance } = setup({ initialState: 'running' });

            audioContext.goTo('suspended');
            await advance(10_000);

            expect(telemetryMocks.sendMeetActionsEvent).not.toHaveBeenCalled();
        });
    });
});
