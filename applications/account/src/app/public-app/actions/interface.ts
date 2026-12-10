import type { LocationDescriptor } from 'history';

import type { ForkCodeLocation } from '@proton/shared/lib/authentication/interface';
import type { APP_NAMES } from '@proton/shared/lib/constants';

import type { AppSwitcherState } from '../appSwitcher/AppSwitcherContainer';
import type { AuthInterruption, AuthSession } from '../authSession';
import type { AuthDesktopState } from '../fork/AuthDesktop';
import type { AuthExtensionState } from '../fork/AuthExtension';
import type { SessionLimitState } from '../fork/SessionLimit';
import type { OAuthPartnersCallbackState, OAuthPartnersInitiateState } from '../oauthPartners/oauthPartners';
import type { ReAuthState } from '../reAuth/reauthContainerState';
import type { ProduceForkData, SSOType } from './forkInterface';

type LoginLocationStateData<Type, State> = {
    type: Type;
    location: LocationDescriptor;
    payload: State;
};

export type LoginLocationState =
    | LoginLocationStateData<
          'oauth-consent',
          {
              data: Extract<ProduceForkData, { type: SSOType.OAuth }>;
              session: AuthSession;
          }
      >
    | LoginLocationStateData<
          'fork-redirect-consent',
          {
              session: AuthSession;
              redirectUrl: string;
          }
      >
    | LoginLocationStateData<
          'desktop-fork-consent',
          {
              session: AuthSession;
              app: APP_NAMES;
              childClientId: string;
              /** Where the device showing the code is; only the code flow has one. */
              location?: ForkCodeLocation;
          }
      >
    | LoginLocationStateData<'login', null>
    | LoginLocationStateData<'signup', null>
    | LoginLocationStateData<'sessions-switcher', null>
    | LoginLocationStateData<'oauth-partners', OAuthPartnersInitiateState | OAuthPartnersCallbackState>
    | LoginLocationStateData<'reauth', ReAuthState>
    | LoginLocationStateData<'setup-address', { session: AuthSession; app: APP_NAMES }>
    | LoginLocationStateData<'app-switcher', AppSwitcherState>
    | LoginLocationStateData<'auth-ext', AuthExtensionState>
    | LoginLocationStateData<'auth-desktop', AuthDesktopState>
    | LoginLocationStateData<'session-limit', SessionLimitState>;

interface LoginCompleteState {
    type: 'done';
    payload: {
        session?: AuthSession;
        url: URL;
    };
}

export type LoginResult = LoginCompleteState | LoginLocationState;

/** A session signing in to a fork, which goes through the fork's re-auth, address setup and consent to the app. */
interface ForkRequest {
    session: AuthSession;
    data: ProduceForkData;
}

/** A session signing in to a fork, with the fork's pages it went through, such as before an upgrade. */
export interface ForkSignIn extends ForkRequest {
    completedInterruptions: AuthInterruption[];
}

interface ProduceForkStep {
    type: 'produce-fork';
    payload: ForkRequest;
}

/** A session that picks its app in the app switcher, which shows once the apps it lists loaded. */
interface LoadAppSwitcherStep {
    type: 'load-app-switcher';
    payload: { session: AuthSession };
}

/** Where a sign-in goes: a login result, on to the fork, or to the app switcher. */
export type LoginStep = LoginResult | ProduceForkStep | LoadAppSwitcherStep;

/** Where a login ends: its result, and the fork's sign-in when it went to a fork, which goes on with the user's answers. */
export interface LoginOutcome {
    loginResult: LoginResult;
    forkSignIn?: ForkSignIn;
}
