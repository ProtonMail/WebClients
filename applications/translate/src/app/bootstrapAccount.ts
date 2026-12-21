import * as bootstrap from '@proton/account/bootstrap';
import type { ApiWithListener } from '@proton/shared/lib/api/createApi';
import { getIs401Error } from '@proton/shared/lib/api/helpers/apiErrorHelper';
import type { AuthenticationStore } from '@proton/shared/lib/authentication/createAuthenticationStore';
import { handleInvalidSession } from '@proton/shared/lib/authentication/logout';
import {
    getLocalIDFromPathname,
    getParsedPathWithoutLocalIDBasename,
} from '@proton/shared/lib/authentication/pathnameHelper';
import type { ProtonConfig } from '@proton/shared/lib/interfaces/config';
import noop from '@proton/utils/noop';

import { initStorage } from './lib/storage';

export type { AccountSession } from './startAccount';

/**
 * Starts a signed-in session: the one the account app forked to `/login` after sign-in, or one saved in this
 * browser. Returns undefined when there is none, so the app runs signed out instead of sending every visitor to
 * the sign-in page. What a session needs besides is loaded only when there is one (`startAccount.ts`).
 */
export const bootstrapAccount = async ({
    config,
    api,
    authentication,
}: {
    config: ProtonConfig;
    api: ApiWithListener;
    authentication: AuthenticationStore;
}) => {
    const pathname = window.location.pathname;
    const searchParams = new URLSearchParams(window.location.search);

    let sessionResult: Awaited<ReturnType<typeof bootstrap.loadSession>>;
    try {
        sessionResult = await bootstrap.loadSession({
            authentication,
            api,
            pathname,
            searchParams,
            // Without `/u/N`, which would ask for the account again
            unauthenticatedReturnUrl: `/${getParsedPathWithoutLocalIDBasename(window.location.href)}`,
        });
    } catch (error) {
        if (error instanceof bootstrap.InvalidSessionError || getIs401Error(error)) {
            // Like `bootstrap.wrap`: account signs the expired account in again
            if (getLocalIDFromPathname(pathname) !== undefined) {
                handleInvalidSession({
                    appName: config.APP_NAME,
                    authentication,
                    extra: error instanceof bootstrap.InvalidSessionError ? error.extra : undefined,
                });

                // Never settles: the page is leaving for account
                return new Promise<never>(noop);
            }

            return undefined;
        }
        throw error;
    }

    // What Translate remembers belongs to this account; another account's is removed first.
    await initStorage(sessionResult.session?.persistedSession.UserID);

    const { startAccount } = await import(/* webpackChunkName: "account" */ './startAccount');
    return startAccount({ config, api, authentication, sessionResult, pathname });
};
