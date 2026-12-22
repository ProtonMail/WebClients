import { getApiError } from '@proton/shared/lib/api/helpers/apiErrorHelper';
import type { Api } from '@proton/shared/lib/interfaces/Api';

import { getTokensByFeature } from '../api/api';
import { type ImportToken, OAUTH_TOKEN_ERROR } from '../interface';

/**
 * The tokens of the user that cover the given features.
 *
 * When the user has a token for the account that lacks some of the scopes (e.g. an Easy Switch import token with
 * `gmail.readonly` but not `gmail.send` for BYOE), the API answers with `INSUFFICIENT_SCOPES` instead of an empty
 * list. It is not an error for the caller: no usable token, so the user has to go through the OAuth consent again.
 */
export const fetchTokensByFeature = async (
    api: Api,
    params: Parameters<typeof getTokensByFeature>[0]
): Promise<ImportToken[]> => {
    try {
        const { Tokens } = await api<{ Tokens: ImportToken[] }>({
            ...getTokensByFeature(params),
            silence: [OAUTH_TOKEN_ERROR.INSUFFICIENT_SCOPES],
        });
        return Tokens;
    } catch (error) {
        if (getApiError(error).code === OAUTH_TOKEN_ERROR.INSUFFICIENT_SCOPES) {
            return [];
        }
        throw error;
    }
};
