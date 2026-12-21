import { API_CUSTOM_ERROR_CODES } from '@proton/shared/lib/errors';

import { isConnectionError, isUsageLimitError } from './errors';

describe('isUsageLimitError', () => {
    it('recognises HTTP 429', () => {
        expect(isUsageLimitError({ status: 429 })).toBe(true);
    });

    it("doesn't take Lumo being unavailable for a limit", () => {
        expect(isUsageLimitError({ status: 429, data: { Code: 2900, Error: 'Lumo is temporarily unavailable' } })).toBe(
            false
        );
    });

    it('recognises the exhausted-limit API code', () => {
        expect(
            isUsageLimitError({ status: 422, data: { Code: API_CUSTOM_ERROR_CODES.BANNED, Error: 'Limit reached' } })
        ).toBe(true);
    });

    it("recognises a request with more characters than the plan's", () => {
        const tooLarge = (Details: object) => ({
            status: 413,
            data: { Code: 2031, Error: 'A translation can have up to 10000 characters', Details },
        });
        expect(isUsageLimitError(tooLarge({ limit: 'characters', tier: 'paid', max_characters: 10_000 }))).toBe(true);
        expect(isUsageLimitError(tooLarge({}))).toBe(false);
        expect(isUsageLimitError({ status: 413 })).toBe(false);
    });

    it('ignores other failures', () => {
        expect(isUsageLimitError({ status: 500 })).toBe(false);
        expect(isUsageLimitError(new Error('offline'))).toBe(false);
        expect(isUsageLimitError(undefined)).toBe(false);
    });
});

describe('isConnectionError', () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it('recognises an offline or unreachable API', () => {
        expect(isConnectionError({ name: 'OfflineError' })).toBe(true);
        expect(isConnectionError({ name: 'NetworkError' })).toBe(true);
        expect(isConnectionError({ name: 'TimeoutError' })).toBe(true);
        expect(isConnectionError({ status: 503 })).toBe(true);
    });

    it('takes any failure for a connection one while the browser is offline', () => {
        vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
        expect(isConnectionError(new TypeError('Failed to fetch'))).toBe(true);
    });

    it('ignores other failures while online', () => {
        vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
        expect(isConnectionError(new Error('The model gave no translation'))).toBe(false);
        expect(isConnectionError({ status: 422 })).toBe(false);
        expect(isConnectionError(undefined)).toBe(false);
    });
});
