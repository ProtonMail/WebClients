import { useCallback, useEffect, useRef } from 'react';

import { ConnectionState, type Room } from 'livekit-client';

import type { ReportMeetError } from '@proton/meet/hooks/useMeetErrorReporting';
import { useMeetDispatch, useMeetSelector } from '@proton/meet/store/hooks';
import { setAudioPlaybackStatus } from '@proton/meet/store/slices/deviceManagementSlice';
import { selectActiveAudioOutputId } from '@proton/meet/store/slices/deviceManagementSlice/selectors';
import { TelemetryMeetActionsEvents, sendMeetActionsEvent } from '@proton/meet/telemetry/meetTelemetry';
import { meetingLogger } from '@proton/meet/utils/meetingLogger';
import { withTimeout } from '@proton/meet/utils/withTimeout';
import { isFirefox } from '@proton/shared/lib/helpers/browser';
import { useFlag } from '@proton/unleash/useFlag';

import { CLOCK_SAMPLE_MS, type ClockWatch, sampleClock } from '../../../utils/audioContextClock';
import { supportsSetSinkId } from '../../../utils/browser';
import type { MeetAudioContext } from '../../../utils/meet-audio-context';
import { retry } from '../../../utils/retry';

// statechange fires before the OS finishes removing the device, so an immediate attempt has no output
// to acquire. Later attempts are spaced out because Bluetooth renegotiation could takes over a second.
const RECOVERY_DELAYS_MS = [250, 500, 1_000, 2_000];

const FALLBACK_TIMEOUT_MS = 5_000;

const OUTPUT_CHANGE_FROZEN_CLOCK_MS = 2_000;

const STALLED_CLOCK_SECONDS = 0.05;

const RECENT_DEVICE_CHANGE_MS = 30_000;

interface FrozenClock {
    sinceMs: number;
    clockTime: number;
    isRestarted: boolean;
}

const describeAudioOutput = (audioContext: AudioContext) => {
    const sinkId = 'sinkId' in audioContext ? audioContext.sinkId : undefined;

    if (typeof sinkId !== 'string') {
        return 'unsupported';
    }

    if (sinkId === '' || sinkId === 'default') {
        return 'default';
    }

    return sinkId === 'communications' ? 'communications' : 'device';
};

const describeLastDeviceChange = (lastDeviceChangeAtMs: number | undefined) => {
    if (lastDeviceChangeAtMs === undefined) {
        return 'none';
    }

    const recentLimitSeconds = RECENT_DEVICE_CHANGE_MS / 1_000;

    return Date.now() - lastDeviceChangeAtMs < RECENT_DEVICE_CHANGE_MS
        ? `within ${recentLimitSeconds} s`
        : `over ${recentLimitSeconds} s`;
};

const isSilent = (state: AudioContextState) => state === 'suspended' || state === 'interrupted';

const needsUnblock = (state: AudioContextState) => state === 'suspended';

/**
 * Applies the active output device to the shared playback AudioContext, and resumes that context when
 * it turns suspended, which happens when the OS removes the device it was rendering to. It is the one
 * place that tells whether playback is running, recovering, blocked or frozen.
 */
export const useAudioContextOutput = ({
    meetAudioContext,
    room,
    reportMeetError,
}: {
    meetAudioContext: MeetAudioContext;
    room: Room;
    reportMeetError: ReportMeetError;
}) => {
    const dispatch = useMeetDispatch();
    const activeAudioOutputDeviceId = useMeetSelector(selectActiveAudioOutputId);
    const isFrozenAudioPlaybackBannerEnabled = useFlag('MeetFrozenAudioPlaybackBanner');

    // Before the first remote track the context is suspended by the autoplay policy, not by a failure
    const hasBeenRunningRef = useRef(false);

    // Without webAudioMix this context renders nothing: LiveKit plays through audio elements
    // instead, so pinning this sink would point at a device that is not the one playing.
    const { webAudioMix } = room.options;
    const isPlaybackContext =
        typeof webAudioMix === 'object' && webAudioMix.audioContext === meetAudioContext.audioContext;

    // Going through LiveKit moves the remote audio elements too, not just this context's sink
    const fallBackToDefault = useCallback(async () => {
        if (!supportsSetSinkId()) {
            return;
        }

        try {
            await withTimeout(
                room.switchActiveDevice('audiooutput', ''),
                'Fall back to the default audio output',
                FALLBACK_TIMEOUT_MS
            );
        } catch (error) {
            reportMeetError('Error falling back to the default audio output', { context: { error } });
        }
    }, [room, reportMeetError]);

    useEffect(() => {
        // '' is the system default, which still has to be pinned: leaving the sink untouched keeps
        // whatever device the context resolved at construction, before the room had an output.
        if (!isPlaybackContext || activeAudioOutputDeviceId === null) {
            return;
        }

        // A pending setSinkId can resolve after the effect re-ran for a newer device
        let isStale = false;

        const applyOutput = async () => {
            const isApplied = await meetAudioContext.setSinkId(activeAudioOutputDeviceId);

            if (isStale || isApplied) {
                return;
            }

            await fallBackToDefault();
        };

        void applyOutput();

        return () => {
            isStale = true;
        };
    }, [activeAudioOutputDeviceId, isPlaybackContext, meetAudioContext, fallBackToDefault]);

    // Chrome fires 'error' when the device this context renders to goes away. Attached whether or
    // not an output was applied, because recovery cannot wait for the store to be populated.
    useEffect(() => {
        if (!isPlaybackContext) {
            return;
        }

        const { audioContext } = meetAudioContext;
        let isRecovering = false;

        const handleOutputDeviceLost = () => {
            if (isRecovering) {
                return;
            }

            isRecovering = true;
            void fallBackToDefault().finally(() => {
                isRecovering = false;
            });
        };

        audioContext.addEventListener('error', handleOutputDeviceLost);

        return () => {
            audioContext.removeEventListener('error', handleOutputDeviceLost);
        };
    }, [isPlaybackContext, meetAudioContext, fallBackToDefault]);

    useEffect(() => {
        const { audioContext } = meetAudioContext;

        let isMounted = true;
        let gaveUpRecovery: { atMs: number; fromState: AudioContextState } | null = null;
        let isRecovering = false;
        let clockWatch: ClockWatch | undefined;
        let isOutputChangeUnconfirmed = false;
        let frozenClock: FrozenClock | undefined;
        let lastRestartClockTime: number | undefined;
        let lastDeviceChangeAtMs: number | undefined;

        const getPlaybackConditionTags = () => ({
            visibilityState: document.visibilityState,
            audioOutput: describeAudioOutput(audioContext),
            lastDeviceChange: describeLastDeviceChange(lastDeviceChangeAtMs),
        });

        const recover = async (trigger: 'retry' | 'clock_restart' = 'retry') => {
            isRecovering = true;

            const fromState = audioContext.state;
            let attempts = 0;
            let lastError: unknown;

            // startAudio() replays the attached audio elements on top of resuming, but it resolves
            // whether or not the context came back, so the state is what decides on another attempt
            await retry(
                () => {
                    attempts++;
                    return room.startAudio();
                },
                {
                    delayMs: RECOVERY_DELAYS_MS,
                    shouldAttempt: () => isMounted && isSilent(audioContext.state),
                    onFailure: (error) => {
                        lastError = error;
                    },
                }
            );

            isRecovering = false;

            if (!isMounted) {
                return;
            }

            if (isSilent(audioContext.state)) {
                dispatch(setAudioPlaybackStatus(needsUnblock(audioContext.state) ? 'blocked' : 'recovering'));
                reportMeetError('Audio context stayed suspended after recovery attempts', {
                    context: { error: lastError },
                    tags: { audioContextState: audioContext.state, ...getPlaybackConditionTags() },
                });
                sendMeetActionsEvent(TelemetryMeetActionsEvents.audio_playback_recovery_failed, {
                    trigger,
                    fromState,
                });
                gaveUpRecovery ??= { atMs: Date.now(), fromState };
                return;
            }

            if (audioContext.state === 'running' && attempts > 0) {
                sendMeetActionsEvent(TelemetryMeetActionsEvents.audio_playback_recovered, {
                    trigger,
                    fromState,
                });
            }
        };

        const syncPlaybackStatus = () => {
            const { state } = audioContext;

            clockWatch = undefined;

            if (state === 'running') {
                hasBeenRunningRef.current = true;
                dispatch(setAudioPlaybackStatus('running'));

                if (gaveUpRecovery !== null) {
                    reportMeetError('Audio context recovered after recovery attempts failed', {
                        level: 'warning',
                        context: { recoveredAfterMs: Date.now() - gaveUpRecovery.atMs },
                    });
                    sendMeetActionsEvent(TelemetryMeetActionsEvents.audio_playback_recovered, {
                        trigger: 'after_give_up',
                        fromState: gaveUpRecovery.fromState,
                    });
                    gaveUpRecovery = null;
                }
                return;
            }

            if (!isSilent(state)) {
                return;
            }

            // Avoid recovery before anything has played and on disconnected rooms
            if (!hasBeenRunningRef.current || room.state === ConnectionState.Disconnected) {
                dispatch(setAudioPlaybackStatus(needsUnblock(state) ? 'blocked' : 'recovering'));
                return;
            }

            dispatch(setAudioPlaybackStatus('recovering'));

            if (!isRecovering) {
                void recover();
            }
        };

        const handleStateChange = () => {
            if (frozenClock && !frozenClock.isRestarted) {
                reportMeetError('Audio context state changed while its clock was frozen', {
                    level: 'warning',
                    tags: { audioContextState: audioContext.state, ...getPlaybackConditionTags() },
                    context: { frozenForMs: Date.now() - frozenClock.sinceMs },
                });
                frozenClock = undefined;
            }

            syncPlaybackStatus();
        };

        const restartClock = () => {
            meetingLogger.info('Restarting a frozen audio context');

            lastRestartClockTime = audioContext.currentTime;
            void recover('clock_restart');
            audioContext.suspend().catch((error: unknown) => {
                reportMeetError('Error restarting a frozen audio context', { context: { error } });
            });
        };

        const showsFrozenBanner = isFirefox() && isFrozenAudioPlaybackBannerEnabled;

        const canRestartFrozenClock = supportsSetSinkId();

        const handleFrozenClock = (watch: ClockWatch) => {
            const isAfterOutputChange = isOutputChangeUnconfirmed;
            const isFrozenSinceLastRestart =
                lastRestartClockTime !== undefined && watch.currentTime - lastRestartClockTime < STALLED_CLOCK_SECONDS;
            const restartsClock = canRestartFrozenClock && !isFrozenSinceLastRestart;

            isOutputChangeUnconfirmed = false;
            frozenClock = { sinceMs: watch.stillSinceMs, clockTime: watch.currentTime, isRestarted: restartsClock };

            if (showsFrozenBanner) {
                dispatch(setAudioPlaybackStatus('frozen'));
            }

            reportMeetError(
                isAfterOutputChange
                    ? 'Audio context clock stalled after an output change'
                    : 'Audio context clock froze while running',
                {
                    level: 'warning',
                    tags: { ...getPlaybackConditionTags(), restartsClock: String(restartsClock) },
                }
            );

            if (restartsClock) {
                restartClock();
            }
        };

        const watchPlaybackClock = () => {
            const sample = { state: audioContext.state, currentTime: audioContext.currentTime, atMs: Date.now() };
            const isRunning = sample.state === 'running';

            if (isRunning && clockWatch && sample.currentTime > clockWatch.currentTime) {
                isOutputChangeUnconfirmed = false;
            }

            if (isRunning && frozenClock && sample.currentTime > frozenClock.clockTime) {
                dispatch(setAudioPlaybackStatus('running'));
                reportMeetError('Audio context clock recovered after being frozen', {
                    level: 'warning',
                    context: { frozenForMs: sample.atMs - frozenClock.sinceMs },
                });
                frozenClock = undefined;
            }

            const { watch, transition } = sampleClock(
                clockWatch,
                sample,
                isOutputChangeUnconfirmed ? OUTPUT_CHANGE_FROZEN_CLOCK_MS : undefined
            );
            clockWatch = watch;

            if (transition.type === 'froze' && watch) {
                handleFrozenClock(watch);
            }
        };

        const handleDeviceChange = () => {
            lastDeviceChangeAtMs = Date.now();
        };

        const handleSinkChange = () => {
            isOutputChangeUnconfirmed = true;
        };

        handleStateChange();

        audioContext.addEventListener('statechange', handleStateChange);
        navigator.mediaDevices.addEventListener('devicechange', handleDeviceChange);

        if (isPlaybackContext) {
            audioContext.addEventListener('sinkchange', handleSinkChange);
        }

        const clockInterval = isPlaybackContext ? setInterval(watchPlaybackClock, CLOCK_SAMPLE_MS) : undefined;

        return () => {
            isMounted = false;
            clearInterval(clockInterval);
            audioContext.removeEventListener('statechange', handleStateChange);
            audioContext.removeEventListener('sinkchange', handleSinkChange);
            navigator.mediaDevices.removeEventListener('devicechange', handleDeviceChange);
        };
    }, [meetAudioContext, isPlaybackContext, isFrozenAudioPlaybackBannerEnabled, room, reportMeetError, dispatch]);
};
