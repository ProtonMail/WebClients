import { getAppHref } from '../../apps/helper';
import type { APP_NAMES } from '../../constants';
import type { ReturnUrlResult } from '../returnUrl';
import { FORK_ENTRY_PATHS, FORK_PATH } from './constants';
import { getValidatedProtonProtocol } from './getValidatedProtonProtocol';
import { getValidatedRedirectUrl } from './getValidatedRedirectUrl';

declare const validated: unique symbol;

/**
 * Where a fork lands, before the fork's own query and hash are added. Both `redirectUrl` and `returnUrl` of
 * `/authorize` ask for one, and only the functions below create one, so a destination is always one a fork may go to.
 */
export interface ForkDestination {
    readonly url: URL;
    /** Which screen the user confirms it on, when it leaves the app's host: a proton:// app or localhost */
    readonly consent: 'desktop' | 'redirect' | undefined;
    readonly [validated]: true;
}

const getForkUrl = (app: APP_NAMES) => new URL(getAppHref(FORK_PATH, app));

/**
 * The first candidate a fork may land on, otherwise the app's fork page: off the app's host only where the user
 * confirms it, and on it only on a page that consumes forks, `FORK_PATH` or one of the app's `FORK_ENTRY_PATHS`.
 */
const getValidatedForkDestination = (app: APP_NAMES, candidates: (URL | undefined)[]): ForkDestination => {
    const forkUrl = getForkUrl(app);
    for (const url of candidates) {
        if (!url) {
            continue;
        }
        const redirectUrl =
            url.origin === forkUrl.origin
                ? { consent: undefined }
                : getValidatedRedirectUrl({ redirectUrl: url, url: forkUrl, app });
        if (
            redirectUrl &&
            (redirectUrl.consent || url.pathname === FORK_PATH || FORK_ENTRY_PATHS[app]?.includes(url.pathname))
        ) {
            return { url: new URL(url), consent: redirectUrl.consent } as ForkDestination;
        }
    }
    return { url: forkUrl, consent: undefined } as ForkDestination;
};

/**
 * The app's deep link that `redirectUrl` asks for, a proton:// url with its query, such as the state the app matches the
 * callback on. A fork pushed to a device opens it once done, and needs no fork page, so an app without a web app can
 * have one.
 */
export const getDeepLinkHref = (app: APP_NAMES, redirectUrl: unknown) => {
    if (typeof redirectUrl !== 'string' || !URL.canParse(redirectUrl)) {
        return;
    }
    const protocol = getValidatedProtonProtocol(app, redirectUrl);
    if (protocol) {
        const url = new URL(`${protocol}//${FORK_PATH.slice(1)}`);
        url.search = new URL(redirectUrl).search;
        return url.href;
    }
};

/** What `redirectUrl` asks for: a proton:// app, or a host whose own fork page is meant when it has no path */
const getRedirectUrlDestination = (value: string, app: APP_NAMES) => {
    if (!URL.canParse(value)) {
        return;
    }
    const url = new URL(getDeepLinkHref(app, value) ?? value);
    if (url.pathname === '/') {
        url.pathname = FORK_PATH;
    }
    // Only says where the fork lands: the fork brings its own query and hash
    url.search = '';
    url.hash = '';
    return url;
};

/** What `returnUrl` asks for: a page on the app's host, with its query */
const getReturnUrlDestination = (returnUrl: ReturnUrlResult, app: APP_NAMES) => {
    const url = getForkUrl(app);
    url.pathname = returnUrl.location.pathname;
    url.search = returnUrl.location.search;
    return url;
};

/**
 * Where the fork for `app` lands: where a valid `redirectUrl` or app `returnUrl` asks for, in that order, and otherwise
 * the app's fork page. A destination the fork may not go to is ignored, so it never reaches a consent screen.
 */
export const getForkDestination = ({
    app,
    redirectUrl,
    returnUrl,
}: {
    app: APP_NAMES;
    redirectUrl: string | null | undefined;
    returnUrl: ReturnUrlResult | undefined;
}): ForkDestination =>
    getValidatedForkDestination(app, [
        redirectUrl ? getRedirectUrlDestination(redirectUrl, app) : undefined,
        returnUrl?.target === 'app' ? getReturnUrlDestination(returnUrl, app) : undefined,
    ]);

/** A destination saved as its href, validated again since storage may hold anything */
export const getSavedForkDestination = (href: unknown, app: APP_NAMES) =>
    getValidatedForkDestination(app, [typeof href === 'string' && URL.canParse(href) ? new URL(href) : undefined]);

/** The fork's url at its destination: the destination with the fork url's query added and its hash */
export const getForkUrlAtDestination = (destination: ForkDestination, forkUrl: URL) => {
    const url = new URL(destination.url);
    const searchParams = new URLSearchParams(forkUrl.search);
    url.searchParams.forEach((value, key) => searchParams.append(key, value));
    url.search = searchParams.toString();
    url.hash = forkUrl.hash;
    return url;
};
