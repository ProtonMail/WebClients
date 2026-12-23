import type * as H from 'history';

import { getRoutesWithoutSlug } from '@proton/settings/routesWithoutSlug';
import { DEFAULT_APP, getAppFromPathname, getSlugFromApp } from '@proton/shared/lib/apps/slugHelper';
import { ForkSearchParameters } from '@proton/shared/lib/authentication/fork/constants';
import { getParsedPathWithoutLocalIDBasename } from '@proton/shared/lib/authentication/pathnameHelper';
import { getReturnUrl } from '@proton/shared/lib/authentication/returnUrl';
import { APPS, type APP_NAMES, VPN_TV_PATHS } from '@proton/shared/lib/constants';
import { getPathFromLocation, joinPaths } from '@proton/shared/lib/helpers/url';

import { ACCOUNT_PATHS, UNAUTHENTICATED_ROUTES } from '../accountPaths';
import type { ProductParams } from './signup/searchParams';

/**
 * Removes basename and localID from the pathname
 */
const getCleanUrl = (location: H.Location) => {
    try {
        const path = `/${getParsedPathWithoutLocalIDBasename(getPathFromLocation(location))}`;
        const url = new URL(path, window.location.origin);
        url.searchParams.delete(ForkSearchParameters.LocalID);
        return url;
    } catch {}
};

export interface LocalRedirect {
    location: {
        pathname: string;
        search: string;
        hash: string;
    };
    toApp: APP_NAMES | undefined;
    context?: 'public' | 'private';
    type?: 'prompt-login';
}

export const getLocalRedirect = (location: H.Location, productParams: ProductParams): LocalRedirect | undefined => {
    const searchParams = new URLSearchParams(location.search);
    // shortcut: vpn-settings sent the TV page as continueTo before it used returnUrl, delete once that vpn-settings release is live
    const continueTo = searchParams.get('continueTo') || '';
    if (VPN_TV_PATHS.includes(continueTo)) {
        return {
            location: {
                pathname: joinPaths(getSlugFromApp(APPS.PROTONVPN_SETTINGS), continueTo),
                search: '',
                hash: '',
            },
            toApp: APPS.PROTONVPN_SETTINGS,
            type: 'prompt-login',
        };
    }
    const returnUrl = getReturnUrl(searchParams);
    if (returnUrl && returnUrl.target === 'account') {
        // The VPN TV sign-in, which VPN sends its SSO users to, always asks for the account to sign in with
        const vpnSlug = getSlugFromApp(APPS.PROTONVPN_SETTINGS);
        if (VPN_TV_PATHS.some((path) => joinPaths(vpnSlug, path) === returnUrl.location.pathname)) {
            return {
                location: returnUrl.location,
                toApp: APPS.PROTONVPN_SETTINGS,
                type: 'prompt-login',
            };
        }
        const toApp = getAppFromPathname(returnUrl.location.pathname);
        return {
            location: returnUrl.location,
            context: returnUrl.context,
            // On public context, ensure the provided app or the default app is selected to avoid the app switcher
            toApp: returnUrl.context === 'public' ? productParams.product || DEFAULT_APP : toApp,
        };
    }
    const isSSOPathname = Object.values<string>(ACCOUNT_PATHS).includes(location.pathname);
    if (isSSOPathname) {
        return;
    }
    // TODO: Make this better and remove the ACCOUNT_PATHS.INVITE special condition due to it containing several paths
    const isUnauthenticatedPathname = [...Object.values<string>(UNAUTHENTICATED_ROUTES), ACCOUNT_PATHS.INVITE].some(
        (route) => location.pathname.startsWith(route)
    );
    if (isUnauthenticatedPathname) {
        return;
    }
    // If trying to access a non-public location from this app, set up a local redirect
    const cleanUrl = getCleanUrl(location);
    if (!cleanUrl || cleanUrl.pathname === '/') {
        return undefined;
    }

    let toApp = getAppFromPathname(cleanUrl.pathname);
    // Special case to not add the app slug and skip the app switcher for these routes
    const routesWithoutSlug = Object.values(getRoutesWithoutSlug());
    if (routesWithoutSlug.some((p) => cleanUrl.pathname === p || cleanUrl.pathname.startsWith(`${p}/`))) {
        toApp = DEFAULT_APP;
    }
    return {
        location: {
            pathname: cleanUrl.pathname,
            search: cleanUrl.search,
            hash: cleanUrl.hash,
        },
        // NOTE: If toApp is defined it'll skip the app switcher
        toApp: toApp,
    };
};
