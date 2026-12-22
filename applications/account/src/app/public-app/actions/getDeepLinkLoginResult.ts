import type { APP_NAMES } from '@proton/shared/lib/constants';

import { ACCOUNT_PATHS } from '../../accountPaths';
import type { LoginLocationState } from './interface';

/**
 * When producing a fork and the redirect url is a deep link,
 * (deep link is used in desktop external login flow)
 * to avoid leaving the view on the password input, we reuse the
 * desktop auth result view which match exactly the need.
 */
export const getDeepLinkLoginResult = (app: APP_NAMES, openUrl: string, childClientId: string): LoginLocationState => {
    return {
        type: 'auth-desktop',
        payload: { app, childClientId, openUrl, result: { type: 'success' } },
        location: ACCOUNT_PATHS.AUTH_DESKTOP,
    };
};
