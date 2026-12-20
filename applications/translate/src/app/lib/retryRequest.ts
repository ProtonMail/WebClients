import { getApiError } from '@proton/shared/lib/api/helpers/apiErrorHelper';
import { API_CUSTOM_ERROR_CODES, HTTP_ERROR_CODES } from '@proton/shared/lib/errors';
import { wait } from '@proton/shared/lib/helpers/promise';

/** How long to wait before each further try, in milliseconds. */
const PAUSES = [600, 1_200, 2_500, 5_000, 10_000];
/** After "too many requests", which can also mean that the plan's limit is used up: then waiting doesn't help. */
const LIMIT_PAUSES = [2_500, 5_000];
const MAX_REQUESTED_PAUSE = 60_000;

/**
 * Thrown by the caller's own handling of an answer, such as reading it while it arrives. It is never asked again: the
 * same answer would fail the same way. Without it, a `TypeError` from that code looked like a broken connection.
 */
export class AnswerError extends Error {
    constructor(cause: unknown) {
        super('The answer could not be used', { cause });
        this.name = 'AnswerError';
    }
}

interface FailedRequest {
    status?: unknown;
    response?: { headers?: Pick<Headers, 'get'> };
}

const getRequestedPause = ({ response }: FailedRequest) =>
    Number(response?.headers?.get('retry-after') ?? 0) * 1_000 || undefined;

/** From 0 to 1, so that requests that were refused together don't all come back at the same moment. */
// nosemgrep: rules_lgpl_javascript_crypto_rule-node-insecure-random-generator -- retry backoff jitter, not security-sensitive
const getJitter = () => Math.random();

/** How long to wait after an error, or nothing when the same request wouldn't succeed later. `tries` starts at 0. */
const getPause = (error: unknown, tries: number): number | undefined => {
    if (
        !(error instanceof Error) ||
        error instanceof AnswerError ||
        getApiError(error).code === API_CUSTOM_ERROR_CODES.BANNED
    ) {
        return undefined;
    }
    const failed = error as FailedRequest;
    const { status } = failed;
    const isLimited = status === HTTP_ERROR_CODES.TOO_MANY_REQUESTS;
    const isServerTrouble =
        status === HTTP_ERROR_CODES.BAD_GATEWAY ||
        status === HTTP_ERROR_CODES.SERVICE_UNAVAILABLE ||
        status === HTTP_ERROR_CODES.GATEWAY_TIMEOUT;
    // `fetch` and its streams report a broken connection as a TypeError.
    const isBroken =
        error instanceof TypeError ||
        ['TimeoutError', 'GenerationInterruptedError', 'IncompleteAnswerError'].includes(error.name);
    if (!isLimited && !isServerTrouble && !isBroken) {
        return undefined;
    }

    const pauses = isLimited ? LIMIT_PAUSES : PAUSES;
    const requested = getRequestedPause(failed);
    if (tries >= pauses.length || (requested ?? 0) > MAX_REQUESTED_PAUSE) {
        return undefined;
    }
    // Never sooner than asked
    return requested ? requested * (1 + getJitter() * 0.1) : pauses[tries] * (0.75 + getJitter() * 0.5);
};

/** One page of many must not make a whole document fail. */
export const retryRequest = async <T>(request: () => Promise<T>, signal: AbortSignal): Promise<T> => {
    for (let tries = 0; ; tries++) {
        signal.throwIfAborted();
        try {
            return await request();
        } catch (error) {
            const pause = signal.aborted ? undefined : getPause(error, tries);
            if (pause === undefined) {
                throw error;
            }
            await wait(pause);
        }
    }
};
