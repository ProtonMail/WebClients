// utils/errorAnalyzer.ts
import { isContextLengthExceededError } from '@proton/lumo-api-client/core/context-length';
import { getTerminalTypeFromApiError } from '@proton/lumo-api-client/core/generation-terminal';
import { getApiError } from '@proton/shared/lib/api/helpers/apiErrorHelper';
import { API_CUSTOM_ERROR_CODES, HTTP_ERROR_CODES } from '@proton/shared/lib/errors';
import { captureMessage } from '@proton/shared/lib/helpers/sentry';

import { LUMO_API_ERRORS } from '../../types';
import { getErrorTypeFromMessage } from './errorHandling';

/**
 * 429s whose API code names another cause than a quota or rate limit, which any other 429 is taken for.
 */
const TOO_MANY_REQUESTS_ERRORS: Partial<
    Record<number, Pick<AnalyzedError, 'isRetryable'> & { lumoErrorType: LUMO_API_ERRORS }>
> = {
    // The organization's Lumo credits are spent: waiting doesn't lift it
    [API_CUSTOM_ERROR_CODES.NOT_ALLOWED]: { lumoErrorType: LUMO_API_ERRORS.CREDITS_EXHAUSTED, isRetryable: false },
    // No model server could take the request
    [API_CUSTOM_ERROR_CODES.PROVIDER_UNAVAILABLE]: { lumoErrorType: LUMO_API_ERRORS.HIGH_DEMAND, isRetryable: true },
};

/** Unrecognized 429 codes already reported, so retries don't report them again. */
const reportedTooManyRequestsCodes = new Set<number>();

export interface AnalyzedError {
    category: 'api' | 'network' | 'abort' | 'validation' | 'unknown';
    isRetryable: boolean;
    shouldShowToUser: boolean;
    lumoErrorType?: LUMO_API_ERRORS;
}

export function analyzeError(error: any): AnalyzedError {
    const { code, status } = getApiError(error);

    // Abort errors - user initiated
    if (error.name === 'AbortError' || error.code === 'AbortError') {
        return {
            category: 'abort',
            isRetryable: false,
            shouldShowToUser: false,
        };
    }

    if (status === HTTP_ERROR_CODES.TOO_MANY_REQUESTS && code !== undefined) {
        const knownError = TOO_MANY_REQUESTS_ERRORS[code];
        if (knownError) {
            return { category: 'api', shouldShowToUser: true, ...knownError };
        }
        if (code !== API_CUSTOM_ERROR_CODES.BANNED && !reportedTooManyRequestsCodes.has(code)) {
            reportedTooManyRequestsCodes.add(code);
            // Only the code: the message may hold personal data
            captureMessage('Lumo: unrecognized 429 code', { level: 'warning', tags: { lumoApiCode: code } });
        }
    }

    // Tier limit error - from jails or HTTP 429 when limits are exhausted.
    // This must take precedence over every body/type classification because
    // wrappers may annotate a 429 with a generic generation error.
    if (code === API_CUSTOM_ERROR_CODES.BANNED || status === HTTP_ERROR_CODES.TOO_MANY_REQUESTS) {
        return {
            category: 'api',
            isRetryable: false,
            shouldShowToUser: true,
            lumoErrorType: LUMO_API_ERRORS.TIER_LIMIT,
        };
    }

    // The conversation no longer fits the model even after compaction and retries.
    if (isContextLengthExceededError(error)) {
        return {
            category: 'api',
            isRetryable: false,
            shouldShowToUser: true,
            lumoErrorType: LUMO_API_ERRORS.CONTEXT_WINDOW_EXCEEDED,
        };
    }

    // Known Lumo API errors
    if (error.type && Object.values(LUMO_API_ERRORS).includes(error.type)) {
        return {
            category: 'api',
            isRetryable: true,
            shouldShowToUser: true,
            lumoErrorType: error.type,
        };
    }

    // Terminal generation failures from /chat/completions HTTP responses (pre-stream).
    const terminalType = getTerminalTypeFromApiError(error);
    if (terminalType) {
        return {
            category: 'api',
            isRetryable: true,
            shouldShowToUser: true,
            lumoErrorType: getErrorTypeFromMessage(terminalType),
        };
    }

    // Network errors
    if (isNetworkError(error)) {
        return {
            category: 'network',
            isRetryable: true,
            shouldShowToUser: true,
            lumoErrorType: LUMO_API_ERRORS.STREAM_DISCONNECTED,
        };
    }

    // Unknown errors
    return {
        category: 'unknown',
        isRetryable: false,
        shouldShowToUser: true,
    };
}

function isNetworkError(error: any): boolean {
    return (
        error.name === 'NetworkError' ||
        (error.name === 'TypeError' && error.message?.toLowerCase().includes('network')) ||
        error.message?.toLowerCase().includes('fetch') ||
        error.code === 'NETWORK_ERROR'
    );
}
