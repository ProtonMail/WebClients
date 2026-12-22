import { useCallback, useState } from 'react';
import { Redirect, Route, Switch } from 'react-router-dom';

import type * as H from 'history';

import UnauthenticatedApiProvider from '@proton/components/containers/api/UnauthenticatedApiProvider';
import ForceRefreshContext from '@proton/components/containers/forceRefresh/context';
import PublicAppSetup from '@proton/components/containers/publicAppSetup/PublicAppSetup';
import { VPN_TV_PATH_WITH_CODE, VPN_TV_SIGNUP_REDIRECT } from '@proton/shared/lib/constants';
import { UnleashFlagProviderWithToolbar } from '@proton/unleash/UnleashFlagProviderWithToolbar';

import bornPrivateActivatePage from '../../pages/born-private.activate';
import bornPrivateRecoveryPage from '../../pages/born-private.recovery';
import { ACCOUNT_PATHS } from '../accountPaths';
import locales from '../locales';
import AccountPublicApp from './AccountPublicApp';
import { ProductAttribution } from './ProductAttribution';
import PublicAppLoaderPage from './PublicAppLoaderPage';
import UnleashFlagStarter from './UnleashFlagStarter';
import AppSwitcherContainer from './appSwitcher/AppSwitcherContainer';
import type { OnLoginCallback } from './authSession';
import PublicAppForgotUsername from './forgotUsername/PublicAppForgotUsername';
import ConfirmDesktopForkContainer from './fork/ConfirmDesktopForkContainer';
import ConfirmForkRedirectContainer from './fork/ConfirmForkRedirectContainer';
import OAuthConfirmForkContainer from './fork/OAuthConfirmForkContainer';
import useLocationWithoutLocale from './hooks/useLocationWithoutLocale';
import JoinMagicLinkContainer from './joinMagicLink/JoinMagicLinkContainer';
import TokenRedemptionContainer from './orgJoiningLink/TokenRedemptionContainer';
import { usePublicAppAuth } from './publicAppAuth';
import ReAuthContainer from './reAuth/ReAuthContainer';
import SetupAddressContainer from './setupAddress/SetupAddressContainer';
import PublicAppSignIn from './sign-in/PublicAppSignIn';
import SessionNotificationMethodWithLumo from './sign-in/SessionNotificationMethodWithLumo';
import SigninHelpContainer from './sign-in/SigninHelpContainer';
import SignInWithAnotherDeviceContainer from './signInWithAnotherDevice/SignInWithAnotherDeviceContainer';
import PublicAppSignupInvite from './signup/PublicAppSignupInvite';
import PublicAppVpnSignup from './signup/PublicAppVpnSignup';
import SingleSignupSwitchContainer from './signup/SingleSignupSwitchContainer';
import { getBusinessReferralRedirect } from './signup/helper';
import { getProvisioningToken } from './signup/orgProvisioning';
import Activation from './signupCtx/flows/bornPrivate/activation/Activation';
import Recovery from './signupCtx/flows/bornPrivate/recovery/Recovery';
import { PublicAppContext } from './state-machine/PublicAppContext';
import { usePublicAppServices } from './state-machine/PublicAppServices';
import { loginPaths, selectSignInPath } from './state-machine/publicAppStateMachine';
import { runLogin as runMachineLogin } from './state-machine/runLogin';
import SwitchAccountContainer from './switchAccount/SwitchAccountContainer';
import { TvContainerGetVpnPlus } from './tv/TvContainerGetVpnPlus';
import { TvContainerNotSignedIn } from './tv/TvContainerNotSignedIn';
import PublicAppResetPassword from './unauthed-forgot-password/PublicAppResetPassword';

const PublicAppMainRoutes = () => {
    const services = usePublicAppServices();
    const { onPreload } = usePublicAppAuth();
    const location = useLocationWithoutLocale<{ from?: H.Location }>();
    const publicApp = PublicAppContext.useActorRef();
    const locationState = PublicAppContext.useSelector((state) => state.context.locationState);
    const productParam = PublicAppContext.useSelector((state) => state.context.productParam);
    const signInPath = PublicAppContext.useSelector(selectSignInPath);
    const loader = <PublicAppLoaderPage />;

    const runLogin: OnLoginCallback = (session) => runMachineLogin(publicApp, session);
    const [, setState] = useState(1);
    const refresh = useCallback(() => setState((i) => i + 1), []);

    return (
        <UnauthenticatedApiProvider
            unauthenticatedApi={services.unauthenticatedApi}
            sessionNotificationMethod={SessionNotificationMethodWithLumo}
        >
            <UnleashFlagProviderWithToolbar unleashClient={services.unleashClient}>
                <PublicAppSetup>
                    <ForceRefreshContext.Provider value={refresh}>
                        <AccountPublicApp
                            pathLocale={location.fullLocale}
                            location={location}
                            locales={locales}
                            onPreload={onPreload}
                            loader={loader}
                        >
                            <ProductAttribution productParam={productParam} />
                            <UnleashFlagStarter location={location} />
                            <Switch location={location}>
                                <Route path={VPN_TV_PATH_WITH_CODE}>
                                    <TvContainerNotSignedIn />
                                </Route>
                                <Route path={VPN_TV_SIGNUP_REDIRECT}>
                                    <TvContainerGetVpnPlus />
                                </Route>
                                <Route path={ACCOUNT_PATHS.JOIN_MAGIC_LINK}>
                                    <JoinMagicLinkContainer />
                                </Route>
                                <Route path={ACCOUNT_PATHS.SIGN_IN_WITH_ANOTHER_DEVICE}>
                                    <SignInWithAnotherDeviceContainer />
                                </Route>
                                <Route path={ACCOUNT_PATHS.SWITCH}>
                                    <SwitchAccountContainer />
                                </Route>
                                <Route path={ACCOUNT_PATHS.BORN_PRIVATE_ACTIVATE}>
                                    <Activation metaTags={bornPrivateActivatePage()} onLogin={runLogin} />
                                </Route>
                                <Route path={ACCOUNT_PATHS.JOIN_ORG}>
                                    <TokenRedemptionContainer />
                                </Route>
                                <Route path={ACCOUNT_PATHS.BORN_PRIVATE_RECOVERY}>
                                    <Recovery metaTags={bornPrivateRecoveryPage()} />
                                </Route>
                                <Route
                                    path={[
                                        ACCOUNT_PATHS.SIGNUP,
                                        ACCOUNT_PATHS.START,
                                        ACCOUNT_PATHS.REFERRAL_PLAN_SELECTION,
                                        ACCOUNT_PATHS.BUSINESS_REFERRAL,
                                        ACCOUNT_PATHS.BUSINESS_SIGNUP,
                                        ACCOUNT_PATHS.BUSINESS_SIGNUP_GENERIC,
                                        ACCOUNT_PATHS.CALENDAR_SIGNUP,
                                        ACCOUNT_PATHS.CALENDAR_SIGNUP_B2B,
                                        ACCOUNT_PATHS.MAIL_SIGNUP,
                                        ACCOUNT_PATHS.MAIL_SIGNUP_B2B,
                                        ACCOUNT_PATHS.DRIVE_SIGNUP,
                                        ACCOUNT_PATHS.DRIVE_SIGNUP_B2B,
                                        ACCOUNT_PATHS.DOCS_SIGNUP,
                                        ACCOUNT_PATHS.PASS_SIGNUP,
                                        ACCOUNT_PATHS.PASS_SIGNUP_B2B,
                                        ACCOUNT_PATHS.WALLET_SIGNUP,
                                        ACCOUNT_PATHS.LUMO_SIGNUP,
                                        ACCOUNT_PATHS.LUMO_SIGNUP_B2B,
                                        ACCOUNT_PATHS.TRANSLATE_SIGNUP,
                                        ACCOUNT_PATHS.MEET_SIGNUP,
                                        ACCOUNT_PATHS.MEET_SIGNUP_B2B,
                                        ACCOUNT_PATHS.SPACES_SIGNUP,
                                        ACCOUNT_PATHS.PORKBUN_SIGNUP,
                                        ACCOUNT_PATHS.PORKBUN_SIGN_IN,
                                        // A sales-provisioned link (`provisioningToken`) keeps the /vpn path but
                                        // signs up here, since this signup resolves and redeems the deal. The VPN
                                        // signup ignores the token, so links without one still go to it.
                                        ...(getProvisioningToken(location.hash)
                                            ? [ACCOUNT_PATHS.VPN_SIGNUP, ACCOUNT_PATHS.VPN_PRICING]
                                            : []),
                                        ...(getBusinessReferralRedirect(location) ? [ACCOUNT_PATHS.VPN_BUSINESS] : []),
                                    ]}
                                >
                                    <SingleSignupSwitchContainer />
                                </Route>
                                <Route path={[ACCOUNT_PATHS.VPN_SIGNUP, ACCOUNT_PATHS.VPN_PRICING]}>
                                    <PublicAppVpnSignup />
                                </Route>
                                <Route path={`${ACCOUNT_PATHS.INVITE}/:selector/:token`}>
                                    <PublicAppSignupInvite />
                                </Route>
                                <Route path={ACCOUNT_PATHS.SIGNIN_HELP}>
                                    <SigninHelpContainer />
                                </Route>
                                <Route path={ACCOUNT_PATHS.RESET_PASSWORD}>
                                    <PublicAppResetPassword />
                                </Route>
                                <Route path={ACCOUNT_PATHS.FORGOT_USERNAME}>
                                    <PublicAppForgotUsername />
                                </Route>
                                <Route path={loginPaths} exact>
                                    <PublicAppSignIn />
                                </Route>
                                {locationState?.type === 'oauth-consent' && (
                                    <Route path={ACCOUNT_PATHS.OAUTH_AUTHORIZE_CONSENT}>
                                        <OAuthConfirmForkContainer consent={locationState} />
                                    </Route>
                                )}
                                {locationState?.type === 'fork-redirect-consent' && (
                                    <Route path={ACCOUNT_PATHS.AUTHORIZE_REDIRECT_CONSENT}>
                                        <ConfirmForkRedirectContainer consent={locationState} />
                                    </Route>
                                )}
                                {locationState?.type === 'desktop-fork-consent' && (
                                    <Route path={ACCOUNT_PATHS.AUTH_DESKTOP_CONSENT}>
                                        <ConfirmDesktopForkContainer consent={locationState} />
                                    </Route>
                                )}
                                {locationState?.type === 'reauth' && (
                                    <Route path={ACCOUNT_PATHS.REAUTH}>
                                        <ReAuthContainer state={locationState.payload} />
                                    </Route>
                                )}
                                {locationState?.type === 'setup-address' && (
                                    <Route path={ACCOUNT_PATHS.SETUP_ADDRESS}>
                                        <SetupAddressContainer state={locationState.payload} />
                                    </Route>
                                )}
                                {locationState?.type === 'app-switcher' && (
                                    <Route path={ACCOUNT_PATHS.APP_SWITCHER}>
                                        <AppSwitcherContainer state={locationState.payload} />
                                    </Route>
                                )}
                                <Redirect
                                    to={{
                                        pathname: signInPath,
                                        state: {
                                            ...(typeof location.state === 'object' ? location.state : {}),
                                            from: location,
                                        },
                                    }}
                                />
                            </Switch>
                        </AccountPublicApp>
                    </ForceRefreshContext.Provider>
                </PublicAppSetup>
            </UnleashFlagProviderWithToolbar>
        </UnauthenticatedApiProvider>
    );
};

export default PublicAppMainRoutes;
