import { getAppHref, getProduct } from '@proton/shared/lib/apps/helper';
import { getSlugFromApp } from '@proton/shared/lib/apps/slugHelper';
import { SessionSource } from '@proton/shared/lib/authentication/SessionInterface';
import { getToApp } from '@proton/shared/lib/authentication/apps';
import { getReturnUrl } from '@proton/shared/lib/authentication/returnUrl';
import { APPS, type APP_NAMES } from '@proton/shared/lib/constants';
import { joinPaths } from '@proton/shared/lib/helpers/url';
import { getRequiresAddressSetup } from '@proton/shared/lib/keys/setupAddress';

import type { AppIntent, AuthInterruption, AuthSession } from '../authSession';
import { getOAuthSettingsUrl } from '../fork/oauth2SettingsUrl';
import type { Paths } from '../helper';
import type { LocalRedirect } from '../localRedirect';
import { type ProduceForkData, SSOType } from './forkInterface';
import { getSetupAddressLoginResult } from './getSetupAddressLoginResult';
import type { LoginStep } from './interface';

const getDefaultPath = (toApp: APP_NAMES) => {
    if (toApp === APPS.PROTONMAIL) {
        return '/inbox';
    }
    return '/';
};

const addSignupSearchParams = (
    searchParams: URLSearchParams,
    { appIntent, toApp }: { appIntent?: AppIntent; toApp?: APP_NAMES }
) => {
    searchParams.append('welcome', 'true');
    // The product switch is the generic signup followed by a pick in the app switcher, not a signup of that app
    if (toApp !== undefined && appIntent?.ref !== 'product-switch') {
        searchParams.append('signupProduct', getProduct(toApp));
    }
    if (appIntent?.ref !== undefined) {
        searchParams.append('ref', appIntent.ref);
    }
};

const getLocalRedirectWithApp = ({
    localRedirect: maybeLocalRedirect,
    session,
    toApp,
}: {
    localRedirect?: LocalRedirect;
    session: AuthSession;
    toApp: APP_NAMES;
}): LocalRedirect | undefined => {
    if (maybeLocalRedirect?.toApp) {
        return maybeLocalRedirect;
    }

    if (maybeLocalRedirect) {
        return {
            ...maybeLocalRedirect,
            location: {
                ...maybeLocalRedirect.location,
                pathname: joinPaths(getSlugFromApp(toApp), maybeLocalRedirect.location.pathname),
            },
            toApp: toApp,
        };
    }

    // Handle special case going for internal vpn on account settings.
    if (toApp === APPS.PROTONVPN_SETTINGS) {
        const url = new URL(session.flow === 'signup' ? '/vpn-apps?prompt=true' : '/', window.location.origin);
        return {
            location: {
                pathname: joinPaths(getSlugFromApp(toApp), url.pathname),
                hash: url.hash,
                search: url.search,
            },
            toApp: toApp,
        };
    }
};

const getUrlFromLocation = ({
    location,
    toApp,
    context,
    localID,
}: {
    location: LocalRedirect['location'];
    toApp: APP_NAMES;
    context: LocalRedirect['context'];
    localID: number;
}) => {
    const url = new URL(getAppHref(location.pathname, toApp, context === 'public' ? undefined : localID));
    url.search = location.search;
    url.hash = location.hash;
    return url;
};

const getRedirectUrl = ({
    localRedirect: maybeLocalRedirect,
    session,
    initialSearchParams,
    toApp,
}: {
    localRedirect?: LocalRedirect;
    session: AuthSession;
    initialSearchParams: URLSearchParams;
    toApp: APP_NAMES;
}) => {
    const localID = session.data.localID;

    const localRedirect = getLocalRedirectWithApp({ localRedirect: maybeLocalRedirect, session, toApp });
    if (localRedirect) {
        return getUrlFromLocation({
            location: localRedirect.location,
            toApp: APPS.PROTONACCOUNT,
            context: localRedirect.context,
            localID,
        });
    }

    const returnUrl = getReturnUrl(initialSearchParams);
    if (returnUrl) {
        return getUrlFromLocation({ location: returnUrl.location, toApp, context: returnUrl.context, localID });
    }

    const path = getDefaultPath(toApp);
    const url = new URL(getAppHref(path, toApp, localID));
    if (session.flow === 'signup') {
        addSignupSearchParams(url.searchParams, { appIntent: session.appIntent, toApp });
    }

    return url;
};

export const getLoginResult = ({
    session,
    forkState,
    localRedirect: maybeLocalRedirect,
    initialSearchParams,
    preAppIntent: maybePreAppIntent,
    paths,
    completedInterruptions = [],
}: {
    session: AuthSession;
    forkState?: ProduceForkData | null;
    localRedirect?: LocalRedirect;
    initialSearchParams: URLSearchParams;
    preAppIntent?: APP_NAMES;
    paths: Paths;
    /** What the session already went through in this sign-in, outside a fork: the reauth its address setup asked for */
    completedInterruptions?: AuthInterruption[];
}): LoginStep => {
    const {
        data: { User: user, persistedSession },
        appIntent,
    } = session;

    const maybeToApp = appIntent?.app || maybePreAppIntent;

    // In any forking scenario, ignore the app switcher
    if (!maybeToApp && !forkState) {
        // Skip app switcher when accessing generic settings
        if (maybeLocalRedirect) {
            const url = getUrlFromLocation({
                location: maybeLocalRedirect.location,
                toApp: APPS.PROTONACCOUNT,
                context: maybeLocalRedirect.context,
                localID: session.data.localID,
            });

            return {
                type: 'done',
                payload: {
                    session,
                    url,
                },
            };
        }
        return { type: 'load-app-switcher', payload: { session } };
    }

    const toApp = getToApp(maybeToApp, user);
    // OAuth sessions are only allowed for the VPN browser extension at the moment. Go to the restricted settings view.
    if (persistedSession.source === SessionSource.Oauth && toApp !== APPS.PROTONVPNBROWSEREXTENSION) {
        const url = getOAuthSettingsUrl(session.data.localID);
        return {
            type: 'done',
            payload: {
                session,
                url,
            },
        };
    }

    // Msp sessions are only allowed for account.
    if (persistedSession.source === SessionSource.Msp) {
        const url = new URL(getAppHref(`/${getSlugFromApp(toApp)}`, APPS.PROTONACCOUNT, session.data.localID));
        return {
            type: 'done',
            payload: {
                session,
                url,
            },
        };
    }

    // If there is an app-intent, the app from the intent has priority over the app from the fork state.
    // This may be different if a product is disabled in producing a fork, and then another product
    // is selected. In those cases, the fork state should be ignored. However, the fork state shouldn't be completely
    // reset as another user might get picked at some point.
    const protonForkState =
        forkState?.type === SSOType.Proton &&
        (!appIntent?.app || appIntent.app === forkState.payload.forkParameters.app)
            ? forkState
            : undefined;

    if (
        // A Proton fork sets up the address in the sign-in, after its reauth, so it goes on to its app afterwards
        !protonForkState &&
        getRequiresAddressSetup(toApp, user) &&
        maybeLocalRedirect?.context !== 'public'
    ) {
        return getSetupAddressLoginResult({ session, app: toApp, paths, completedInterruptions });
    }

    if (forkState?.type === SSOType.OAuth && !appIntent?.app) {
        return {
            type: 'produce-fork',
            payload: {
                data: forkState,
                session,
            },
        };
    }

    if (protonForkState) {
        const searchParameters = new URLSearchParams();
        if (session.flow === 'signup') {
            addSignupSearchParams(searchParameters, { appIntent, toApp });
        }
        return {
            type: 'produce-fork',
            payload: {
                data: {
                    type: SSOType.Proton,
                    payload: {
                        searchParameters,
                        forkParameters: protonForkState.payload.forkParameters,
                        desktopForkParameters: protonForkState.payload.desktopForkParameters,
                    },
                },
                session,
            },
        };
    }

    const url = getRedirectUrl({
        localRedirect: maybeLocalRedirect,
        session,
        initialSearchParams,
        toApp,
    });

    return {
        type: 'done',
        payload: {
            session,
            url,
        },
    };
};
