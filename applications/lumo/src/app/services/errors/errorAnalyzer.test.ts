import { API_CUSTOM_ERROR_CODES, HTTP_ERROR_CODES } from '@proton/shared/lib/errors';
import { captureMessage } from '@proton/shared/lib/helpers/sentry';

import { LUMO_API_ERRORS } from '../../types';
import { analyzeError } from './errorAnalyzer';

vi.mock('@proton/shared/lib/helpers/sentry', () => ({ captureMessage: vi.fn() }));

describe('analyzeError', () => {
    beforeEach(() => {
        vi.mocked(captureMessage).mockClear();
    });

    it('maps a 429 for spent Lumo credits to credits exhausted', () => {
        const result = analyzeError({
            status: HTTP_ERROR_CODES.TOO_MANY_REQUESTS,
            data: {
                Code: API_CUSTOM_ERROR_CODES.NOT_ALLOWED,
                Error: 'Your organization has no Lumo credits remaining',
            },
        });

        expect(result.lumoErrorType).toBe(LUMO_API_ERRORS.CREDITS_EXHAUSTED);
        expect(result.isRetryable).toBe(false);
        expect(captureMessage).not.toHaveBeenCalled();
    });

    it('maps a 429 for no available model server to high demand', () => {
        const result = analyzeError({
            status: HTTP_ERROR_CODES.TOO_MANY_REQUESTS,
            data: {
                Code: API_CUSTOM_ERROR_CODES.PROVIDER_UNAVAILABLE,
                Error: 'Lumo is temporarily unavailable, please try again later',
            },
        });

        expect(result.lumoErrorType).toBe(LUMO_API_ERRORS.HIGH_DEMAND);
        expect(result.isRetryable).toBe(true);
        expect(captureMessage).not.toHaveBeenCalled();
    });

    it('reports the code of an unrecognized 429, and keeps it a tier limit', () => {
        const result = analyzeError({
            status: HTTP_ERROR_CODES.TOO_MANY_REQUESTS,
            data: { Code: 12345, Error: 'Something new' },
        });

        expect(result.lumoErrorType).toBe(LUMO_API_ERRORS.TIER_LIMIT);
        expect(captureMessage).toHaveBeenCalledWith('Lumo: unrecognized 429 code', {
            level: 'warning',
            tags: { lumoApiCode: 12345 },
        });
    });

    it('reports an unrecognized 429 code once', () => {
        const error = { status: HTTP_ERROR_CODES.TOO_MANY_REQUESTS, data: { Code: 12346, Error: 'Something new' } };

        analyzeError(error);
        analyzeError(error);

        expect(captureMessage).toHaveBeenCalledTimes(1);
    });

    it('maps BANNED API code to tier limit', () => {
        const result = analyzeError({
            status: HTTP_ERROR_CODES.TOO_MANY_REQUESTS,
            data: {
                Code: API_CUSTOM_ERROR_CODES.BANNED,
                Error: 'Too many requests. Please try again later.',
            },
        });

        expect(result.lumoErrorType).toBe(LUMO_API_ERRORS.TIER_LIMIT);
        expect(result.isRetryable).toBe(false);
        expect(captureMessage).not.toHaveBeenCalled();
    });

    it('maps HTTP 429 without custom code to tier limit', () => {
        const result = analyzeError({ status: HTTP_ERROR_CODES.TOO_MANY_REQUESTS });

        expect(result.lumoErrorType).toBe(LUMO_API_ERRORS.TIER_LIMIT);
    });

    it('prioritizes HTTP 429 over a nested terminal error code', () => {
        const result = analyzeError({
            status: HTTP_ERROR_CODES.TOO_MANY_REQUESTS,
            data: {
                error: {
                    code: 'error',
                    message: 'Too many requests. Please try again later.',
                },
            },
        });

        expect(result.lumoErrorType).toBe(LUMO_API_ERRORS.TIER_LIMIT);
        expect(result.isRetryable).toBe(false);
    });

    it('prioritizes HTTP 429 over an annotated Lumo error type', () => {
        const result = analyzeError({
            status: HTTP_ERROR_CODES.TOO_MANY_REQUESTS,
            type: LUMO_API_ERRORS.GENERATION_ERROR,
        });

        expect(result.lumoErrorType).toBe(LUMO_API_ERRORS.TIER_LIMIT);
        expect(result.isRetryable).toBe(false);
    });
});
