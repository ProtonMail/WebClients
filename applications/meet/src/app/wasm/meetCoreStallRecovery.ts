import { ConnectionStateInfo, MeetCoreErrorEnum } from '@proton-meet/proton-meet-core';

import type { ReportMeetError } from '@proton/meet/hooks/useMeetErrorReporting';
import { SECOND } from '@proton/shared/lib/constants';
import noop from '@proton/utils/noop';

import type { MeetCoreClient } from './MeetCoreClient';
import { toMeetCoreErrorEnum } from './meetCoreError';

// Leaving and starting a join only wait on meet-core's state lock, so they normally return in
// milliseconds. Taking longer means a request holding that lock has hung (its HTTP client has no
// timeout), and every later call would queue behind it until that request fails.
export const MEET_CORE_STALL_TIMEOUT_MS = 5 * SECOND;

export const MEET_CORE_JOIN_TIMEOUT_MS = 20 * SECOND;

export class MeetCoreRestartedError extends Error {
    public constructor() {
        super('Meet core was restarted');
        this.name = 'MeetCoreRestartedError';
    }
}

const isMeetCoreRestartedError = (error: unknown) =>
    error instanceof MeetCoreRestartedError ||
    (error instanceof Error && (error as { coreError?: unknown }).coreError instanceof MeetCoreRestartedError);

export class MeetCoreStalledError extends Error {
    public readonly restarted: boolean;

    public constructor(name: string, restarted: boolean) {
        super(`Meet core ${name} stalled`);
        this.name = 'MeetCoreStalledError';
        this.restarted = restarted;
    }
}

/**
 * - `done`: the call settled in time
 * - `restarted`: the call was dropped and meet-core now runs on a fresh instance
 * - `stuck`: the call timed out and meet-core couldn't be restarted
 */
type MeetCoreCallOutcome = 'done' | 'restarted' | 'stuck';

interface MeetCoreCallOptions {
    name: string;
    reportMeetError: ReportMeetError;
    timeoutMs?: number;
    signal?: AbortSignal;
    reportContext?: Record<string, unknown>;
}

const TIMED_OUT = Symbol('timed out');

/**
 * Runs `call`, and if it hasn't settled within the timeout, reports it and restarts meet-core so the
 * calls that follow don't queue behind it. Abandoning it on abort restarts meet-core too, unreported.
 */
export const callMeetCoreOrRestart = async (
    meetCoreClient: MeetCoreClient,
    call: () => Promise<unknown>,
    { name, reportMeetError, timeoutMs = MEET_CORE_STALL_TIMEOUT_MS, signal, reportContext }: MeetCoreCallOptions
): Promise<MeetCoreCallOutcome> => {
    signal?.throwIfAborted();

    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    let rejectOnAbort = () => {};
    const timeoutOrAbort = new Promise<typeof TIMED_OUT>((resolve, reject) => {
        timeoutId = setTimeout(() => resolve(TIMED_OUT), timeoutMs);
        rejectOnAbort = () => {
            reject(signal?.reason);
            void meetCoreClient.restart().catch(noop);
        };
        signal?.addEventListener('abort', rejectOnAbort);
    });

    try {
        if ((await Promise.race([call(), timeoutOrAbort])) !== TIMED_OUT) {
            return 'done';
        }
    } catch (error) {
        // Another stalled call already restarted meet-core, which dropped this one
        if (isMeetCoreRestartedError(error)) {
            return 'restarted';
        }
        throw error;
    } finally {
        clearTimeout(timeoutId);
        signal?.removeEventListener('abort', rejectOnAbort);
    }

    const restarted = await meetCoreClient.restart().catch(() => false);
    reportMeetError(`Meet core ${name} timed out`, { context: { ...reportContext, timeoutMs, restarted } });

    return restarted ? 'restarted' : 'stuck';
};

export const callMeetCoreWithinDeadline = async <T>(
    meetCoreClient: MeetCoreClient,
    call: () => Promise<T>,
    options: MeetCoreCallOptions & { timeoutMs: number }
): Promise<T> => {
    let value!: T;
    const outcome = await callMeetCoreOrRestart(
        meetCoreClient,
        async () => {
            value = await call();
        },
        options
    );
    if (outcome !== 'done') {
        throw new MeetCoreStalledError(options.name, outcome === 'restarted');
    }
    return value;
};

export const leaveMeetingOrRestart = (
    meetCoreClient: MeetCoreClient,
    reportMeetError: ReportMeetError,
    reportContext?: Record<string, unknown>
) =>
    callMeetCoreOrRestart(meetCoreClient, () => meetCoreClient.leaveMeeting(), {
        name: 'leaveMeeting',
        reportMeetError,
        reportContext,
    });

/**
 * Leaves, then restarts meet-core when the session ended badly: the next join on an instance whose
 * socket closed can wait for good, so it gets a fresh one.
 */
export const leaveMeetingAndRestartIfBroken = async (
    meetCoreClient: MeetCoreClient,
    reportMeetError: ReportMeetError
) => {
    let wsState: ConnectionStateInfo | undefined;
    try {
        const outcome = await callMeetCoreOrRestart(
            meetCoreClient,
            async () => {
                wsState = await meetCoreClient.getWsState();
            },
            { name: 'getWsState', reportMeetError }
        );
        if (outcome === 'restarted') {
            return;
        }
    } catch {
        // Unreadable, the instance is no better than one with a closed socket
    }

    const isBroken = wsState !== ConnectionStateInfo.Connected;
    // A start failure makes restart reject; the leave's own outcome matters more
    const restart = () => meetCoreClient.restart().catch(noop);

    try {
        if ((await leaveMeetingOrRestart(meetCoreClient, reportMeetError)) === 'restarted') {
            return;
        }
    } catch (error) {
        if (isBroken || toMeetCoreErrorEnum(error) !== MeetCoreErrorEnum.ParticipantNotFound) {
            await restart();
        }
        throw error;
    }

    if (isBroken) {
        await restart();
    }
};
