import type { APP_CLIENT_IDS, APP_NAMES } from '../../constants';
import { APPS_CONFIGURATION } from '../../constants';
import { DesktopOnlyForkableApps } from './constants';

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
    // A client built by someone else on a Proton SDK, e.g. `external-drive`
    'external',
];
const CLIENT_ID_REGEX = new RegExp(`^(${CLIENT_ID_PLATFORMS.join('|')})-[a-z]+(-[a-z]+)*$`);
/** The only platforms of an app without a web app, see `DesktopOnlyForkableApps` */
const DESKTOP_CLIENT_ID_PLATFORMS = ['linux', 'windows', 'macos'];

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
 * by message rather than on a page. A desktop-only app's client ID only on a desktop platform. The client IDs themselves
 * are not all known to the web clients, the API rejects the ones that don't exist.
 */
export const getValidatedClientID = (clientID: string, app: APP_NAMES): APP_CLIENT_IDS | undefined => {
    if (!CLIENT_ID_REGEX.test(clientID)) {
        return;
    }
    const requested = splitClientID(clientID);
    const own = splitClientID(APPS_CONFIGURATION[app].clientID);
    if (DesktopOnlyForkableApps.has(app) && !DESKTOP_CLIENT_ID_PLATFORMS.includes(requested.platform)) {
        return;
    }
    if (requested.product === own.product && (requested.platform === 'browser') === (own.platform === 'browser')) {
        return clientID as APP_CLIENT_IDS;
    }
};
