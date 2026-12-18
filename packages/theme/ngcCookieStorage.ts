import type { APP_NAMES } from '@proton/shared/lib/constants';
import { getCookie, setCookie } from '@proton/shared/lib/helpers/cookies';
import { getSecondLevelDomain } from '@proton/shared/lib/helpers/url';

import { type NgcApp, getIsNgcApp } from './ngcApps';

const NGC_COOKIE_NAME = 'NgcUplift';
const SEPARATOR = '.';

/**
 * The apps the NGC uplift applied to the last time their flags were known, shared by the apps like the theme.
 * Only used as the initial value (first paint, before the flags are known), the flags stay the source of truth.
 */
export const getStoredNgcApps = (): NgcApp[] => {
    const value = getCookie(NGC_COOKIE_NAME);
    if (!value) {
        return [];
    }
    // What is stored is not trusted: only keep the apps of the uplift
    return value.split(SEPARATOR).filter((app): app is NgcApp => getIsNgcApp(app as APP_NAMES));
};

/**
 * Whether the app had the uplift the last time. Doesn't check the cookie against the list of apps (`ngcApps`), so
 * that the boot scripts which run before the first paint don't need it.
 */
export const getIsStoredNgcApp = (app: NgcApp) => {
    return getCookie(NGC_COOKIE_NAME)?.split(SEPARATOR).includes(app) ?? false;
};

export const setStoredNgcApp = (app: NgcApp, isNgc: boolean) => {
    const apps = getStoredNgcApps();
    if (apps.includes(app) === isNgc) {
        return;
    }
    const updated = isNgc ? [...apps, app] : apps.filter((storedApp) => storedApp !== app);

    // Note: An empty list clears the cookie
    setCookie({
        cookieName: NGC_COOKIE_NAME,
        cookieValue: updated.length ? updated.join(SEPARATOR) : undefined,
        cookieDomain: getSecondLevelDomain(window.location.hostname),
        path: '/',
        expirationDate: 'max',
    });
};
