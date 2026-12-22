import type { APP_CLIENT_IDS, APP_NAMES } from '../../constants';
import { APPS_CONFIGURATION } from '../../constants';
import { validateEmailAddress } from '../../helpers/email';
import type { ForkPayloadVersion } from './constants';
import {
    DesktopOnlyForkableApps,
    ExtraSessionForkSearchParameters,
    ForkSearchParameters,
    ForkType,
    ForkableApps,
} from './constants';

export const getValidatedApp = (app = ''): APP_NAMES | undefined => {
    if (ForkableApps.has(app as any)) {
        return app as APP_NAMES;
    }
};

export const getValidatedDesktopApp = (app = ''): APP_NAMES | undefined => {
    if (DesktopOnlyForkableApps.has(app as APP_NAMES)) {
        return app as APP_NAMES;
    }
    return getValidatedApp(app);
};

export const getValidatedLocalID = (localID = '') => {
    if (!localID) {
        return;
    }
    if (/^\d+$/.test(localID)) {
        const maybeLocalID = Number(localID);
        if (Number.isInteger(maybeLocalID) && maybeLocalID >= 0 && maybeLocalID <= 100000000) {
            return maybeLocalID;
        }
    }
};

export const getLocalIDForkSearchParameter = (searchParams: URLSearchParams) => {
    const localID = searchParams.get(ForkSearchParameters.LocalID) || '';
    return getValidatedLocalID(localID);
};

export const getValidatedRawKey = (str: string) => {
    try {
        return Uint8Array.fromBase64(str, { alphabet: 'base64url' });
    } catch (e: any) {
        return undefined;
    }
};
export const getValidatedForkType = (str: string) => {
    if (Object.values(ForkType).includes(str as ForkType)) {
        return str as ForkType;
    }
};

export const getValidatedPayloadVersion = (str: string | null): ForkPayloadVersion => {
    if (str === null) {
        return 1;
    }
    const value = Number(str);
    if (value >= 1 && value <= 3) {
        return value as ForkPayloadVersion;
    }
    return 1;
};

export const getEmailSessionForkSearchParameter = (searchParams: URLSearchParams) => {
    const email = searchParams.get(ExtraSessionForkSearchParameters.Email) || '';
    if (validateEmailAddress(email)) {
        return email.toLowerCase();
    }
};

const CLIENT_ID_PLATFORMS = [
    'web',
    'ios',
    'android',
    'apple_tv',
    'android_tv',
    'vega_tv',
    'linux',
    'windows',
    'macos',
    'browser',
    'cli',
];
const CLIENT_ID_REGEX = new RegExp(`^(${CLIENT_ID_PLATFORMS.join('|')})-[a-z]+(-[a-z]+)*$`);

/**
 * A client ID's platform and product, e.g. `web` and `docs-editor` for `web-docs-editor`. An app without a web client
 * can have a client ID without a platform, e.g. `bridge`, which is only a product.
 */
const splitClientID = (clientID: string) => {
    const index = clientID.indexOf('-');
    if (index === -1) {
        return { platform: '', product: clientID };
    }
    return { platform: clientID.slice(0, index), product: clientID.slice(index + 1) };
};

/**
 * Validates a client ID that a fork for `app` may be pushed to, from the fork url or a QR code: the app's product on any
 * platform, such as the app's native shell. A browser extension's client ID only for the extension, which gets the fork
 * by message rather than on a page. The client IDs themselves are not all known to the web clients, the API rejects
 * the ones that don't exist.
 */
export const getValidatedClientID = (clientID: string, app: APP_NAMES): APP_CLIENT_IDS | undefined => {
    if (!CLIENT_ID_REGEX.test(clientID)) {
        return;
    }
    const requested = splitClientID(clientID);
    const own = splitClientID(APPS_CONFIGURATION[app].clientID);
    if (requested.product === own.product && (requested.platform === 'browser') === (own.platform === 'browser')) {
        return clientID as APP_CLIENT_IDS;
    }
};
