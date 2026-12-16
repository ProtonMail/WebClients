import isTruthy from '@proton/utils/isTruthy';

import { getLocalIDPath, stripLocalBasenameFromPathname } from '../authentication/pathnameHelper';
import type { ExtensionApp } from '../browser/extension';
import type { APP_NAMES } from '../constants';
import { APPS, APPS_CONFIGURATION, EXTENSIONS, VPN_HOSTNAME } from '../constants';
import {
    isElectronMail,
    isElectronMeet,
    isElectronOnLinux,
    isElectronOnMac,
    isElectronOnWindows,
    isElectronPass,
    isInboxApp,
    isTauriOnLinux,
    isTauriOnMac,
    isTauriOnWindows,
} from '../helpers/desktop';
import { stripLeadingAndTrailingSlash } from '../helpers/string';
import window from '../window';

interface TargetLocation {
    hostname: string;
    protocol: string;
    port: string;
}

const getSSOAppTargetLocation = (location: TargetLocation = window.location): TargetLocation => {
    if (location.hostname === VPN_HOSTNAME) {
        return {
            hostname: 'proton.me',
            protocol: 'https:',
            port: '',
        };
    }
    return location;
};

export const getAppHref = (
    to: string,
    toApp: APP_NAMES,
    localID?: number,
    targetLocation: TargetLocation = window.location
) => {
    const { subdomain: targetSubdomain } = APPS_CONFIGURATION[toApp];
    const { hostname, protocol, port } = getSSOAppTargetLocation(targetLocation);
    const lastIndex = hostname.lastIndexOf('.');
    const secondLevelIndex = hostname.indexOf('.');
    // If there's no second level, just use the original hostname. NOTE: Does not work for tlds as .co.uk
    const secondLevelDomain = lastIndex !== secondLevelIndex ? hostname.substr(secondLevelIndex + 1) : hostname;
    const targetDomain = [targetSubdomain, secondLevelDomain].filter(isTruthy).join('.');
    const targetPort = port.length > 0 ? `:${port}` : '';

    const path = [
        targetDomain + targetPort,
        stripLeadingAndTrailingSlash(''),
        getLocalIDPath(localID),
        stripLeadingAndTrailingSlash(stripLocalBasenameFromPathname(to)),
    ]
        .filter(isTruthy)
        .join('/');

    return `${protocol}//${path}`;
};

export const getAppHrefBundle = (to: string, toApp: APP_NAMES) => {
    const path = [APPS_CONFIGURATION[toApp].publicPath, to]
        .map(stripLeadingAndTrailingSlash)
        .filter(isTruthy)
        .join('/');
    return `/${path}`;
};

type ElectronHost = typeof APPS.PROTONMAIL | typeof APPS.PROTONMEET | typeof APPS.PROTONPASS;
type DesktopPlatform = 'windows' | 'macos' | 'linux';

const getElectronHost = (): ElectronHost | undefined => {
    if (isElectronMail) {
        return APPS.PROTONMAIL;
    }
    if (isElectronPass) {
        return APPS.PROTONPASS;
    }
    if (isElectronMeet) {
        return APPS.PROTONMEET;
    }
};

const getDesktopPlatform = (): DesktopPlatform | undefined => {
    if (isElectronOnWindows || isTauriOnWindows) {
        return 'windows';
    }
    if (isElectronOnMac || isTauriOnMac) {
        return 'macos';
    }
    if (isElectronOnLinux || isTauriOnLinux) {
        return 'linux';
    }
};

const usesHostClient = (appName: APP_NAMES, host: ElectronHost) => {
    switch (host) {
        case APPS.PROTONMAIL:
            return isInboxApp(appName);
        case APPS.PROTONMEET:
            return appName === APPS.PROTONMEET || appName === APPS.PROTONACCOUNT;
        case APPS.PROTONPASS:
            return true;
    }
};

export const resolveClientID = (appName: APP_NAMES, host?: ElectronHost, platform?: DesktopPlatform): string => {
    if (host && !usesHostClient(appName, host)) {
        return APPS_CONFIGURATION[appName].clientID;
    }

    const config = APPS_CONFIGURATION[host ?? appName];
    const desktopClientID = platform && config[`${platform}ClientID`];
    return desktopClientID ?? config.clientID;
};

export const getClientID = (appName: APP_NAMES): string =>
    resolveClientID(appName, getElectronHost(), getDesktopPlatform());

export const isExtension = (appName: APP_NAMES): appName is ExtensionApp => {
    return EXTENSIONS[appName as keyof typeof EXTENSIONS] !== undefined;
};

export const getAppName = (appName: APP_NAMES) => {
    return APPS_CONFIGURATION[appName].name;
};

export const getAppShortName = (appName: APP_NAMES) => {
    return APPS_CONFIGURATION[appName].bareName;
};

export const getProduct = (appName: APP_NAMES) => {
    return APPS_CONFIGURATION[appName].product;
};
