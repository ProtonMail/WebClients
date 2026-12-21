import { getAppHref } from '@proton/shared/lib/apps/helper';
import { getSlugFromApp } from '@proton/shared/lib/apps/slugHelper';
import { ForkType } from '@proton/shared/lib/authentication/fork/constants';
import { requestFork } from '@proton/shared/lib/authentication/fork/consume';
import type { ExtraSessionForkData } from '@proton/shared/lib/authentication/interface';
import { APPS, type APP_NAMES, SSO_PATHS } from '@proton/shared/lib/constants';

export const getLoginHref = (appName: APP_NAMES) => {
    const href = getAppHref(SSO_PATHS.LOGIN, APPS.PROTONACCOUNT);
    const search = `?product=${getSlugFromApp(appName || APPS.PROTONMAIL)}&prompt=login`;
    return `${href}${search}`;
};

export const getSwitchHref = (appName: APP_NAMES) => {
    const href = getAppHref(SSO_PATHS.SWITCH, APPS.PROTONACCOUNT);
    const search = `?product=${getSlugFromApp(appName || APPS.PROTONMAIL)}`;
    return `${href}${search}`;
};

export const handleSwitchAccountFork = (
    appName: APP_NAMES,
    forkType = ForkType.SWITCH,
    extra?: ExtraSessionForkData
) => {
    return requestFork({
        fromApp: appName,
        forkType,
        // A click from a signed in app: Back from account returns to it
        navigation: 'push',
        ...(extra ? { extra } : {}),
    });
};
