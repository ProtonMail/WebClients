import { c } from 'ttag';

import { getApiError } from '@proton/shared/lib/api/helpers/apiErrorHelper';
import { API_CUSTOM_ERROR_CODES } from '@proton/shared/lib/errors';

type ProtonSubdomainRejection = { level: 'name' | 'organization'; message: string };

export const getInvalidProtonSubdomainNameMessage = () => c('Error').t`Use lowercase letters, numbers, and hyphens.`;

/**
 * A subdomain name a different name would fix. The admin stays on the form and sees the message under the field.
 *
 * `GET /domains/subdomain/available` and `POST /domains` answer the same refusal with the same code, so both are
 * mapped here once. A reserved name is answered as taken, on purpose, so that reserved names cannot be probed. The
 * functions defer `c()` so the messages are translated at render time rather than at module load.
 */
const nameLevelMessages: Partial<Record<number, () => string>> = {
    [API_CUSTOM_ERROR_CODES.INVALID_DOMAIN_NAME]: getInvalidProtonSubdomainNameMessage,
    [API_CUSTOM_ERROR_CODES.ALREADY_EXISTS]: () => c('Error').t`That subdomain is taken. Choose a different one.`,
};

/**
 * Refusals about the organization rather than the name: retyping cannot help, so they are shown at modal level with
 * the server's own message. `NOT_ALLOWED` covers a name outside the apex, a plan that does not qualify, no free
 * domain slot and an organization that already holds its one subdomain; `FEATURE_DISABLED` is the flag being off.
 */
const organizationLevelCodes: number[] = [API_CUSTOM_ERROR_CODES.NOT_ALLOWED, API_CUSTOM_ERROR_CODES.FEATURE_DISABLED];

/**
 * Turns an API rejection into what the claim flow should show.
 *
 * Returns `undefined` when the error is not an answer about this subdomain: a transport failure, a rate limit,
 * `2502 IS_LOCKED`, `2026 PERMISSION_DENIED` or a 5xx. Those go to the standard error notification, or are skipped
 * for the advisory availability check. Reporting them as "that subdomain is taken" would tell an admin a free name
 * is gone, for a name that can never be changed afterwards.
 */
export const getProtonSubdomainRejection = (error: unknown): ProtonSubdomainRejection | undefined => {
    const { code, message } = getApiError(error);

    if (code === undefined || !message) {
        return undefined;
    }

    const nameLevelMessage = nameLevelMessages[code];
    if (nameLevelMessage) {
        return { level: 'name', message: nameLevelMessage() };
    }

    if (organizationLevelCodes.includes(code)) {
        return { level: 'organization', message };
    }

    return undefined;
};
