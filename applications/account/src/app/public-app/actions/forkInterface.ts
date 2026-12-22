import type { QRCodePayload } from '@proton/account/signInWithAnotherDevice/qrCodePayload';
import { isExtension } from '@proton/shared/lib/apps/helper';
import type { ForkDestination } from '@proton/shared/lib/authentication/fork/forkDestination';
import type { ProduceForkParametersFull } from '@proton/shared/lib/authentication/fork/produce';
import type { ExtensionApp } from '@proton/shared/lib/browser/extension';
import type { APP_NAMES } from '@proton/shared/lib/constants';

import type { OAuthClientInfo } from '../../api/oauth';
import type { OAuthProduceForkParameters } from '../fork/oauth';

export enum SSOType {
    OAuth = 0,
    Proton = 1,
}

export type OAuthData = OAuthProduceForkParameters & {
    clientInfo: OAuthClientInfo;
};

/** How the fork gets to the app, decided once when the fork url is read */
export type ForkDelivery =
    /** In the url of the destination: the app's fork page, a localhost redirect or an app's deep link */
    | { type: 'page'; destination: ForkDestination }
    /** By message to the extension in this browser, the fork's app */
    | { type: 'extension'; app: ExtensionApp }
    /**
     * Pushed with the user code to the device showing the QR code. `openUrl` is the app's deep link, opened once
     * signed in.
     */
    | { type: 'device'; qrCodePayload: QRCodePayload; openUrl: string | undefined };

/** An extension gets a web fork by message, any other app at its destination */
export const getWebForkDelivery = (app: APP_NAMES, destination: ForkDestination): ForkDelivery =>
    isExtension(app) ? { type: 'extension', app } : { type: 'page', destination };

export type ProtonForkData = {
    type: SSOType.Proton;
    payload: {
        forkParameters: ProduceForkParametersFull;
        delivery: ForkDelivery;
        searchParameters?: URLSearchParams;
    };
};

export type OAuthForkData = {
    type: SSOType.OAuth;
    payload: {
        oauthData: OAuthData;
    };
};

export type ProduceForkData = OAuthForkData | ProtonForkData;
