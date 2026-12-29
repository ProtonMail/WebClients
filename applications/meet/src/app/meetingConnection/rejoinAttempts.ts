import { MeetCoreErrorEnum } from '@proton-meet/proton-meet-core';
import { ConnectionError, ConnectionErrorReason } from 'livekit-client';

import type { RejoinFailureReasonDimension } from '@proton/meet/telemetry/events';
import { meetingLogger } from '@proton/meet/utils/meetingLogger';
import { getIsConnectionIssue, getIsTimeoutError } from '@proton/shared/lib/api/helpers/apiErrorHelper';
import { MINUTE, RETRY_DELAY_MAX, SECOND } from '@proton/shared/lib/constants';

import { classifyMeetingError } from '../utils/classifyMeetingError';
import { isConnectionTimeoutError } from '../utils/connectionErrors';
import { toMeetCoreErrorEnum } from '../wasm/meetCoreError';
import { MeetCoreStalledError } from '../wasm/meetCoreStallRecovery';

export const REJOIN_RETRY_DELAYS_MS = [2 * SECOND, 5 * SECOND, 10 * SECOND, 20 * SECOND];

export const JOIN_RETRY_DELAYS_MS = [2 * SECOND, 5 * SECOND];

// navigator.onLine can stay false on a network that works, so a run still attempts now and then.
export const OFFLINE_RECHECK_MS = 15 * SECOND;

export const OFFLINE_GIVE_UP_MS = 2.5 * MINUTE;

type RejoinFailureReason = Exclude<RejoinFailureReasonDimension, 'n/a'>;

export type RejoinOutcome =
    | { status: 'joined'; attempts: number }
    | { status: 'failed'; attempts: number; error: unknown; reason: RejoinFailureReason }
    | { status: 'cancelled'; attempts: number };

const RETRYABLE_MEET_CORE_ERRORS: ReadonlySet<MeetCoreErrorEnum> = new Set([
    MeetCoreErrorEnum.HttpClientError,
    MeetCoreErrorEnum.NetworkTimeout,
    MeetCoreErrorEnum.WebSocketError,
    MeetCoreErrorEnum.MaxRetriesReached,
]);

const RETRYABLE_LIVEKIT_CONNECTION_ERRORS: ReadonlySet<ConnectionErrorReason> = new Set([
    ConnectionErrorReason.ServerUnreachable,
    ConnectionErrorReason.InternalError,
    ConnectionErrorReason.Timeout,
    ConnectionErrorReason.WebSocket,
    ConnectionErrorReason.Cancelled,
]);

export const isRetryableJoinError = (error: unknown) => {
    if (error instanceof MeetCoreStalledError) {
        return error.restarted;
    }
    if (error instanceof ConnectionError) {
        return RETRYABLE_LIVEKIT_CONNECTION_ERRORS.has(error.reason);
    }
    const meetCoreError = toMeetCoreErrorEnum(error);
    if (meetCoreError !== undefined) {
        return RETRYABLE_MEET_CORE_ERRORS.has(meetCoreError);
    }
    return getIsConnectionIssue(error) || isConnectionTimeoutError(error);
};

const waitForOnlineOrDelay = (delayMs: number, signal: AbortSignal) =>
    new Promise<void>((resolve) => {
        if (signal.aborted) {
            resolve();
            return;
        }
        let timeoutId: ReturnType<typeof setTimeout> | undefined;
        const finish = () => {
            clearTimeout(timeoutId);
            window.removeEventListener('online', finish);
            signal.removeEventListener('abort', finish);
            resolve();
        };
        timeoutId = setTimeout(finish, delayMs);
        window.addEventListener('online', finish);
        signal.addEventListener('abort', finish);
    });

// nosemgrep: rules_lgpl_javascript_crypto_rule-node-insecure-random-generator -- retry backoff jitter, not security-sensitive
const withJitter = (delayMs: number) => delayMs * (0.5 + Math.random() / 2);

// A step that already waited out a full request timeout shows its error at once: retrying it could keep the person
// on the join page for minutes. The in-call rejoin keeps retrying timeouts.
const isTimeout = (error: unknown) => getIsTimeoutError(error) || isConnectionTimeoutError(error);

// Seconds from the response's Retry-After, as the shared retryHandler reads it, or 0 without one
const getRetryAfterMs = (error: unknown) => {
    const retryAfter = (error as { response?: Response } | undefined)?.response?.headers?.get('retry-after');
    const seconds = parseInt(retryAfter || '0', 10);
    return Number.isNaN(seconds) || seconds < 0 ? 0 : seconds * SECOND;
};

export const retryJoinStep = async <T>(
    step: () => Promise<T>,
    {
        signal,
        isRetryable = isRetryableJoinError,
    }: {
        signal: AbortSignal;
        isRetryable?: (error: unknown) => boolean;
    }
): Promise<T> => {
    for (let retries = 0; ; retries += 1) {
        try {
            return await step();
        } catch (error) {
            // Like the shared retryHandler, a Retry-After of RETRY_DELAY_MAX or more is not waited out
            const retryAfterMs = getRetryAfterMs(error);
            const canRetry =
                retries < JOIN_RETRY_DELAYS_MS.length &&
                !signal.aborted &&
                navigator.onLine &&
                !isTimeout(error) &&
                retryAfterMs < RETRY_DELAY_MAX * SECOND &&
                isRetryable(error);
            if (!canRetry) {
                throw error;
            }
            meetingLogger.info('Retrying join step', { retry: retries + 1, errorKind: classifyMeetingError(error) });
            await waitForOnlineOrDelay(Math.max(withJitter(JOIN_RETRY_DELAYS_MS[retries]), retryAfterMs), signal);
            if (signal.aborted) {
                throw error;
            }
        }
    }
};

export const runRejoinAttempts = async (attempt: () => Promise<void>, signal: AbortSignal): Promise<RejoinOutcome> => {
    let attempts = 0;
    let onlineFailures = 0;
    let offlineMs = 0;
    let lastError: unknown;

    for (;;) {
        if (!navigator.onLine) {
            if (offlineMs >= OFFLINE_GIVE_UP_MS) {
                return { status: 'failed', attempts, error: lastError, reason: 'offline' };
            }
            const waitStartedAtMs = Date.now();
            await waitForOnlineOrDelay(Math.min(OFFLINE_RECHECK_MS, OFFLINE_GIVE_UP_MS - offlineMs), signal);
            offlineMs += Date.now() - waitStartedAtMs;
        }
        if (signal.aborted) {
            return { status: 'cancelled', attempts };
        }

        attempts += 1;
        const attemptStartedOffline = !navigator.onLine;
        const attemptStartedAtMs = Date.now();
        try {
            await attempt();
            return signal.aborted ? { status: 'cancelled', attempts } : { status: 'joined', attempts };
        } catch (error) {
            lastError = error;
        }
        if (attemptStartedOffline) {
            offlineMs += Date.now() - attemptStartedAtMs;
        }

        if (signal.aborted) {
            return { status: 'cancelled', attempts };
        }
        if (!navigator.onLine) {
            continue;
        }
        if (!isRetryableJoinError(lastError)) {
            return { status: 'failed', attempts, error: lastError, reason: 'not_retryable' };
        }
        if (onlineFailures === REJOIN_RETRY_DELAYS_MS.length) {
            return { status: 'failed', attempts, error: lastError, reason: 'retries_exhausted' };
        }
        await waitForOnlineOrDelay(withJitter(REJOIN_RETRY_DELAYS_MS[onlineFailures]), signal);
        onlineFailures += 1;
    }
};
