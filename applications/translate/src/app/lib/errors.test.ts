import { API_CUSTOM_ERROR_CODES } from '@proton/shared/lib/errors';

import { isUsageLimitError } from './errors';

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

    it('ignores other failures', () => {
        expect(isUsageLimitError({ status: 500 })).toBe(false);
        expect(isUsageLimitError(new Error('offline'))).toBe(false);
        expect(isUsageLimitError(undefined)).toBe(false);
    });
});
