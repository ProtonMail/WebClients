import type {
    AuthSession as BaseAuthSession,
    OnLoginCallbackResult,
} from '@proton/components/containers/app/interface';
import type { APP_NAMES } from '@proton/shared/lib/constants';

export type { OnLoginCallbackResult };

export type AuthFlows = 'signup' | 'reset' | 'switch' | 'login' | 'auto-resume' | 'sign-in-with-another-device';

export type AuthInterruption = 'fork-redirect-consent' | 'desktop-fork-consent' | 'oauth-consent' | 'reauth';

export interface AppIntent {
    app: APP_NAMES;
    /** Picked in the app switcher after a generic signup, rather than a signup of that app */
    ref?: 'product-switch';
}

/** A signed-in session with what the account app tracks about how it got there and where it goes next. */
export interface AuthSession extends BaseAuthSession {
    /**
     * How the session got here: signed in with a password or SSO (`login`), created by a signup (`signup`), a password
     * reset (`reset`) or a QR code (`sign-in-with-another-device`), picked in the account switcher (`switch`), or
     * resumed from storage without asking (`auto-resume`). A fork asks to re-authenticate after the flows where the
     * user didn't just enter a password (see `userAuthenticatedInFlow`), and a signup lands with its welcome parameters.
     */
    flow: AuthFlows;
    /** Interruptions this session has already been through, in the order they happened */
    interruptions?: AuthInterruption[];
    /**
     * The app the user chose to go to after this sign-in, from a signup or the app switcher. It wins over the app from
     * the URL, and over the fork's app when they differ (another product picked after the fork's was disabled).
     */
    appIntent?: AppIntent;
}

export type OnLoginCallbackArguments = AuthSession;
export type OnLoginCallback = (data: OnLoginCallbackArguments) => Promise<OnLoginCallbackResult>;
