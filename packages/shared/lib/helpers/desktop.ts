import UAParser from 'ua-parser-js';

import { semver } from '@proton/utils/semver';

import type { APP_NAMES } from '../constants';
import { APPS } from '../constants';
import { isLinux, isMac, isWindows } from './browser';

const uaParser = new UAParser();
const ua = uaParser.getResult();

export const SUPPORTED_ELECTRON_APP: APP_NAMES[] = [
    APPS.PROTONACCOUNT,
    APPS.PROTONCALENDAR,
    APPS.PROTONMAIL,
    APPS.PROTONMEET,
];

export const isElectronApp = /electron/i.test(ua.ua);
export const isElectronOnMac = isElectronApp && isMac();
export const isElectronOnWindows = isElectronApp && isWindows();
export const isElectronOnLinux = isElectronApp && isLinux();

/* Tauri defines `window.isTauri` in every webview's main frame*/
export const isTauriApp = typeof window !== 'undefined' && (window as { isTauri?: boolean }).isTauri === true;
export const isTauriOnMac = isTauriApp && isMac();
export const isTauriOnWindows = isTauriApp && isWindows();
export const isTauriOnLinux = isTauriApp && isLinux();

export const isElectronOnSupportedApps = (app: APP_NAMES) => {
    return isElectronApp && SUPPORTED_ELECTRON_APP.includes(app);
};

export const isInboxApp = (app: APP_NAMES) =>
    app === APPS.PROTONCALENDAR || app === APPS.PROTONMAIL || app === APPS.PROTONACCOUNT;

export const isElectronOnInboxApps = (app: APP_NAMES) => isElectronApp && isInboxApp(app);

/* Electron apps built with Electron Forge will inject the `productName` and
 * `version` properties of the app's package.json in the user-agent. */
export const isElectronMail = isElectronApp && /ProtonMail/i.test(ua.ua);
export const isElectronPass = isElectronApp && /ProtonPass/i.test(ua.ua);
export const isElectronMeet = isElectronApp && /ProtonMeet/i.test(ua.ua);

/*
 * The version of the application is injected in the user-agent by Electron Forge.
 * This method works if the version uses the following format: `x.y.z`.
 */
export const electronAppVersion = ua.ua.match(
    /((ProtonMail|ProtonPass|ProtonMeet)\/)(?<version>[0-9]\.[0-9]{1,2}\.[0-9]{1,2})/i
)?.groups?.version;

export const electronRuntimeVersion = ua.browser.name === 'Electron' ? ua.browser.version : undefined;

/*
 * Compares the running Electron runtime against a minimum dotted version. Returns `false` when the
 * runtime version is unknown, so callers gating on a fix default to assuming it is absent. Only
 * meaningful when `isElectronApp` is true.
 */
export const isElectronRuntimeAtLeast = (minimum: string): boolean =>
    electronRuntimeVersion !== undefined && semver(electronRuntimeVersion) >= semver(minimum);
