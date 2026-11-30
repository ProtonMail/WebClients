import type { ReactNode } from 'react';
import { Route, Switch } from 'react-router-dom';

import { c } from 'ttag';

import UnauthenticatedApiProvider from '@proton/components/containers/api/UnauthenticatedApiProvider';
import { UNAUTHENTICATED_ROUTES } from '@proton/settings/helpers/unauthenticatedRoutes';
import { getUIDApi } from '@proton/shared/lib/api/helpers/customConfig';
import { SSO_PATHS } from '@proton/shared/lib/constants';

import AccountLoaderPage from '../AccountLoaderPage';
import { signOutAllExternalSessions } from '../lite-app/actions/sign-out/api';
import AuthDesktop from './fork/AuthDesktop';
import AuthExtension from './fork/AuthExtension';
import ExternalSSOConsumer from './fork/ExternalSSOConsumer';
import SessionLimit from './fork/SessionLimit';
import { saveForkState } from './fork/persistedForkState';
import useLocationWithoutLocale from './hooks/useLocationWithoutLocale';
import OAuthPartnersContainer from './oauthPartners/OAuthPartnersContainer';
import { PassAccountOnboarding } from './pass/PassAccountOnboarding';
import { PassExtensionOnboarding } from './pass/PassExtensionOnboarding';
import CallScheduledPage from './standalone/CallScheduledPage';
import CloseTicketContainer from './standalone/CloseTicketContainer';
import DisableAccountContainer from './standalone/DisableAccountContainer';
import EmailForwardingContainer, { EmailForwardingRequest } from './standalone/EmailForwardingContainer';
import EmailUnsubscribeContainer from './standalone/EmailUnsubscribeContainer';
import GroupInviteContainer, { GroupInviteRequest } from './standalone/GroupInviteContainer';
import GroupMembershipsContainer from './standalone/GroupMembershipsContainer';
import InboxDesktopFreeTrialEnded from './standalone/InboxDesktopFreeTrialEnded';
import RemoveEmailContainer from './standalone/RemoveEmailContainer';
import VerifyEmailContainer from './standalone/VerifyEmailContainer';
import { PublicAppContext } from './state-machine/PublicAppContext';
import { usePublicAppServices } from './state-machine/PublicAppServices';
import { runLogin } from './state-machine/runLogin';

/** The pages that render outside the public app's providers; anything else renders `children`. */
const PublicAppStandaloneRoutes = ({ children }: { children: ReactNode }) => {
    const services = usePublicAppServices();
    const location = useLocationWithoutLocale();
    const publicApp = PublicAppContext.useActorRef();
    const locationState = PublicAppContext.useSelector((state) => state.context.locationState);
    const loader = <AccountLoaderPage />;

    return (
        <Switch location={location}>
            <Route path={[SSO_PATHS.EXTERNAL_SSO_LOGIN, SSO_PATHS.EXTERNAL_SSO_REAUTH]}>
                <ExternalSSOConsumer
                    onOAuthLogin={({ token, uid }) =>
                        publicApp.send({ type: 'externalSSO.partnerSignedIn', token, uid })
                    }
                    onLogin={(data) => publicApp.send({ type: 'externalSSO.tokenReceived', ...data })}
                >
                    {loader}
                </ExternalSSOConsumer>
            </Route>
            <Route path={`${UNAUTHENTICATED_ROUTES.UNSUBSCRIBE}/:subscriptions?`}>
                <EmailUnsubscribeContainer />
            </Route>
            <Route path={`${UNAUTHENTICATED_ROUTES.EMAIL_FORWARDING}/accept`}>
                <EmailForwardingContainer request={EmailForwardingRequest.Accept} />
            </Route>
            <Route path={`${UNAUTHENTICATED_ROUTES.EMAIL_FORWARDING}/decline`}>
                <EmailForwardingContainer request={EmailForwardingRequest.Decline} />
            </Route>
            <Route path={`${UNAUTHENTICATED_ROUTES.GROUP_INVITE}/accept`}>
                <GroupInviteContainer request={GroupInviteRequest.Accept} />
            </Route>
            <Route path={`${UNAUTHENTICATED_ROUTES.GROUP_INVITE}/decline`}>
                <GroupInviteContainer request={GroupInviteRequest.Decline} />
            </Route>
            <Route path={`${UNAUTHENTICATED_ROUTES.GROUP_INVITE}/manage`}>
                <GroupMembershipsContainer />
            </Route>
            <Route path={UNAUTHENTICATED_ROUTES.CLOSE_TICKET}>
                <UnauthenticatedApiProvider unauthenticatedApi={services.unauthenticatedApi}>
                    <CloseTicketContainer />
                </UnauthenticatedApiProvider>
            </Route>
            <Route path={UNAUTHENTICATED_ROUTES.VERIFY_EMAIL}>
                <VerifyEmailContainer />
            </Route>
            <Route path={UNAUTHENTICATED_ROUTES.REMOVE_EMAIL}>
                <RemoveEmailContainer />
            </Route>
            <Route path={UNAUTHENTICATED_ROUTES.DISABLE_ACCOUNT}>
                <DisableAccountContainer />
            </Route>
            <Route path={UNAUTHENTICATED_ROUTES.TRIAL_ENDED}>
                <InboxDesktopFreeTrialEnded />
            </Route>
            <Route path={UNAUTHENTICATED_ROUTES.MSP_SETTING_UP_ACCESS}>
                <AccountLoaderPage text={c('Info').t`Setting up your access…`} />
            </Route>
            {locationState?.type === 'auth-ext' && (
                <Route path="/auth-ext">
                    <AuthExtension state={locationState.payload} />
                </Route>
            )}
            {locationState?.type === 'auth-desktop' && (
                <Route path="/auth-desktop">
                    <AuthDesktop state={locationState.payload} />
                </Route>
            )}
            {locationState?.type === 'session-limit' && (
                <Route path="/session-limit">
                    <SessionLimit
                        state={locationState.payload}
                        // The session is signed in, so Back offers it again or another account
                        onBack={() => publicApp.send({ type: 'switch.requested' })}
                        onRetry={() => runLogin(publicApp, locationState.payload.session)}
                        onSignOutOthers={(token) =>
                            // Its error shows on the page
                            getUIDApi(
                                locationState.payload.session.data.UID,
                                services.api
                            )({
                                ...signOutAllExternalSessions(token),
                                silence: true,
                            })
                        }
                        onUpgrade={() => {
                            // The upgrade shows in the same tab, the desktop apps show it in the same view: the next page
                            // load signs in with it again.
                            // shortcut: a desktop fork's key for the device's payload is stored unencrypted, encrypt it
                            // with the session's client key if it has to stay longer than the upgrade
                            const { forkState } = publicApp.getSnapshot().context;
                            if (forkState) {
                                saveForkState(forkState);
                            }
                        }}
                    />
                </Route>
            )}
            {locationState?.type === 'oauth-partners' && (
                <Route path={SSO_PATHS.OAUTH_PARTNERS}>
                    <OAuthPartnersContainer state={locationState.payload} />
                </Route>
            )}
            <Route path="/call-scheduled">
                <CallScheduledPage />
            </Route>
            <Route path={SSO_PATHS.PASS_EXTENSION_ONBOARDING}>
                <PassExtensionOnboarding />
            </Route>
            <Route path={SSO_PATHS.PASS_ACCOUNT_ONBOARDING}>
                <PassAccountOnboarding />
            </Route>
            <Route path="*">{children}</Route>
        </Switch>
    );
};

export default PublicAppStandaloneRoutes;
