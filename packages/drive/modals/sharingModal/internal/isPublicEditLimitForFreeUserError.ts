import { ValidationError } from '@protontech/drive-sdk';

import { getApiError } from '@proton/shared/lib/api/helpers/apiErrorHelper';
import { API_CUSTOM_ERROR_CODES } from '@proton/shared/lib/errors';

export const isPublicEditLimitForFreeUserError = (error: unknown): boolean => {
    const code = error instanceof ValidationError ? error.code : getApiError(error).code;
    return code === API_CUSTOM_ERROR_CODES.MAX_PUBLIC_EDIT_MODE_FOR_FREE_USER;
};
