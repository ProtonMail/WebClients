import { deserializeQrCodePayload } from '@proton/account/signInWithAnotherDevice/qrCodePayload';
import { isExtension } from '@proton/shared/lib/apps/helper';
import { getForkDestination } from '@proton/shared/lib/authentication/fork/forkDestination';
import {
    type ProduceForkParametersFull,
    getProduceForkParameters,
} from '@proton/shared/lib/authentication/fork/produce';
import { getValidatedClientID, getValidatedDesktopApp } from '@proton/shared/lib/authentication/fork/validation';
import {
    GetActiveSessionType,
    type GetActiveSessionsResult,
    getActiveSessions,
} from '@proton/shared/lib/authentication/persistedSessionHelper';
import { APPS } from '@proton/shared/lib/constants';
import type { Api } from '@proton/shared/lib/interfaces/Api';

import type { ProduceDesktopForkParameters } from '../actions/desktopForkInterface';
import { type ProtonForkData, SSOType } from '../actions/forkInterface';

type DesktopForkResult = {
    type: 'switch';
    payload: { fork: ProtonForkData; activeSessionsResult: GetActiveSessionsResult };
};

const getProduceDesktopForkParameters = (
    searchParams: URLSearchParams,
    hashParams: URLSearchParams
): ProduceDesktopForkParameters => {
    let queryParamApp = (searchParams.get('app') || '').toLowerCase();
    // Add 'proton-' prefix if it's not present allow to pass 'mail' instead of 'proton-mail' for example.
    if (!queryParamApp.startsWith('proton-')) {
        queryParamApp = `proton-${queryParamApp}`;
    }
    const app = getValidatedDesktopApp(queryParamApp);

    // An extension gets its fork by message in this browser, so it can't sign in from the device showing the code
    if (!app || isExtension(app)) {
        throw new Error('Invalid app specified');
    }
    const qrCodePayload = deserializeQrCodePayload(hashParams.get('payload') || '');

    // Important that the child client is one of the app's so that we show the correct context when signing in,
    // e.g. cli-pass or macos-pass for proton-pass
    if (!getValidatedClientID(qrCodePayload.childClientId, app)) {
        throw new Error('ClientID and app mismatch');
    }

    return {
        app,
        qrCodePayload,
    };
};

export const handleDesktopFork = async ({ api }: { api: Api }): Promise<DesktopForkResult> => {
    const searchParams = new URLSearchParams(window.location.search);
    const hashParams = new URLSearchParams(window.location.hash.slice(1));

    const desktopForkParameters = getProduceDesktopForkParameters(searchParams, hashParams);
    const forkParameters = getProduceForkParameters(searchParams);
    // The fork is pushed to the device, the destination is only the deep link the result page opens
    const redirectUrl = searchParams.get('redirectUrl');
    const destination = getForkDestination({ app: desktopForkParameters.app, redirectUrl, returnUrl: undefined });
    // Elsewhere an invalid destination is ignored, but a desktop app only ever sends its own deep link, so tell its
    // developers instead of signing in without opening the app
    if (redirectUrl && destination.consent !== 'desktop') {
        throw new Error('Invalid redirectUrl specified');
    }

    const activeSessionsResult = await getActiveSessions({ api, email: forkParameters.email });
    // Force the active session type to be "switch" here because we don't want the auto sign-in behavior so that the user is prompted to pick an account.
    const activeSessionsResultWithSwitch: GetActiveSessionsResult = {
        ...activeSessionsResult,
        type: GetActiveSessionType.Switch,
    };

    // Create synthetic fork parameters so that we can reuse most of the logic for standard web forks.
    const isPass = desktopForkParameters.app === APPS.PROTONPASS;
    const syntheticForkParameters: ProduceForkParametersFull = {
        ...forkParameters,
        localID: undefined,
        app: desktopForkParameters.app,
        destination,
        // Force reauth for all Pass clients, with the offline key so that sessions without one (e.g. QR sign-in) get it
        prompt: isPass ? 'login' : forkParameters.prompt,
        promptType: isPass ? 'offline' : forkParameters.promptType,
    };

    return {
        type: 'switch',
        payload: {
            fork: { type: SSOType.Proton, payload: { forkParameters: syntheticForkParameters, desktopForkParameters } },
            activeSessionsResult: activeSessionsResultWithSwitch,
        },
    } as const;
};
