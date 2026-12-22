import { Router } from 'react-router-dom';

import { createBrowserHistory } from 'history';

import { registerSessionListener } from '@proton/account/accountSessions/registerSessionListener';
import { writeAccountSessions } from '@proton/account/accountSessions/storage';
import { createAuthentication, createUnauthenticatedApi, createUnleash, init } from '@proton/account/bootstrap';
import { staticExperimentsConfig } from '@proton/account/staticExperiments/config';
import { resolveStaticExperiments } from '@proton/account/staticExperiments/resolve';
import { staticExperimentsActions } from '@proton/account/staticExperiments/slice';
import ApiProvider from '@proton/components/containers/api/ApiProvider';
import ErrorBoundary from '@proton/components/containers/app/ErrorBoundary';
import ProtonApp from '@proton/components/containers/app/ProtonApp';
import StandardErrorPage from '@proton/components/containers/app/StandardErrorPage';
import AuthenticationProvider from '@proton/components/containers/authentication/Provider';
import ModalsChildren from '@proton/components/containers/modals/Children';
import NotificationsChildren from '@proton/components/containers/notifications/Children';
import { initMainHost } from '@proton/cross-storage/host';
import useInstance from '@proton/hooks/useInstance';
import { ProtonStoreProvider } from '@proton/redux-shared-store/sharedProvider';
import createApi from '@proton/shared/lib/api/createApi';
import { handleLogoutFromURL } from '@proton/shared/lib/authentication/handleLogoutFromURL';
import { getPersistedSessions } from '@proton/shared/lib/authentication/persistedSessionStorage';
import { replaceUrl } from '@proton/shared/lib/helpers/browser';
import { isElectronMail } from '@proton/shared/lib/helpers/desktop';
import { initSafariFontFixClassnames } from '@proton/shared/lib/helpers/initSafariFontFixClassnames';
import { telemetry } from '@proton/shared/lib/telemetry';
import { initTracker } from '@proton/telemetry-tracker/lib/tracker';
import ColorSchemeSync from '@proton/theme/ColorSchemeSync';
import { initElectronClassnames } from '@proton/theme/initElectronClassnames';

import config from '../config';
import locales from '../locales';
import { PublicAppInitial } from './PublicAppInitial';
import { trackSignupHumanVerificationLoaded } from './single-signup-v2/telemetry/signupFunnelEvents';
import { PublicAppContext, createPublicAppMachine } from './state-machine/PublicAppContext';
import { PublicAppServicesContext } from './state-machine/PublicAppServices';
import { extendStore, setupStore } from './store/public-store';
import { LocationThemeSync } from './theme/LocationThemeSync';
import { PublicAppThemeProvider } from './theme/PublicAppThemeProvider';

const bootstrapApp = () => {
    const api = createApi({ config, ignoreMissingScopes: true });
    const initialSessions = getPersistedSessions();
    writeAccountSessions(initialSessions);
    registerSessionListener({ type: 'all' });
    void handleLogoutFromURL({ api }).then((returnUrl) => {
        // An app that signed out sends the user back to itself once the sessions are signed out here
        if (returnUrl) {
            replaceUrl(returnUrl);
        }
    });
    const authentication = createAuthentication({ initialAuth: false });
    init({ config, authentication, locales });
    telemetry.init({
        config,
        uid: authentication.UID,
        eventOptions: {
            pageView: true,
            click: true,
            form: true,
            performance: true,
            modal: true,
            exit: true,
        },
    });
    initMainHost();
    initElectronClassnames();
    initSafariFontFixClassnames();
    const unauthenticatedApi = createUnauthenticatedApi(api);
    // The unauthenticated signup is served by this entry: without it the telemetry tracker is never initialised.
    // It sends its events with the unauthenticated session: the plain api has no `x-pm-uid`, so the backend refuses them (401)
    initTracker({ api: unauthenticatedApi.apiCallback });
    // Observes the human verification of the signup, without handling it: the modal does
    unauthenticatedApi.addEventListener((event) => {
        if (event.type === 'handle-verification' && !event.payload.methods.includes('payment')) {
            trackSignupHumanVerificationLoaded();
        }
        return false;
    });
    const unleashClient = createUnleash({ api: unauthenticatedApi.apiCallback });
    extendStore({ config, api, authentication, unleashClient, unauthenticatedApi });
    const store = setupStore();
    store.dispatch(staticExperimentsActions.set(resolveStaticExperiments(staticExperimentsConfig)));

    const history = createBrowserHistory();
    const services = { api, unauthenticatedApi, unleashClient };
    const publicAppMachine = createPublicAppMachine({ services, history, initialSessions });

    if (isElectronMail) {
        void import('./bootstrapPublicAccountInboxDesktop').then((module) => {
            void module.bootstrapPublicAccountInboxDesktop(authentication);
        });
    }

    return {
        authentication,
        store,
        history,
        services,
        publicAppMachine,
    };
};

const PublicApp = () => {
    const { store, authentication, history, services, publicAppMachine } = useInstance(bootstrapApp);

    return (
        <ProtonApp config={config} ThemeProvider={PublicAppThemeProvider}>
            <AuthenticationProvider store={authentication}>
                <Router history={history}>
                    <ColorSchemeSync />
                    <LocationThemeSync />
                    <ProtonStoreProvider store={store}>
                        <ApiProvider api={services.api}>
                            <ErrorBoundary big component={<StandardErrorPage big />}>
                                <ModalsChildren />
                                <NotificationsChildren />
                                <PublicAppServicesContext.Provider value={services}>
                                    <PublicAppContext.Provider
                                        logic={publicAppMachine.logic}
                                        options={{ input: publicAppMachine.input }}
                                    >
                                        <PublicAppInitial />
                                    </PublicAppContext.Provider>
                                </PublicAppServicesContext.Provider>
                            </ErrorBoundary>
                        </ApiProvider>
                    </ProtonStoreProvider>
                </Router>
            </AuthenticationProvider>
        </ProtonApp>
    );
};

export default PublicApp;
