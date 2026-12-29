import { PLANS } from '@proton/payments/core/constants';
import { getAppHref } from '@proton/shared/lib/apps/helper';
import {
    ExtraSessionForkSearchParameters,
    ForkSearchParameters,
    ForkType,
} from '@proton/shared/lib/authentication/fork/constants';
import { APPS, type APP_NAMES, SSO_PATHS } from '@proton/shared/lib/constants';

import type { AuthSessionVersion } from './session';

export type RequestForkOptions = {
    app: APP_NAMES;
    email?: string;
    forkChallenge?: string;
    forkType?: ForkType;
    hideRememberMe?: boolean;
    host?: string;
    independent?: boolean;
    localID?: number;
    payloadType?: 'offline' | 'default';
    payloadVersion?: AuthSessionVersion;
    plan?: string;
    prompt?: 'login';
    promptBypass?: 'none' | 'sso';
    promptType?: 'default' | 'offline' | 'offline-bypass';
};

export type RequestForkResult = {
    state: string;
    url: string;
};

const generateForkState = () =>
    crypto.getRandomValues(new Uint8Array(32)).toBase64({ alphabet: 'base64url', omitPadding: true });

/** Account `RememberMode.Hidden`: the sign-in page hides "Keep me signed in" */
const REMEMBER_MODE_HIDDEN = '2';

/** Will compute offline params by default. Only allows by-pass for web.
 * Extension does not support password locking yet, as such force re-auth. */
export const requestFork = ({
    app,
    email,
    forkChallenge,
    host = getAppHref('/', APPS.PROTONACCOUNT),
    forkType,
    hideRememberMe = false,
    independent = false,
    localID,
    payloadType = 'offline',
    payloadVersion,
    plan,
    /** `login` prompt will force re-auth if no by-pass is set-up */
    prompt = 'login',
    /** Default behaviour will by pass re-auth for SSO on login.
     * When doing an in-app SSO re-auth check (ie: before triggering
     * a data export), pass `none` to force re-auth. */
    promptBypass = 'sso',
    promptType = 'offline',
}: RequestForkOptions): RequestForkResult => {
    const searchParams = new URLSearchParams();
    const state = generateForkState();

    searchParams.append(ForkSearchParameters.App, app);
    searchParams.append(ForkSearchParameters.State, state);
    searchParams.append(ForkSearchParameters.Independent, independent ? '1' : '0');

    if (prompt === 'login') {
        searchParams.append(ForkSearchParameters.Prompt, 'login');
        searchParams.append(ForkSearchParameters.PromptBypass, promptBypass);
        searchParams.append(ForkSearchParameters.PromptType, promptType);
    }

    if (payloadType) searchParams.append(ForkSearchParameters.PayloadType, payloadType);
    if (payloadVersion === 2) searchParams.append(ForkSearchParameters.PayloadVersion, `${payloadVersion}`);
    if (localID !== undefined) searchParams.append(ForkSearchParameters.LocalID, `${localID}`);
    if (localID === undefined && email) searchParams.append(ExtraSessionForkSearchParameters.Email, email);
    if (forkType) searchParams.append(ForkSearchParameters.ForkType, forkType);
    if (plan !== undefined) searchParams.append(ForkSearchParameters.Plan, plan);
    if (forkChallenge) searchParams.append(ForkSearchParameters.ForkChallenge, forkChallenge);
    if (hideRememberMe) searchParams.append('remember', REMEMBER_MODE_HIDDEN);

    return { state, url: `${host}${SSO_PATHS.AUTHORIZE}?${searchParams.toString()}` };
};

type ExtensionForkOptions = Omit<RequestForkOptions, 'app'> & { safari: boolean };

/** Extension sign-in and signup, from the extension or the account onboarding:
 * an independent fork, so the browser keeps no session once it is consumed.
 * Apple store rules: Safari signups stay on the free plan. */
export const getExtensionForkOptions = ({ safari, ...options }: ExtensionForkOptions): RequestForkOptions => ({
    ...options,
    app: APPS.PROTONPASSBROWSEREXTENSION,
    hideRememberMe: true,
    independent: true,
    plan: safari && options.forkType === ForkType.SIGNUP ? PLANS.FREE : undefined,
});
