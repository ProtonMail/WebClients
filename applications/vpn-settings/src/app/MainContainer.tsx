import type { FunctionComponent } from 'react';
import { useEffect, useState } from 'react';
import { Route } from 'react-router';
import { Redirect, Switch, useLocation } from 'react-router-dom';

import { c } from 'ttag';

import PasswordReminderTopBanner from '@proton/account-recovery/passwordReminder/PasswordReminderTopBanner';
import VerifyPasswordButton from '@proton/account-recovery/passwordReminder/VerifyPasswordButton';
import { SessionVerificationTopBanner } from '@proton/account-security/sessionVerification/SessionVerificationTopBanner';
import MembersAuthDevicesTopBanner from '@proton/account-security/sso/MembersAuthDevicesTopBanner';
import { useAddresses } from '@proton/account/addresses/hooks';
import { useAllSubscriptions } from '@proton/account/allSubscriptions/hooks';
import { useEntitlementChecksForOrgAndUser } from '@proton/account/entitlementCatalog/hooks';
import { useGroups } from '@proton/account/groups/hooks';
import { useOrganization } from '@proton/account/organization/hooks';
import { useIsDataRecoveryAvailable } from '@proton/account/recovery/dataRecovery';
import { getIsNonPrivateMemberRecoveryAvailable } from '@proton/account/recovery/memberRecovery';
import { useIsSessionRecoveryAvailable } from '@proton/account/recovery/sessionRecoveryHooks';
import { useReferralInfo } from '@proton/account/referralInfo/hooks';
import { useSubscription } from '@proton/account/subscription/hooks';
import { useUser } from '@proton/account/user/hooks';
import { EMPTY_ORG_PERMISSIONS } from '@proton/account/userPermissions';
import {
    AdminRolesUIState,
    useAdminRolesUI,
    useIsOrganizationOwner,
    useUserPermissions,
} from '@proton/account/userPermissions/hooks';
import { useUserSettings } from '@proton/account/userSettings/hooks';
import { ThirdPartySection } from '@proton/calendar-video-conferencing/thirdParty/ThirdPartySection';
import TopNavbarListItem from '@proton/components/components/topnavbar/TopNavbarListItem';
import DeleteSection from '@proton/components/containers/account/DeleteSection';
import EmailSubscriptionSection from '@proton/components/containers/account/EmailSubscriptionSection';
import PasswordsSection from '@proton/components/containers/account/PasswordsSection';
import TwoFactorSection from '@proton/components/containers/account/TwoFactorSection';
import PrivateAppContainer from '@proton/components/containers/app/PrivateAppContainer';
import LanguageSection, { LanguageTranslationHelp } from '@proton/components/containers/general/LanguageSection';
import PrivateHeader from '@proton/components/containers/heading/PrivateHeader';
import UserDropdown from '@proton/components/containers/heading/UserDropdown';
import PrivateMainAreaLoading from '@proton/components/containers/layout/PrivateMainAreaLoading';
import PrivateMainSettingsArea from '@proton/components/containers/layout/PrivateMainSettingsArea';
import {
    getIsSectionAvailable,
    getRoutePaths,
    getSectionPath,
    getSubroutePath,
} from '@proton/components/containers/layout/helper';
import { SettingsCardMaxWidth, SettingsLayoutVariant } from '@proton/components/containers/layout/interface';
import GiftCodeSection from '@proton/components/containers/payments/GiftCodeSection';
import SubscriptionsSection from '@proton/components/containers/payments/SubscriptionsSection';
import DashboardPageLoadTelemetry from '@proton/components/containers/payments/subscription/DashboardPageLoadTelemetry';
import { UpsellModalTelemetryProvider } from '@proton/components/containers/payments/subscription/UpsellModalTelemetryProvider';
import DashboardComparePlansCTA from '@proton/components/containers/payments/subscription/YourPlanSectionV2/DashboardComparePlansCTA';
import YourPlanSectionV2 from '@proton/components/containers/payments/subscription/YourPlanSectionV2/YourPlanSectionV2';
import { YourPlanUpsellsSectionV2 } from '@proton/components/containers/payments/subscription/YourPlanSectionV2/YourPlanUpsellsSectionV2';
import { CancelSubscriptionSection } from '@proton/components/containers/payments/subscription/cancelSubscription/CancelSubscriptionSection';
import CancelSubscriptionViaSupportSection from '@proton/components/containers/payments/subscription/cancelSubscriptionViaSupport/CancelSubscriptionViaSupportSection';
import { CancellationReminderSection } from '@proton/components/containers/payments/subscription/cancellationFlow/CancellationReminderSection';
import { CANCEL_ROUTE } from '@proton/components/containers/payments/subscription/cancellationFlow/helper';
import PrivacySection from '@proton/components/containers/privacy/PrivacySection';
import { ReferralInvitesContextProvider } from '@proton/components/containers/referral/ReferralInvitesContext';
import ReferralPageTelemetry from '@proton/components/containers/referral/components/ReferralPageTelemetry';
import { useReferralUserEligible } from '@proton/components/containers/referral/hooks/useReferralUserEligible';
import { InviteSection } from '@proton/components/containers/referral/invite/InviteSection';
import { RewardSection } from '@proton/components/containers/referral/rewards/RewardSection';
import ThemesSection from '@proton/components/containers/themes/ThemesSection';
import TopBanners from '@proton/components/containers/topBanners/TopBanners';
import LiveChatZendesk from '@proton/components/containers/zendesk/LiveChatZendesk';
import { getZendeskTags } from '@proton/components/containers/zendesk/helper';
import { useZendeskChat } from '@proton/components/containers/zendesk/useZendeskChat';
import useActiveBreakpoint from '@proton/components/hooks/useActiveBreakpoint';
import { useIsGroupOwner } from '@proton/components/hooks/useIsGroupOwner';
import { useRecoverySidebarNotification } from '@proton/components/hooks/useRecoveryIndicators';
import useShowVPNDashboard from '@proton/components/hooks/useShowVPNDashboard';
import useToggle from '@proton/hooks/useToggle';
import { OfferStartupModal } from '@proton/offers-delivery/components/OfferStartupModal';
import { OfferTopBanner } from '@proton/offers-delivery/components/OfferTopBanner';
import { useOfferNavbarEntry } from '@proton/offers-delivery/components/useOfferNavbarEntry';
import TopNavbarUpsell from '@proton/offers/topnavbar/TopNavbarUpsell';
import SSODomainUnverifiedBanner from '@proton/organization/sso/SSODomainUnverifiedBanner';
import InvoicesSection from '@proton/payments-ui/containers/invoices/InvoicesSection';
import CreditsSection from '@proton/payments-ui/containers/payments/CreditsSection';
import PlansSection from '@proton/payments-ui/containers/payments/PlansSection';
import PaymentMethodsSection from '@proton/payments-ui/containers/payments/methods/PaymentMethodsSection';
import SubscriptionModalProvider from '@proton/payments-ui/containers/payments/subscription/SubscriptionModalProvider';
import { PaymentsContextProvider } from '@proton/payments-ui/ui/context/PaymentContext';
import { AutomaticSubscriptionModal } from '@proton/payments-ui/ui/subscriptions/AutomaticSubscriptionModal';
import {
    CheckoutLinkRedirect,
    getCheckoutLinkRoutePath,
} from '@proton/payments-ui/ui/subscriptions/CheckoutLinkRedirect';
import { SafetyReviewRoute } from '@proton/safety-review/components/SafetyReviewRoute';
import { AutocompleteSettingsSearch } from '@proton/settings/SettingsSearch';
import UsernameSection from '@proton/settings/containers/account/UsernameSection';
import DigitalLegacyBanner from '@proton/settings/containers/account/dataPrivacy/DigitalLegacyBanner';
import RecoverySettingsRouter from '@proton/settings/containers/account/recovery/RecoverySettingsRouter';
import LegacySecurityRedirect from '@proton/settings/containers/account/security/LegacySecurityRedirect';
import SecuritySettingsRouter from '@proton/settings/containers/account/security/SecuritySettingsRouter';
import UpgradeVpnSection from '@proton/settings/containers/account/yourPlan/UpgradeVpnSection';
import YourPlanSection from '@proton/settings/containers/account/yourPlan/YourPlanSection';
import OrganizationSettingsRouter from '@proton/settings/containers/organization/OrganizationSettingsRouter';
import { getOrganizationAppRoutes } from '@proton/settings/containers/organization/routes';
import type {
    AccountRecoveryRouterFlags,
    Flags,
    OrganizationSettingsRouterParams,
} from '@proton/settings/router-params';
import { APPS, SECURITY_CHECKUP_PATHS, VPN_TV_PATHS } from '@proton/shared/lib/constants';
import { getIsAccountRecoveryAvailable } from '@proton/shared/lib/helpers/recovery';
import { localeCode } from '@proton/shared/lib/i18n';
import { locales } from '@proton/shared/lib/i18n/locales';
import { useFlag } from '@proton/unleash/useFlag';
import { GetStartedOnboarding } from '@proton/vpn/components/Onboarding';
import OpenVPNCredentialsSection from '@proton/vpn/components/OpenVPNCredentialsSection';
import { VPNDownloadAndInfoSection } from '@proton/vpn/components/VPNDownloadSection';
import { VpnAlsoInYourPlanSection } from '@proton/vpn/components/VpnAlsoInYourPlanSection';
import { VpnBlogSection } from '@proton/vpn/components/VpnBlogSection';
import { TVContainer } from '@proton/vpn/components/tv/containers/TVContainer';
import { NavigationProvider, useB2BAdminNavigation } from '@proton/vpn/contexts/navigation';

import { DownloadsRoute } from '../routes/downloads';
import AccountLoaderPage from './AccountLoaderPage';
import { VPNSidebar } from './VPNSidebar';
import { getRoutes } from './routes';

const SettingsSearchArea = () => {
    const { viewportWidth } = useActiveBreakpoint();
    const adminSidebarFeature = useB2BAdminNavigation();

    if (!(adminSidebarFeature.enabled && viewportWidth['>=large'])) {
        return null;
    }

    return <AutocompleteSettingsSearch options={adminSidebarFeature.settings} />;
};

const app = APPS.PROTONVPN_SETTINGS;

const MainContainerContent: FunctionComponent = () => {
    const [user] = useUser();
    const [addresses] = useAddresses();
    const [userSettings] = useUserSettings();
    const [subscription, loadingSubscription] = useSubscription();
    const [allSubscriptions = [], loadingAllSubscriptions] = useAllSubscriptions();
    const [organization, loadingOrganization] = useOrganization();
    const [{ permissions }] = useUserPermissions();
    const [isOrganizationOwner] = useIsOrganizationOwner();
    const [adminRolesUIState] = useAdminRolesUI();
    const { state: expanded, toggle: onToggleExpand, set: setExpand } = useToggle();
    const { viewportWidth } = useActiveBreakpoint();
    const location = useLocation();
    const isZoomIntegrationDisabled = useFlag('ZoomIntegrationDisabled');
    const isZoomIntegrationEnabled = !isZoomIntegrationDisabled;
    const isProtonMeetIntegrationEnabled = useFlag('NewScheduleOption');
    const isSsoForPbsEnabled = useFlag('SsoForPbs');
    const isMemberResetEnabled = useFlag('MemberResetLink');
    const isNonPrivateMemberRecoveryAvailable = getIsNonPrivateMemberRecoveryAvailable(user, isMemberResetEnabled);
    const isRetentionPoliciesEnabled = useFlag('DataRetentionPolicy');
    const isAlwaysOnVpnEnabled = useFlag('B2BAlwaysOnEnabled');
    const isCustomAdminRolesEnabled = useFlag('CustomAdminRoles');

    const [groups, loadingGroups] = useGroups();
    const { showVPNDashboard, showVPNDashboardVariant } = useShowVPNDashboard(APPS.PROTONVPN_SETTINGS);
    const [referralInfo] = useReferralInfo();
    const [{ isMnemonicAvailable, isRecoveryFileAvailable, isDataRecoveryAvailable }, loadingDataRecovery] =
        useIsDataRecoveryAvailable();
    const [isSessionRecoveryAvailable, loadingIsSessionRecoveryAvailable] = useIsSessionRecoveryAvailable();
    const recoveryNotification = useRecoverySidebarNotification();
    const [isGroupOwner, loadingIsGroupOwner] = useIsGroupOwner();
    const [entitlements, loadingEntitlements] = useEntitlementChecksForOrgAndUser();

    const { isUserEligible: isReferralProgramEnabled } = useReferralUserEligible();

    // Zendesk Chat Integration
    const { handleOpenZendeskChat, showZendeskChat, zendeskRef } = useZendeskChat(user);

    const organizationSettingsRouterParams: OrganizationSettingsRouterParams = {
        groups,
        organization,
        isGroupOwner,
        isOrganizationOwner,
        permissions: permissions ?? EMPTY_ORG_PERMISSIONS,
        memberships: [],
        isAdminRolesUIShown: adminRolesUIState !== AdminRolesUIState.Hidden,
    };

    const accountRecoveryRouterFlags: AccountRecoveryRouterFlags = {
        isAccountRecoveryAvailable: getIsAccountRecoveryAvailable(user),
        isMnemonicAvailable,
        isRecoveryFileAvailable,
        isDataRecoveryAvailable,
        isSessionRecoveryAvailable,
        // Delegated access disabled on VPN because 1) it doesn't support the account switcher, and 2) it doesn't get pass scope.
        isDelegatedAccessAvailable: false,
        isNonPrivateDelegatedAccessAvailable: false,
        isRecoveryScoreBannerAvailable: !isNonPrivateMemberRecoveryAvailable,
        isNonPrivateMemberRecoveryAvailable,
    };

    const flags: Flags = {
        canDisplayNonPrivateEmailPhone: false,
        isCategoryViewEnabled: false,
        isLumoApiEnabled: false,
        isCryptoPostQuantumOptInEnabled: false,
        isScribeEnabled: false,
        isServiceAccountsEnabled: false,
        isZoomIntegrationEnabled,
        isProtonMeetIntegrationEnabled,
        isSsoForPbsEnabled,
        isRetentionPoliciesEnabled,
        isAlwaysOnVpnEnabled,
        isReferralProgramEnabled,
        isReferralBusinessEnabled: false,
        isMemberResetEnabled,
        isCustomAdminRolesEnabled,
    };

    const vpnRoutes = getRoutes({
        user,
        addresses,
        subscription,
        allSubscriptions,
        showVPNDashboard,
        showVPNDashboardVariant: showVPNDashboardVariant.name,
        referralInfo: referralInfo.uiData,
        recoveryNotification,
        organizationSettingsRouterParams,
        flags,
        accountRecoveryRouterFlags,
    });

    const organizationAppRoutes = getOrganizationAppRoutes({
        app: APPS.PROTONVPN_SETTINGS,
        user,
        subscription,
        allSubscriptions,
        entitlements,
        flags,
        ...organizationSettingsRouterParams,
    });

    const [{ ignoreOnboarding }] = useState(() => {
        return {
            ignoreOnboarding: location.pathname !== '/downloads',
        };
    });

    useEffect(() => {
        setExpand(false);
    }, [location.pathname, location.hash]);

    const top = (
        <TopBanners app={APPS.PROTONVPN_SETTINGS}>
            <PasswordReminderTopBanner />
            <SessionVerificationTopBanner />
            <SSODomainUnverifiedBanner app={APPS.PROTONVPN_SETTINGS} />
            <MembersAuthDevicesTopBanner />
            <OfferTopBanner />
        </TopBanners>
    );

    const offerEntry = useOfferNavbarEntry();
    const offerNavbarItem = offerEntry.button && (
        <TopNavbarListItem collapsedOnDesktop={false} noShrink>
            {offerEntry.button}
        </TopNavbarListItem>
    );

    const header = (
        <PrivateHeader
            userDropdown={<UserDropdown app={app} onOpenChat={handleOpenZendeskChat} />}
            upsellButton={offerNavbarItem ?? <TopNavbarUpsell offerProps={{ ignoreOnboarding }} app={app} />}
            title={c('Title').t`Settings`}
            expanded={expanded}
            onToggleExpand={onToggleExpand}
            isSmallViewport={viewportWidth['<=small']}
            actionArea={<SettingsSearchArea />}
            onBoardingButton={<GetStartedOnboarding />}
        />
    );

    const getRedirectPath = () => {
        if (getIsSectionAvailable(vpnRoutes.dashboardV2)) {
            return `${vpnRoutes.dashboardV2.to}${location.search}${location.hash}`;
        }
        if (getIsSectionAvailable(vpnRoutes.dashboard)) {
            return `${vpnRoutes.dashboard.to}${location.search}${location.hash}`;
        }
        return vpnRoutes.downloads.to;
    };

    const redirect = (() => {
        if (
            loadingSubscription ||
            loadingAllSubscriptions ||
            loadingOrganization ||
            loadingGroups ||
            loadingEntitlements ||
            permissions === null ||
            loadingDataRecovery ||
            loadingIsSessionRecoveryAvailable ||
            loadingIsGroupOwner
        ) {
            return <PrivateMainAreaLoading />;
        }

        /**
         * Dashboard -> Subscription redirects when dashboard v2 (and subscription) is active
         */
        if (getIsSectionAvailable(vpnRoutes.subscription)) {
            if (location.pathname === vpnRoutes.dashboard.to) {
                if (location.hash === '#invoices' || location.hash === '#your-subscriptions') {
                    return <Redirect to={`${vpnRoutes.subscription.to}${location.search}${location.hash}`} />;
                }
            }
        }

        return <Redirect to={getRedirectPath()} />;
    })();

    const anyOrganizationAppRoute = getRoutePaths('', Object.values(organizationAppRoutes.routes));

    return (
        <Switch>
            <Route path={getCheckoutLinkRoutePath()}>
                <CheckoutLinkRedirect dashboardPath={vpnRoutes.dashboard.to} />
            </Route>
            <Route path={VPN_TV_PATHS}>
                <TVContainer />
            </Route>
            {/* Mounted outside of the settings layout so that the safety review gets the full page. */}
            <Route path={SECURITY_CHECKUP_PATHS.ROOT}>
                <PaymentsContextProvider>
                    <SafetyReviewRoute loader={<AccountLoaderPage />} />
                </PaymentsContextProvider>
            </Route>
            <Route path="*">
                <NavigationProvider>
                    <PrivateAppContainer
                        top={top}
                        header={header}
                        sidebar={
                            <VPNSidebar
                                routes={vpnRoutes}
                                organizationRoutes={organizationAppRoutes}
                                sidebarExpanded={expanded}
                                onSidebarToggle={onToggleExpand}
                            />
                        }
                    >
                        <OfferStartupModal />
                        {offerEntry.modal}
                        <Switch>
                            {getIsSectionAvailable(vpnRoutes.dashboardV2) && (
                                <Route path={vpnRoutes.dashboardV2.to}>
                                    <DashboardPageLoadTelemetry app={app} />
                                    <AutomaticSubscriptionModal />
                                    <UpsellModalTelemetryProvider context="account-home">
                                        <PrivateMainSettingsArea
                                            config={vpnRoutes.dashboardV2}
                                            mainAreaClass="bg-lowered settings-cards"
                                            wrapperClass="w-full p-4 lg:pt-6 xl:pt-12 max-w-custom mx-0 lg:mx-4 xl:mx-6 xxl:mx-14 transition-spacings"
                                            style={{ '--max-w-custom': SettingsCardMaxWidth.Wide }}
                                        >
                                            <YourPlanSectionV2 app={app} />
                                            <PaymentsContextProvider>
                                                <YourPlanUpsellsSectionV2 app={app} />
                                            </PaymentsContextProvider>
                                            <VPNDownloadAndInfoSection app={app} />
                                            <VpnAlsoInYourPlanSection app={app} />
                                            <VpnBlogSection />
                                        </PrivateMainSettingsArea>
                                    </UpsellModalTelemetryProvider>
                                </Route>
                            )}
                            {getIsSectionAvailable(vpnRoutes.subscription) && (
                                <Route path={vpnRoutes.subscription.to}>
                                    <AutomaticSubscriptionModal />
                                    <UpsellModalTelemetryProvider context="account-home">
                                        <PrivateMainSettingsArea
                                            config={vpnRoutes.subscription}
                                            mainAreaClass="bg-lowered settings-cards"
                                            wrapperClass="w-full p-4 lg:pt-6 xl:pt-12 max-w-custom mx-0 lg:mx-4 xl:mx-6 xxl:mx-14 transition-spacings"
                                            style={{ '--max-w-custom': SettingsCardMaxWidth.Wide }}
                                        >
                                            <YourPlanSectionV2
                                                app={app}
                                                editBillingCycle={true}
                                                cta={<DashboardComparePlansCTA />}
                                            />
                                            <SubscriptionsSection />
                                            <PaymentMethodsSection app={app} />
                                            <CreditsSection app={app} />
                                            <GiftCodeSection />
                                            <InvoicesSection app={app} />
                                            <CancelSubscriptionSection app={app} />
                                            <CancelSubscriptionViaSupportSection />
                                        </PrivateMainSettingsArea>
                                    </UpsellModalTelemetryProvider>
                                </Route>
                            )}
                            {getIsSectionAvailable(vpnRoutes.dashboard) && (
                                <Route path={vpnRoutes.dashboard.to}>
                                    <DashboardPageLoadTelemetry app={app} />
                                    <AutomaticSubscriptionModal />
                                    <PrivateMainSettingsArea config={vpnRoutes.dashboard}>
                                        <PlansSection app={app} />
                                        <YourPlanSection app={app} />
                                        <UpgradeVpnSection app={app} />
                                        <SubscriptionsSection />
                                        <PaymentMethodsSection app={app} />
                                        <CreditsSection app={app} />
                                        <GiftCodeSection />
                                        <InvoicesSection app={app} />
                                        <CancelSubscriptionSection app={app} />
                                        <CancelSubscriptionViaSupportSection />
                                    </PrivateMainSettingsArea>
                                </Route>
                            )}
                            {getIsSectionAvailable(vpnRoutes.recovery) && (
                                <Route path={vpnRoutes.recovery.to}>
                                    <RecoverySettingsRouter app={app} recovery={vpnRoutes.recovery} path="" />
                                </Route>
                            )}
                            <Route path="/account">
                                <Redirect to={vpnRoutes.account.to} />
                            </Route>
                            <Route path={vpnRoutes.account.to}>
                                <PrivateMainSettingsArea
                                    config={vpnRoutes.account}
                                    variant={SettingsLayoutVariant.Card}
                                    maxWidth={SettingsCardMaxWidth.Narrow}
                                >
                                    <UsernameSection />
                                    <PasswordsSection verifyPasswordButton={<VerifyPasswordButton />} />
                                    <>
                                        <LanguageSection locales={locales} />
                                        <LanguageTranslationHelp />
                                    </>
                                    <TwoFactorSection />
                                    <OpenVPNCredentialsSection />
                                    <EmailSubscriptionSection toggleContainerClassName="gap-4" />
                                    <DeleteSection />
                                </PrivateMainSettingsArea>
                            </Route>
                            <Route path={vpnRoutes.appearance.to}>
                                <PrivateMainSettingsArea
                                    config={vpnRoutes.appearance}
                                    variant={SettingsLayoutVariant.Card}
                                    maxWidth={SettingsCardMaxWidth.Medium}
                                >
                                    <ThemesSection />
                                </PrivateMainSettingsArea>
                            </Route>
                            {getIsSectionAvailable(vpnRoutes.security) ? (
                                <Route path={vpnRoutes.security.to}>
                                    <AutomaticSubscriptionModal />
                                    <SecuritySettingsRouter
                                        app={app}
                                        security={vpnRoutes.security}
                                        dataPrivacy={vpnRoutes.dataPrivacy}
                                        path=""
                                    />
                                </Route>
                            ) : (
                                // VPN-only SSO accounts have no Security subpage: `/security#third-party` and
                                // `#data-collection` links (emails, bookmarks) still reach Data and privacy
                                <Route exact path={vpnRoutes.security.to}>
                                    <LegacySecurityRedirect
                                        path=""
                                        security={vpnRoutes.security}
                                        dataPrivacy={vpnRoutes.dataPrivacy}
                                        fallback={redirect}
                                    />
                                </Route>
                            )}
                            <Route path={vpnRoutes.dataPrivacy.to}>
                                {/* Opens the subscription modal for links like ?type=offer */}
                                <AutomaticSubscriptionModal />
                                <PrivateMainSettingsArea
                                    config={vpnRoutes.dataPrivacy}
                                    variant={SettingsLayoutVariant.Card}
                                    maxWidth={SettingsCardMaxWidth.Narrow}
                                >
                                    <ThirdPartySection />
                                    <DigitalLegacyBanner
                                        to={getSubroutePath(
                                            getSectionPath('', vpnRoutes.recovery),
                                            vpnRoutes.recovery.subrouteGroups.advancedRecovery.subroutes
                                                .emergencyContacts
                                        )}
                                    />
                                    <PrivacySection />
                                </PrivateMainSettingsArea>
                            </Route>
                            <Route path={vpnRoutes.downloads.to}>
                                <DownloadsRoute legacyRouteConfig={vpnRoutes.downloads} />
                            </Route>
                            {getIsSectionAvailable(vpnRoutes.referral) && (
                                <Route path={vpnRoutes.referral.to}>
                                    <ReferralPageTelemetry />
                                    <ReferralInvitesContextProvider>
                                        <PrivateMainSettingsArea
                                            config={vpnRoutes.referral}
                                            variant={SettingsLayoutVariant.Card}
                                            maxWidth={SettingsCardMaxWidth.Medium}
                                        >
                                            <InviteSection />
                                            <RewardSection />
                                        </PrivateMainSettingsArea>
                                    </ReferralInvitesContextProvider>
                                </Route>
                            )}
                            <Route path={anyOrganizationAppRoute}>
                                <OrganizationSettingsRouter
                                    app={app}
                                    path=""
                                    organizationAppRoutes={organizationAppRoutes}
                                    redirect={redirect}
                                    onOpenChat={handleOpenZendeskChat}
                                    organization={organization}
                                    entitlements={entitlements}
                                />
                            </Route>
                            <Route path={`${CANCEL_ROUTE}`}>
                                <CancellationReminderSection app={APPS.PROTONVPN_SETTINGS} />
                            </Route>
                            {redirect}
                        </Switch>
                        {showZendeskChat.render && (
                            <LiveChatZendesk
                                userEmail={user.Email || userSettings?.Email?.Value}
                                tags={getZendeskTags(user, organization)}
                                zendeskRef={zendeskRef}
                                autoLaunch={showZendeskChat.autoLaunch}
                                locale={localeCode.replace('_', '-')}
                            />
                        )}
                    </PrivateAppContainer>
                </NavigationProvider>
            </Route>
        </Switch>
    );
};

const MainContainer: FunctionComponent = () => (
    <SubscriptionModalProvider app={app}>
        <MainContainerContent />
    </SubscriptionModalProvider>
);
export default MainContainer;
