/**
 * The sign-in machine's actor: building the auth state after the first authentication. The steps have their own
 * (`credentialsActors`, `passwordAccountActors`, `ssoActors`), built from the same services.
 * `useSignInMachine` provides them; the machines only take their types, so tests provide fakes.
 */
import { fromCallback, fromPromise } from 'xstate';

import { createKeyMigrationKTVerifier } from '@proton/key-transparency/shared/createKeyMigrationKTVerifier';
import { createPreAuthKTVerifier } from '@proton/key-transparency/shared/createPreAuthKTVerifier';
import { type AuthTypes, getAuthTypes } from '@proton/shared/lib/authentication/twoFactor';
import type { KeyTransparencyActivation } from '@proton/shared/lib/interfaces/KeyTransparency';

import type { AuthSession } from '../../authSession';
import type { PrimaryAuthResult } from '../steps/credentials/state-machine/credentialsActors';
import type { SignInAuthState, SignInServices } from './signInAuthState';

/** What `createAuthState` builds: the auth state both account flows share, and the auth types only the password account flow uses. */
export interface CreatedAuth {
    auth: SignInAuthState;
    authTypes: AuthTypes;
}

export interface SignInActorServices extends SignInServices {
    getKtActivation: () => Promise<KeyTransparencyActivation>;
    /** Warms up the sign-in page, once per page; the requests wait for it. It never fails. */
    preparePage: () => Promise<void>;
    /** Before the first request of an attempt: loads the crypto worker, then starts the auth session. */
    prepareAttempt: () => Promise<void>;
    /** Starts the unauthenticated session, ahead of any attempt. */
    startAuthSession: () => Promise<void>;
    /** Calls `listener` when the unauthenticated session expires; returns the unsubscribe. */
    onSessionExpired: (listener: () => void) => () => void;
    onLogin: (session: AuthSession) => Promise<unknown>;
    /** The sign-in asks the API for an ephemeral session, see `selectIsSignInForAnotherApp`. */
    ephemeral: boolean;
}

export const createSignInActors = (services: SignInActorServices) => {
    return {
        /** The domains request that prepares the sign-in; the requests wait for it (see `createCredentialsActors`). */
        prepareSignIn: fromPromise<void>(() => services.preparePage()),
        watchSession: fromCallback(({ sendBack }) =>
            services.onSessionExpired(() => sendBack({ type: 'session.expired' }))
        ),
        createAuthState: fromPromise<CreatedAuth, PrimaryAuthResult>(async ({ input }) => {
            const activation = await services.getKtActivation();
            const auth: SignInAuthState = {
                credentials: {
                    authType: input.authType,
                    authVersion: input.authVersion,
                    authResponse: input.authResponse,
                    username: input.username,
                    persistent: input.persistent,
                    ephemeral: input.ephemeral,
                    loginPassword: input.password,
                    claimedAddress: input.claimedAddress,
                },
                account: {},
                keyTransparency: {
                    activation,
                    preAuthKTVerifier: createPreAuthKTVerifier(activation),
                    keyMigrationKTVerifier: createKeyMigrationKTVerifier(activation),
                },
            };
            return {
                auth,
                authTypes: getAuthTypes({ info: input.authResponse, app: services.appName, location: window.location }),
            };
        }),
    };
};

export type SignInActors = ReturnType<typeof createSignInActors>;
