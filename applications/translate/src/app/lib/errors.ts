import { getApiError } from '@proton/shared/lib/api/helpers/apiErrorHelper';
import { API_CUSTOM_ERROR_CODES, HTTP_ERROR_CODES } from '@proton/shared/lib/errors';

import { isRecord } from './guards';

/** The code of the 429 that says no Lumo server is free: not a limit, the request may go through a moment later. */
const LUMO_UNAVAILABLE_CODE = 2900;

/**
 * True when the API refused the request because the plan's usage limit is reached: HTTP 429
 * (Too Many Requests), or the "banned" code the backend uses for exhausted limits. Same rule as
 * Lumo's error analyzer (applications/lumo/src/app/services/errors/errorAnalyzer.ts), except for
 * the 429 that says Lumo is unavailable.
 */
export const isUsageLimitError = (error: unknown): boolean => {
    if (!isRecord(error)) {
        return false;
    }
    const { code } = getApiError(error);
    if (error.status === HTTP_ERROR_CODES.TOO_MANY_REQUESTS) {
        return code !== LUMO_UNAVAILABLE_CODE;
    }
    return code === API_CUSTOM_ERROR_CODES.BANNED;
};

/** The model answers nothing for a text it can't translate, as its prompt tells it to. */
export class UntranslatedError extends Error {
    constructor() {
        super('The model gave no translation');
        this.name = 'UntranslatedError';
    }
}
