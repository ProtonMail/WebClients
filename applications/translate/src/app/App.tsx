import type { ReactNode } from 'react';
import { Suspense, lazy, startTransition, useState } from 'react';
import { BrowserRouter } from 'react-router-dom';

import { createAuthentication, init, loadCrypto } from '@proton/account/bootstrap';
import ApiProvider from '@proton/components/containers/api/ApiProvider';
import ErrorBoundary from '@proton/components/containers/app/ErrorBoundary';
import ProtonApp from '@proton/components/containers/app/ProtonApp';
import StandardErrorPage from '@proton/components/containers/app/StandardErrorPage';
import StandardLoadErrorPage from '@proton/components/containers/app/StandardLoadErrorPage';
import AuthenticationProvider from '@proton/components/containers/authentication/Provider';
import ModalsChildren from '@proton/components/containers/modals/Children';
import NotificationsChildren from '@proton/components/containers/notifications/Children';
import useEffectOnce from '@proton/hooks/useEffectOnce';
import { ProtonStoreProvider } from '@proton/redux-shared-store/sharedProvider';
import createApi from '@proton/shared/lib/api/createApi';
import { FORK_PATH } from '@proton/shared/lib/authentication/fork/constants';
import { getPersistedSessions } from '@proton/shared/lib/authentication/persistedSessionStorage';
import type { APP_NAMES } from '@proton/shared/lib/constants';
import { getNonEmptyErrorMessage } from '@proton/shared/lib/helpers/error';
import { getBrowserLocale } from '@proton/shared/lib/i18n/helper';
import { loadLocales } from '@proton/shared/lib/i18n/loadLocale';
import { locales as sharedLocales, setTtagLocales } from '@proton/shared/lib/i18n/locales';
import ThemeProvider from '@proton/theme/ThemeProvider';
import { ThemeTypes } from '@proton/theme/constants';
import noop from '@proton/utils/noop';

import { TranslateApp } from './TranslateApp';
import type { AccountSession } from './bootstrapAccount';
import { bootstrapAccount } from './bootstrapAccount';
import { LoadingScreen } from './components/LoadingScreen';
import config from './config';
import { TranslateDriveProvider } from './drive/TranslateDriveProvider';
import { useThemePreference } from './hooks/useThemePreference';
import { startLoadingCrypto } from './lib/cryptoReady';
import { initStorage } from './lib/storage';
import locales from './locales';
import { GuestAccountProvider } from './providers/AccountProvider';
import { setupStore } from './store/store';

setTtagLocales(locales);

const api = createApi({ config });
const authentication = createAuthentication();

type GuestStore = ReturnType<typeof setupStore>;
type BootResult = { type: 'guest'; store: GuestStore } | ({ type: 'account' } & AccountSession);

/**
 * A signed-in visit needs the account's code from the start, so it begins to load with the page, beside the session
 * check, wherever a session is saved in this browser or comes back from signing in. Visitors without one don't load it.
 */
const preloadAccount = () => {
    try {
        if (!window.location.pathname.startsWith(FORK_PATH) && !getPersistedSessions().length) {
            return;
        }
    } catch {
        // Storage that can't be read may still hold a session.
    }
    // The same chunks as the lazy parts below, so they aren't loaded twice.
    void import(/* webpackChunkName: "account" */ './startAccount').catch(noop);
    void import(/* webpackChunkName: "account" */ './SignedInRoot').catch(noop);
    void import(/* webpackChunkName: "account-menu" */ '@proton/components/containers/heading/UserDropdown').catch(
        noop
    );
};

const boot = async (): Promise<BootResult> => {
    preloadAccount();
    init({ config, authentication, locales });
    const session = await bootstrapAccount({ config, api, authentication });
    if (session) {
        return { type: 'account', ...session };
    }
    // The crypto worker encrypts requests for the Lumo backend. It loads beside the page, which doesn't wait for it:
    // the first request does, if it comes before the worker is ready.
    startLoadingCrypto(() => loadCrypto({ appName: config.APP_NAME, unleashClient: undefined }));
    // Signed out: nothing an account left is read, and what this visit remembers lasts as long as the tab.
    await initStorage();
    await loadLocales({ locale: getBrowserLocale(), locales: sharedLocales, userSettings: undefined });
    return { type: 'guest', store: setupStore() };
};

const AppContent = () => (
    <>
        <TranslateApp />
        <ModalsChildren />
        <NotificationsChildren />
    </>
);

const GuestRoot = ({ store }: { store: GuestStore }) => (
    <BrowserRouter>
        <ProtonStoreProvider store={store}>
            <AuthenticationProvider store={authentication}>
                <ApiProvider api={api}>
                    <ErrorBoundary big component={<StandardErrorPage big />}>
                        <GuestAccountProvider>
                            <AppContent />
                        </GuestAccountProvider>
                    </ErrorBoundary>
                </ApiProvider>
            </AuthenticationProvider>
        </ProtonStoreProvider>
    </BrowserRouter>
);

const SignedInRoot = lazy(() => import(/* webpackChunkName: "account" */ './SignedInRoot'));

const loading = <LoadingScreen />;

/** Lumo's themes, light or dark as chosen in the header: so does the browser's bar, from the theme's colour. */
const TranslateThemeProvider = ({ appName, children }: { appName: APP_NAMES; children: ReactNode }) => {
    const preference = useThemePreference();
    return (
        <ThemeProvider
            appName={appName}
            constrainedLightTheme={preference === 'dark' ? ThemeTypes.LumoDark : ThemeTypes.LumoLight}
            constrainedDarkTheme={preference === 'light' ? ThemeTypes.LumoLight : ThemeTypes.LumoDark}
        >
            {children}
        </ThemeProvider>
    );
};

const App = () => {
    const [state, setState] = useState<{ result?: BootResult; error?: string }>({});

    useEffectOnce(() => {
        boot()
            // In a transition, the loading screen stays while the signed-in part loads: the fallback would be a
            // new one, its spinner starting over.
            .then((result) => startTransition(() => setState({ result })))
            .catch((error) => setState({ error: getNonEmptyErrorMessage(error) }));
    });

    const renderContent = () => {
        if (state.error) {
            return <StandardLoadErrorPage errorMessage={state.error} />;
        }
        if (!state.result) {
            return loading;
        }
        if (state.result.type === 'guest') {
            return <GuestRoot store={state.result.store} />;
        }
        return (
            <SignedInRoot session={state.result} api={api} authentication={authentication}>
                <TranslateDriveProvider>
                    <AppContent />
                </TranslateDriveProvider>
            </SignedInRoot>
        );
    };

    return (
        <ProtonApp config={config} ThemeProvider={TranslateThemeProvider}>
            {/* Around the loading screen too, so a transition can keep it. */}
            <Suspense fallback={loading}>{renderContent()}</Suspense>
        </ProtonApp>
    );
};

export default App;
