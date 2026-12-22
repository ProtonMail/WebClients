import { signInWithAnotherDevicePush } from '@proton/account/signInWithAnotherDevice/signInWithAnotherDevicePush';
import { getForkCodeLocation, pushForkSession } from '@proton/shared/lib/api/auth';
import { getApiError } from '@proton/shared/lib/api/helpers/apiErrorHelper';
import { getUIDApi } from '@proton/shared/lib/api/helpers/customConfig';
import { getClientID, isExtension } from '@proton/shared/lib/apps/helper';
import { SessionSource } from '@proton/shared/lib/authentication/SessionInterface';
import { produceExtensionFork } from '@proton/shared/lib/authentication/fork/extension';
import { getProduceForkUrl, getShouldReAuth, produceFork } from '@proton/shared/lib/authentication/fork/produce';
import type { ForkCodeLocation, PushForkResponse } from '@proton/shared/lib/authentication/interface';
import { type APP_NAMES, APPS, HTTP_STATUS_CODE } from '@proton/shared/lib/constants';
import { API_CUSTOM_ERROR_CODES } from '@proton/shared/lib/errors';
import { getNonEmptyErrorMessage } from '@proton/shared/lib/helpers/error';
import type { Api } from '@proton/shared/lib/interfaces/Api';
import { getRequiresAddressSetup, getRequiresProtonAddressFromAdmin } from '@proton/shared/lib/keys/setupAddress';
import { canPay } from '@proton/shared/lib/user/helpers';
import noop from '@proton/utils/noop';

import { ACCOUNT_PATHS } from '../../accountPaths';
import { type OAuthLastAccess, getOAuthLastAccess } from '../../api/oauth';
import type { AuthFlows, AuthSession } from '../authSession';
import type { AuthDesktopState } from '../fork/AuthDesktop';
import type { AuthExtensionState } from '../fork/AuthExtension';
import { getIsSignInForAnotherAppOver, signOutEphemeralSession } from '../fork/ephemeralSessions';
import { produceOAuthFork } from '../fork/oauth';
import type { Paths } from '../helper';
import { getReAuthState } from '../reAuth/reauthContainerState';
import { SSOType } from './forkInterface';
import { getDeepLinkLoginResult } from './getDeepLinkLoginResult';
import { getProductDisabledLoginResult } from './getProductDisabledResult';
import { getSetupAddressLoginResult } from './getSetupAddressLoginResult';
import type { ForkSignIn, LoginResult } from './interface';

const getIsProductDisabledResult = (code: number) => {
    return [
        API_CUSTOM_ERROR_CODES.SSO_APPLICATION_INVALID,
        API_CUSTOM_ERROR_CODES.APPLICATION_BLOCKED_BY_ORG_ADMIN,
        API_CUSTOM_ERROR_CODES.APPLICATION_BLOCKED_BY_ACCESS_RESTRICTION,
    ].some((errorCode) => errorCode === code);
};

const getIsSessionLimitResult = (code: number) => {
    return code === API_CUSTOM_ERROR_CODES.SESSION_LIMIT_REACHED;
};

const getSessionLimitLoginResult = ({
    app,
    session,
    error,
}: {
    app: APP_NAMES;
    session: AuthSession;
    error: unknown;
}): LoginResult => {
    return {
        type: 'session-limit',
        location: ACCOUNT_PATHS.SESSION_LIMIT,
        payload: {
            app,
            errorMessage: getNonEmptyErrorMessage(error),
            localID: session.data.localID,
            canPay: canPay(session.data.User),
            session,
        },
    };
};

/** The API's answer for a desktop sign-in code that expired, was used or never existed */
const getIsInvalidCodeError = (e: unknown) => {
    const { status, code } = getApiError(e);
    return status === HTTP_STATUS_CODE.UNPROCESSABLE_ENTITY && code === API_CUSTOM_ERROR_CODES.NOT_FOUND;
};

/** Whether the user authenticated in each flow: with a password, SSO or a new password */
const userAuthenticatedInFlow: Record<AuthFlows, boolean> = {
    login: true,
    signup: true,
    reset: true,
    'sign-in-with-another-device': false,
    switch: false,
    'auto-resume': false,
};

/** With the paths of the pages the fork shows. */
type ProduceForkOptions = ForkSignIn & { api: Api; paths: Paths };

/** The fork's next page: a re-auth or a consent it asks for, or where the handover ended. */
const getForkLoginResult = async ({
    api: normalApi,
    data,
    session,
    paths,
    completedInterruptions,
}: ProduceForkOptions): Promise<LoginResult> => {
    const api = getUIDApi(session.data.UID, normalApi);

    if (data.type === SSOType.Proton) {
        const { forkParameters, desktopForkParameters, searchParameters } = data.payload;
        const { app, destination } = forkParameters;

        if (
            // Reauth is only triggered when the user hasn't authenticated in this flow
            !userAuthenticatedInFlow[session.flow] &&
            // The prompt comes from the fork url and does not change between passes, so without this the
            // session would be sent back to reauth every time it comes back through here
            !completedInterruptions.includes('reauth') &&
            getShouldReAuth(forkParameters, session)
        ) {
            return {
                type: 'reauth',
                location: paths.reauth,
                payload: await getReAuthState(forkParameters, session, api),
            };
        }

        // OAuth sessions are only allowed for the VPN browser extension at the moment. Throw a disallowed product error if a fork is attempted.
        if (session.data.persistedSession.source === SessionSource.Oauth && app !== APPS.PROTONVPNBROWSEREXTENSION) {
            return getProductDisabledLoginResult({ api, app, paths, session });
        }

        if (session.data.persistedSession.source === SessionSource.Msp) {
            return getProductDisabledLoginResult({ api, app, paths, session });
        }

        if (
            getRequiresAddressSetup(app, session.data.User) ||
            // Where they're told to ask their administrator
            getRequiresProtonAddressFromAdmin(app, session.data.User)
        ) {
            return getSetupAddressLoginResult({ session, app, paths, completedInterruptions });
        }

        try {
            if (isExtension(app)) {
                const childClientID = forkParameters.childClientID || getClientID(app);
                const { Selector: selector } = await api<PushForkResponse>(
                    pushForkSession({
                        ChildClientID: childClientID,
                        Independent: forkParameters.independent ? 1 : 0,
                        ForkChallenge: forkParameters.forkChallenge,
                    })
                );
                const result = await produceExtensionFork({
                    app,
                    payload: {
                        selector,
                        session: session.data,
                        forkParameters,
                    },
                });

                const state: AuthExtensionState = { ...result, app };
                return {
                    type: 'auth-ext',
                    payload: state,
                    location: ACCOUNT_PATHS.AUTH_EXTENSION,
                };
            }

            if (desktopForkParameters) {
                const getAuthDesktopResult = (result: AuthDesktopState['result']): LoginResult => ({
                    type: 'auth-desktop',
                    payload: {
                        app,
                        childClientId: desktopForkParameters.qrCodePayload.childClientId,
                        openUrl: destination.consent === 'desktop' ? destination.url.href : undefined,
                        result,
                    },
                    location: ACCOUNT_PATHS.AUTH_DESKTOP,
                });

                if (!completedInterruptions.includes('desktop-fork-consent')) {
                    const { userCode, childClientId } = desktopForkParameters.qrCodePayload;
                    // Where the device showing the code is, for the user to check; the consent works without it
                    let location: ForkCodeLocation | undefined;
                    try {
                        const { IP, CountryCode } = await api<ForkCodeLocation>({
                            ...getForkCodeLocation(userCode),
                            silence: true,
                        });
                        location = { IP, CountryCode };
                    } catch (e) {
                        // No need to ask for a sign-in that can't be pushed anymore
                        if (getIsInvalidCodeError(e)) {
                            return getAuthDesktopResult({ type: 'invalid-code' });
                        }
                    }
                    return {
                        type: 'desktop-fork-consent',
                        location: ACCOUNT_PATHS.AUTH_DESKTOP_CONSENT,
                        payload: { session, app, childClientId, location },
                    };
                }

                try {
                    await signInWithAnotherDevicePush({
                        api,
                        qrCodePayload: desktopForkParameters.qrCodePayload,
                        keyPassword: session.data.keyPassword,
                        offlineKey: session.data.offlineKey,
                        forkParameters: {
                            payloadVersion: forkParameters.payloadVersion,
                            payloadType: forkParameters.payloadType,
                        },
                    });
                    return getAuthDesktopResult({ type: 'success' });
                } catch (e) {
                    const apiError = getApiError(e);
                    // These specific errors are handled in the outside catch handler
                    if (getIsProductDisabledResult(apiError.code) || getIsSessionLimitResult(apiError.code)) {
                        throw e;
                    }
                    if (getIsInvalidCodeError(e)) {
                        return getAuthDesktopResult({ type: 'invalid-code' });
                    }
                    return getAuthDesktopResult({ type: 'error', errorMessage: getNonEmptyErrorMessage(e) });
                }
            }

            if (!completedInterruptions.includes('desktop-fork-consent') && destination.consent === 'desktop') {
                return {
                    type: 'desktop-fork-consent',
                    location: ACCOUNT_PATHS.AUTH_DESKTOP_CONSENT,
                    payload: { session, app, childClientId: forkParameters.childClientID || getClientID(app) },
                };
            }

            if (!completedInterruptions.includes('fork-redirect-consent') && destination.consent === 'redirect') {
                return {
                    type: 'fork-redirect-consent',
                    location: ACCOUNT_PATHS.AUTHORIZE_REDIRECT_CONSENT,
                    payload: {
                        session,
                        redirectUrl: destination.url.href,
                    },
                };
            }

            const produceForkPayload = await produceFork({
                api,
                session: session.data,
                forkParameters,
            });
            const url = getProduceForkUrl(produceForkPayload, forkParameters, searchParameters);

            if (destination.consent === 'desktop') {
                return getDeepLinkLoginResult(app, url.href, forkParameters.childClientID || getClientID(app));
            }

            return {
                type: 'done',
                payload: {
                    session,
                    url,
                },
            };
        } catch (e) {
            const { code } = getApiError(e);
            if (getIsProductDisabledResult(code)) {
                return getProductDisabledLoginResult({ app: forkParameters.app, session, paths, api });
            }
            if (getIsSessionLimitResult(code)) {
                return getSessionLimitLoginResult({ app: forkParameters.app, session, error: e });
            }
            throw e;
        }
    }

    if (data.type === SSOType.OAuth) {
        const { payload } = data;
        if (!completedInterruptions.includes('oauth-consent')) {
            const {
                Access: { Accepted },
            } = await api<{
                Access: OAuthLastAccess;
            }>(getOAuthLastAccess(payload.oauthData.clientID));
            if (!Accepted) {
                return {
                    type: 'oauth-consent',
                    location: ACCOUNT_PATHS.OAUTH_AUTHORIZE_CONSENT,
                    payload: {
                        data,
                        session,
                    },
                };
            }
        }
        const url = new URL(await produceOAuthFork({ api, oauthData: payload.oauthData }));
        return {
            type: 'done',
            payload: {
                session,
                url,
            },
        };
    }

    throw new Error('Unknown fork type');
};

export const getProduceForkLoginResult = async (options: ProduceForkOptions): Promise<LoginResult> => {
    const result = await getForkLoginResult(options);
    const { persistedSession } = options.session.data;
    // A browser session created only to sign in to another app doesn't outlive it, also when it's resumed after a
    // reload or an upgrade. Right after the push: the app can still pull its session from a signed-out one.
    if (persistedSession.ephemeral && getIsSignInForAnotherAppOver(result)) {
        await signOutEphemeralSession(options.api, persistedSession).catch(noop);
    }
    return result;
};
