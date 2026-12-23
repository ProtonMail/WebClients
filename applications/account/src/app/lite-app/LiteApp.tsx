import type { ReactNode } from 'react';
import { Fragment, Suspense, lazy, useMemo, useState } from 'react';
import { BrowserRouter, Route, Switch, useLocation } from 'react-router-dom';

import * as bootstrap from '@proton/account/bootstrap';
import { delegatedAccessActions } from '@proton/account/delegatedAccess';
import { getIsOutgoingDelegatedAccessSupportedInApp } from '@proton/account/delegatedAccess/available';
import { clearOAuthSession } from '@proton/activation/src/byoe/useOAuthRedirectFlow.helpers';
import ErrorBoundary from '@proton/components/containers/app/ErrorBoundary';
import StandardErrorPage from '@proton/components/containers/app/StandardErrorPage';
import AuthenticationProvider from '@proton/components/containers/authentication/Provider';
import { CacheProvider } from '@proton/components/containers/cache/Provider';
import ConfigProvider from '@proton/components/containers/config/Provider';
import ModalsProvider from '@proton/components/containers/modals/Provider';
import NotificationsProvider from '@proton/components/containers/notifications/Provider';
import { RightToLeftProvider } from '@proton/components/containers/rightToLeft/Provider';
import { PreventLeaveProvider } from '@proton/components/hooks/usePreventLeave';
import useInstance from '@proton/hooks/useInstance';
import metrics from '@proton/metrics/metricsInstance';
import { ProtonStoreProvider } from '@proton/redux-shared-store/sharedProvider';
import createApi from '@proton/shared/lib/api/createApi';
// eslint-disable-next-line proton/restricted-imports -- bootstrap code runs outside React, hooks are not available
import { getSilentApi } from '@proton/shared/lib/api/helpers/customConfig';
import type { ProductParam } from '@proton/shared/lib/apps/product';
import { getValidatedProtonProtocolRedirect } from '@proton/shared/lib/authentication/fork/getValidatedProtonProtocol';
import { APPS } from '@proton/shared/lib/constants';
import { getAppVersionHeader } from '@proton/shared/lib/fetch/headers';
import createCache from '@proton/shared/lib/helpers/cache';
import { initSafariFontFixClassnames } from '@proton/shared/lib/helpers/initSafariFontFixClassnames';
import * as sentry from '@proton/shared/lib/helpers/sentry';
import { initTracker } from '@proton/telemetry-tracker/lib/tracker';
import ThemeProvider from '@proton/theme/ThemeProvider';
import noop from '@proton/utils/noop';

import defaultConfig from '../config';
import locales from '../locales';
import { extendStore, setupStore } from '../private-app/store/store';
import Setup from './Setup';
import broadcast, { MessageType } from './broadcast';
import LiteLayout from './components/LiteLayout';
import LiteLoaderPage from './components/LiteLoaderPage';
import { SupportedActions, getApp, getValidatedSessionLimitReturnUrl } from './helper';

const LazyLegacyLiteAppBaseRoute = lazy(
    () =>
        import(
            /* webpackChunkName: "LegacyLiteAppBaseRoute" */
            /* webpackPrefetch: true */
            /* webpackPreload: true */
            /* webpackFetchPriority: "high" */
            './LegacyLiteAppBaseRoute'
        )
);

const LazyLiteAppRouter = lazy(
    () =>
        import(
            /* webpackChunkName: "LiteAppRouter" */
            /* webpackPrefetch: true */
            /* webpackPreload: true */
            /* webpackFetchPriority: "high" */
            './LiteAppRouter'
        )
);

const bootstrapApp = ({ appVersion, app }: { appVersion: string | null; app: ProductParam }) => {
    const defaultHeaders = appVersion ? getAppVersionHeader(appVersion) : undefined;
    const config = {
        ...defaultConfig,
        APP_NAME: APPS.PROTONACCOUNTLITE,
    };
    const api = createApi({
        config,
        defaultHeaders,
    });
    const authentication = bootstrap.createAuthentication({
        mode: 'standalone',
    });
    bootstrap.init({ config, authentication, locales });
    initTracker({ api: getSilentApi(api) });
    initSafariFontFixClassnames();

    const cache = createCache<string, any>();
    const store = setupStore({
        mode: 'lite',
        preloadedState: {
            appName: app,
        },
    });

    // The lite app supports delegated access apart from accessing someone's account as their emergency contact, which
    // needs switch account, see `getIsOutgoingDelegatedAccessSupportedInApp`.
    store.dispatch(
        delegatedAccessActions.setOutgoingSupportedInApp(getIsOutgoingDelegatedAccessSupportedInApp(config.APP_NAME))
    );

    extendStore({ api, config, authentication });

    return {
        api,
        config,
        store,
        cache,
        authentication,
    };
};

const App = () => {
    const location = useLocation();
    const searchParams = new URLSearchParams(location.search);
    const [initialSearchParams] = useState(() => {
        return new URLSearchParams(location.search);
    });
    const [initialHashParams] = useState(() => {
        return new URLSearchParams(window.location.hash.slice(1));
    });
    const appVersion = searchParams.get('app-version');
    // Native clients put `language` in the hash or in the query. Read it from the initial values: the hash is cleared by Setup.
    const language = initialHashParams.get('language') || initialSearchParams.get('language');

    const [isLogout, setLogout] = useState(false);

    const action = searchParams.get('action') as SupportedActions | null;
    const client = searchParams.get('client');

    const defaultValues =
        {
            macOS: {
                redirect: 'protonvpn://refresh',
            },
        }[client || ''] || {};

    const maybeRedirect = initialSearchParams.get('redirect') || defaultValues.redirect || undefined;
    const redirect =
        getValidatedProtonProtocolRedirect(maybeRedirect) ?? getValidatedSessionLimitReturnUrl(maybeRedirect);
    const app = getApp({
        app: initialSearchParams.get('app'),
        plan: initialSearchParams.get('plan'),
        redirect,
    });

    const { api, config, store, authentication, cache } = useInstance(() => bootstrapApp({ appVersion, app }));

    const [UID, setUID] = useState<string | undefined>(() => authentication.UID);
    const handleLogin = (UID: string) => {
        authentication.setUID(UID);
        sentry.setUID(UID);
        metrics.setAuthHeaders(UID || '');
        setUID(UID);
    };

    const handleLogout = () => {
        // If logout happens, we explicitly set a state to stop the process. There's nothing that can recover it.
        setLogout(true);
        clearOAuthSession();
        broadcast({ type: MessageType.CLOSE });
        authentication.setUID(undefined);
        setUID(undefined);
    };

    const authenticationValue = useMemo(() => {
        if (!UID) {
            return {
                // Handled in the callback only
                login: noop,
            };
        }
        return {
            ...authentication,
            logout: handleLogout,
        };
    }, [UID]);

    const layout = (children: ReactNode, props?: any) => {
        return (
            <LiteLayout searchParams={searchParams} {...props}>
                {children}
            </LiteLayout>
        );
    };

    const loader = layout(
        <LiteLoaderPage
            showProtonLogo={
                !!action && [SupportedActions.SubscribeAccount, SupportedActions.SubscribeAccountLink].includes(action)
            }
        />
    );

    return (
        <ProtonStoreProvider store={store}>
            <ConfigProvider config={config}>
                <RightToLeftProvider>
                    <Fragment key={UID}>
                        <ThemeProvider appName={config.APP_NAME}>
                            <PreventLeaveProvider>
                                <NotificationsProvider>
                                    <ModalsProvider>
                                        <AuthenticationProvider store={authenticationValue}>
                                            <CacheProvider cache={cache}>
                                                <ErrorBoundary big component={<StandardErrorPage big />}>
                                                    {isLogout ? null : (
                                                        <Setup
                                                            api={api}
                                                            UID={UID}
                                                            onLogin={handleLogin}
                                                            loader={loader}
                                                            action={action}
                                                            language={language}
                                                        >
                                                            <Suspense fallback={loader}>
                                                                <Switch>
                                                                    <Route path={'/lite'} exact>
                                                                        <LazyLegacyLiteAppBaseRoute
                                                                            layout={layout}
                                                                            loader={loader}
                                                                            action={action}
                                                                            redirect={redirect}
                                                                            app={app}
                                                                            searchParams={searchParams}
                                                                            initialHashParams={initialHashParams}
                                                                            initialSearchParams={initialSearchParams}
                                                                        />
                                                                    </Route>
                                                                    <Route path={'*'}>
                                                                        <LazyLiteAppRouter loader={loader} />
                                                                    </Route>
                                                                </Switch>
                                                            </Suspense>
                                                        </Setup>
                                                    )}
                                                </ErrorBoundary>
                                            </CacheProvider>
                                        </AuthenticationProvider>
                                    </ModalsProvider>
                                </NotificationsProvider>
                            </PreventLeaveProvider>
                        </ThemeProvider>
                    </Fragment>
                </RightToLeftProvider>
            </ConfigProvider>
        </ProtonStoreProvider>
    );
};

const WrappedApp = () => {
    return (
        <BrowserRouter>
            <App />
        </BrowserRouter>
    );
};

export default WrappedApp;
