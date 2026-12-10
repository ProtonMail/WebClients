import { flushSync } from 'react-dom';

import type * as H from 'history';

import { sendExtensionMessage } from '@proton/shared/lib/browser/extension';
import { replaceUrl } from '@proton/shared/lib/helpers/browser';
import noop from '@proton/utils/noop';

import type { LoginResult } from '../actions/interface';
import { stripLocaleTagPrefix } from '../localePrefix';
import type { SignInLocationState } from '../sign-in/SignInContainer';
import { forkPaths } from './publicAppStateMachine';

// Runs after the machine publishes its new state (xstate runs actions before it notifies subscribers), and renders that
// state and the new location together: the routes depend on both, and either one alone can hit the fallback redirect
const navigate = (to: () => void) => queueMicrotask(() => flushSync(to));

/** Once its result shows, a sign-in for another app hands over to that app. */
const handOver = (result: LoginResult) => {
    // Some browsers only open the desktop app from a click, so the result page also links to it
    if (result.type === 'auth-desktop' && result.payload.desktopForkParameters.redirectUrl) {
        replaceUrl(result.payload.desktopForkParameters.redirectUrl);
    }
    // The extension may show a page of its own instead
    if (result.type === 'auth-ext' && result.payload.type === 'success' && result.payload.app) {
        sendExtensionMessage({ type: 'auth-ext' }, { app: result.payload.app }).catch(noop);
    }
};

/** The public app machine's navigation, on the router's history. */
export const createPublicAppNavigation = (history: H.History) => ({
    followLoginResult: (_: unknown, { result }: { result: LoginResult }) => {
        if (result.type === 'done') {
            replaceUrl(result.payload.url.toString());
            return;
        }
        const location = result.location;
        if (location) {
            navigate(() => {
                // The fork only runs when the page opens, so going back to its URL would load forever
                if (forkPaths.includes(stripLocaleTagPrefix(history.location.pathname).pathname)) {
                    history.replace(location);
                } else {
                    history.push(location);
                }
                handOver(result);
            });
        }
    },
    replaceLocation: (_: unknown, { path, state }: { path: string; state?: SignInLocationState }) =>
        navigate(() => history.replace(path, state)),
    pushLocation: (_: unknown, { path }: { path: string }) => navigate(() => history.push(path)),
});
