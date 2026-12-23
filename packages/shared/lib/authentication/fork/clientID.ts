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
/** The API's `platform-product(-section)` app name, see its app version `Parser` */
const CLIENT_ID_REGEX = new RegExp(`^(${CLIENT_ID_PLATFORMS.join('|')})-[a-z]+(-[a-z0-9_]{1,100})?$`);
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

/** Whether it's the app's product, or a section of it such as `lumo-cli` for `lumo`, that isn't another app's own */
const isProductOfApp = (product: string, appProduct: string) =>
    product === appProduct ||
    (product.startsWith(`${appProduct}-`) &&
        !Object.values(APPS_CONFIGURATION).some(({ clientID }) => splitClientID(clientID).product === product));

/**
 * Validates a client ID that a fork for `app` may be pushed to, from the fork url or a QR code: the app's product, or a
 * section of it, on any platform, such as the app's native shell, `macos-lumo-cli` or `external-drive-rclone`. A browser
 * extension's client ID only for the extension, which gets the fork by message rather than on a page. A desktop-only
 * app's client ID only on a desktop platform. The client IDs themselves are not all known to the web clients, the API
 * rejects the ones that don't exist.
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
    if (
        isProductOfApp(requested.product, own.product) &&
        (requested.platform === 'browser') === (own.platform === 'browser')
    ) {
        return clientID as APP_CLIENT_IDS;
    }
};
