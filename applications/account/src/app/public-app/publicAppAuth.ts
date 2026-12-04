import { PublicAppContext } from './state-machine/PublicAppContext';
import { usePublicAppServices } from './state-machine/PublicAppServices';
import { selectIsSignInForAnotherApp } from './state-machine/publicAppStateMachine';
import { requireCrypto } from './state-machine/runLogin';

/**
 * Loads the crypto worker ahead of a submit, and starts the unauthenticated session a sign-in or signup needs.
 * `ephemeral`: the sign-in only hands a session to another app, so it asks the API to end the browser's session 30
 * minutes later.
 */
export const usePublicAppAuth = () => {
    const { unauthenticatedApi } = usePublicAppServices();
    const publicApp = PublicAppContext.useActorRef();
    const ephemeral = PublicAppContext.useSelector(selectIsSignInForAnotherApp);
    return {
        onPreload: () => publicApp.send({ type: 'crypto.requested' }),
        // The crypto worker must be loaded when a signup, login or reset submits
        onPreSubmit: () => requireCrypto(publicApp),
        onStartAuth: () => unauthenticatedApi.startUnAuthFlow(),
        onSessionExpired: unauthenticatedApi.onSessionExpired,
        ephemeral,
    };
};

// True until apps have been deployed to support key-less accounts
export const setupVPN = true;
