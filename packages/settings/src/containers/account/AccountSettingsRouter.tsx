import type { ReactNode } from 'react';
import { Route, Switch } from 'react-router-dom';

import VerifyPasswordButton from '@proton/account-recovery/passwordReminder/VerifyPasswordButton';
import NonPrivateRecoverySection from '@proton/account-recovery/recovery/NonPrivateRecoveySection';
import SignInWithAnotherDeviceSettings from '@proton/account-recovery/recovery/SignInWithAnotherDeviceSettings';
import EasySwitchSettingsArea from '@proton/activation/src/components/SettingsArea/SettingsArea';
import { ThirdPartySection } from '@proton/calendar-video-conferencing/thirdParty/ThirdPartySection';
import SettingsMaintenanceLayoutWrapper from '@proton/components/components/maintenanceLayout/SettingsMaintenanceLayoutWrapper';
import AccessibilitySection from '@proton/components/containers/account/AccessibilitySection';
import DeleteSection from '@proton/components/containers/account/DeleteSection';
import PasswordsSection from '@proton/components/containers/account/PasswordsSection';
import TwoFactorSection from '@proton/components/containers/account/TwoFactorSection';
import GroupMembershipSection from '@proton/components/containers/account/groups/GroupMembershipSection';
import LanguageAndTimeSection from '@proton/components/containers/general/LanguageAndTimeSection';
import PrivateMainSettingsArea from '@proton/components/containers/layout/PrivateMainSettingsArea';
import { getIsSectionAvailable, getSectionPath, getSubroutePath } from '@proton/components/containers/layout/helper';
import { SettingsCardMaxWidth, SettingsLayoutVariant } from '@proton/components/containers/layout/interface';
import PassB2BDashboardOnboarding from '@proton/components/containers/pass/dashboard/PassB2BDashboardOnboarding';
import GiftCodeSection from '@proton/components/containers/payments/GiftCodeSection';
import SubscriptionsSection from '@proton/components/containers/payments/SubscriptionsSection';
import DashboardPageLoadTelemetry from '@proton/components/containers/payments/subscription/DashboardPageLoadTelemetry';
import { UpsellModalTelemetryProvider } from '@proton/components/containers/payments/subscription/UpsellModalTelemetryProvider';
import DashboardComparePlansCTA from '@proton/components/containers/payments/subscription/YourPlanSectionV2/DashboardComparePlansCTA';
import YourPlanSectionV2 from '@proton/components/containers/payments/subscription/YourPlanSectionV2/YourPlanSectionV2';
import { YourPlanUpsellsSectionV2 } from '@proton/components/containers/payments/subscription/YourPlanSectionV2/YourPlanUpsellsSectionV2';
import YourStorageSection from '@proton/components/containers/payments/subscription/YourStorageSection';
import AssistantToggle from '@proton/components/containers/payments/subscription/assistant/AssistantToggle';
import { CancelSubscriptionSection } from '@proton/components/containers/payments/subscription/cancelSubscription/CancelSubscriptionSection';
import CancelSubscriptionViaSupportSection from '@proton/components/containers/payments/subscription/cancelSubscriptionViaSupport/CancelSubscriptionViaSupportSection';
import PrivacySection from '@proton/components/containers/privacy/PrivacySection';
import { ReferralInvitesContextProvider } from '@proton/components/containers/referral/ReferralInvitesContext';
import { BusinessReferralSection } from '@proton/components/containers/referral/business/BusinessReferralSection';
import ReferralPageTelemetry from '@proton/components/containers/referral/components/ReferralPageTelemetry';
import { InviteSection } from '@proton/components/containers/referral/invite/InviteSection';
import { RewardSection } from '@proton/components/containers/referral/rewards/RewardSection';
import ThemesSection from '@proton/components/containers/themes/ThemesSection';
import { EmergencyContactSection } from '@proton/delegated-access/emergencyContact/EmergencyContactSection';
import { RecoveryContactSection } from '@proton/delegated-access/recoveryContact/RecoveryContactSection';
import InvoicesSection from '@proton/payments-ui/containers/invoices/InvoicesSection';
import CreditsSection from '@proton/payments-ui/containers/payments/CreditsSection';
import PaymentMethodsSection from '@proton/payments-ui/containers/payments/methods/PaymentMethodsSection';
import { PaymentsContextProvider } from '@proton/payments-ui/ui/context/PaymentContext';
import { AutomaticSubscriptionModal } from '@proton/payments-ui/ui/subscriptions/AutomaticSubscriptionModal';
import { APPS, type APP_NAMES } from '@proton/shared/lib/constants';
import { VPNDownloadAndInfoSection } from '@proton/vpn/components/VPNDownloadSection';
import { VpnAlsoInYourPlanSection } from '@proton/vpn/components/VpnAlsoInYourPlanSection';
import { VpnBlogSection } from '@proton/vpn/components/VpnBlogSection';

import FamilyPlanSection from './FamilyPlanSection';
import { SettingsLinkRedirect, type SettingsLinkRedirectRule } from './SettingsLinkRedirect';
import UpgradePage from './UpgradePage';
import UsernameSection from './UsernameSection';
import ApiUsageSection from './apiUsage/ApiUsageSection';
import AccountDashboard from './dashboard/dashboard';
import DigitalLegacyBanner from './dataPrivacy/DigitalLegacyBanner';
import EmailSubscriptionSettings from './notifications/EmailSubscriptionSettings';
import RecoverySettingsRouter from './recovery/RecoverySettingsRouter';
import type { getAccountAppRoutes } from './routes';
import LegacySecurityRedirect from './security/LegacySecurityRedirect';
import SecuritySettingsRouter from './security/SecuritySettingsRouter';
import YourPlanSection from './yourPlan/YourPlanSection';

const AccountSettingsRouter = ({
    redirect,
    path,
    accountAppRoutes,
    app,
}: {
    redirect: ReactNode;
    path: string;
    accountAppRoutes: ReturnType<typeof getAccountAppRoutes>;
    app: APP_NAMES;
}) => {
    const {
        routes: {
            vpnDashboardV2,
            subscription,
            dashboard,
            apiUsage,
            upgrade,
            easySwitch,
            referral,
            referralBusiness,
            recovery,
            security,
            password,
            language,
            appearance,
            notifications,
            dataPrivacy,
            groupMembership,
        },
    } = accountAppRoutes;

    if (!accountAppRoutes.available) {
        return <>{redirect}</>;
    }

    // Sections that moved off the dashboard and subscription pages, so links to their old anchors keep working
    const subscriptionLinks: SettingsLinkRedirectRule = {
        hashes: [
            '#your-subscriptions',
            '#payment-methods',
            '#credits',
            '#gift-code',
            '#invoices',
            '#cancel-subscription',
        ],
        section: subscription,
        keepHash: true,
    };
    const notificationsLinks: SettingsLinkRedirectRule = { hashes: ['#email-subscription'], section: notifications };

    return (
        <Switch>
            {getIsSectionAvailable(vpnDashboardV2) && (
                <Route path={getSectionPath(path, vpnDashboardV2)}>
                    <SettingsLinkRedirect
                        path={path}
                        rules={[notificationsLinks]}
                        loadingVariant={SettingsLayoutVariant.Card}
                    >
                        <DashboardPageLoadTelemetry app={app} />
                        <AutomaticSubscriptionModal />
                        <UpsellModalTelemetryProvider context="account-home">
                            <PrivateMainSettingsArea
                                config={vpnDashboardV2}
                                variant={SettingsLayoutVariant.Card}
                                maxWidth={SettingsCardMaxWidth.Wide}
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
                    </SettingsLinkRedirect>
                </Route>
            )}
            {/* VPN's new dashboard lives at /dashboardV2, but old /dashboard links (like "Pay invoice") still come here. */}
            {/* Send them to the right page once the user's plan has loaded. */}
            {getIsSectionAvailable(vpnDashboardV2) && (
                <Route path={getSectionPath(path, dashboard)}>
                    <SettingsLinkRedirect
                        path={path}
                        rules={[subscriptionLinks, notificationsLinks]}
                        loadingVariant={SettingsLayoutVariant.Card}
                    >
                        {redirect}
                    </SettingsLinkRedirect>
                </Route>
            )}
            {getIsSectionAvailable(dashboard) && dashboard.id === 'dashboardV2' && (
                <Route path={getSectionPath(path, dashboard)}>
                    <SettingsLinkRedirect
                        path={path}
                        rules={[subscriptionLinks, notificationsLinks]}
                        loadingVariant={SettingsLayoutVariant.Card}
                    >
                        <DashboardPageLoadTelemetry app={app} />
                        <AutomaticSubscriptionModal />
                        <PaymentsContextProvider>
                            <AccountDashboard app={app} config={dashboard} />
                        </PaymentsContextProvider>
                    </SettingsLinkRedirect>
                </Route>
            )}
            {getIsSectionAvailable(apiUsage) && (app === APPS.PROTONLUMO || app === APPS.PROTONTRANSLATE) && (
                <Route path={getSectionPath(path, apiUsage)}>
                    <PrivateMainSettingsArea config={apiUsage}>
                        <ApiUsageSection app={app} />
                    </PrivateMainSettingsArea>
                </Route>
            )}
            {getIsSectionAvailable(subscription) && (
                <Route path={getSectionPath(path, subscription)}>
                    <SettingsLinkRedirect
                        path={path}
                        rules={[notificationsLinks]}
                        loadingVariant={SettingsLayoutVariant.Card}
                    >
                        <AutomaticSubscriptionModal />
                        <UpsellModalTelemetryProvider context="account-home">
                            <PrivateMainSettingsArea
                                config={subscription}
                                variant={SettingsLayoutVariant.Card}
                                maxWidth={SettingsCardMaxWidth.Wide}
                            >
                                <YourPlanSectionV2
                                    app={app}
                                    editBillingCycle={true}
                                    cta={<DashboardComparePlansCTA />}
                                />
                                <AssistantToggle />
                                <SubscriptionsSection />
                                <PaymentMethodsSection app={app} />
                                <CreditsSection app={app} />
                                <GiftCodeSection />
                                <InvoicesSection app={app} />
                                <CancelSubscriptionSection app={app} />
                                <CancelSubscriptionViaSupportSection />
                            </PrivateMainSettingsArea>
                        </UpsellModalTelemetryProvider>
                    </SettingsLinkRedirect>
                </Route>
            )}
            {getIsSectionAvailable(dashboard) && dashboard.id === 'dashboard' && (
                <Route path={getSectionPath(path, dashboard)}>
                    <SettingsLinkRedirect path={path} rules={[notificationsLinks]}>
                        <DashboardPageLoadTelemetry app={app} />
                        <AutomaticSubscriptionModal />
                        <PrivateMainSettingsArea config={dashboard}>
                            <PassB2BDashboardOnboarding app={app} />
                            <YourStorageSection app={app} />
                            <YourPlanSection app={app} />
                            <AssistantToggle />
                            <SubscriptionsSection />
                            <PaymentMethodsSection app={app} />
                            <CreditsSection app={app} />
                            <GiftCodeSection />
                            <InvoicesSection app={app} />
                            <CancelSubscriptionSection app={app} />
                            <CancelSubscriptionViaSupportSection />
                        </PrivateMainSettingsArea>
                    </SettingsLinkRedirect>
                </Route>
            )}
            {getIsSectionAvailable(upgrade) && (
                <Route path={getSectionPath(path, upgrade)}>
                    <AutomaticSubscriptionModal />
                    <UpgradePage app={app} />
                </Route>
            )}
            {getIsSectionAvailable(recovery) && (
                <Route path={getSectionPath(path, recovery)}>
                    <RecoverySettingsRouter app={app} recovery={recovery} path={path} />
                </Route>
            )}
            {getIsSectionAvailable(password) && (
                <Route path={getSectionPath(path, password)}>
                    <PrivateMainSettingsArea
                        config={password}
                        variant={SettingsLayoutVariant.Card}
                        maxWidth={SettingsCardMaxWidth.Narrow}
                    >
                        <UsernameSection />
                        <PasswordsSection verifyPasswordButton={<VerifyPasswordButton />} />
                        <TwoFactorSection />
                        {/* The following two sections are for non-private users */}
                        <NonPrivateRecoverySection />
                        <SignInWithAnotherDeviceSettings />
                        <PaymentsContextProvider>
                            <EmergencyContactSection app={app} />
                        </PaymentsContextProvider>
                        <RecoveryContactSection app={app} />
                        <FamilyPlanSection />
                        {/* Those 3 sections are here for members of family plan that don't have access to the dashboard any more */}
                        <PaymentMethodsSection app={app} />
                        <CreditsSection app={app} />
                        <InvoicesSection app={app} />
                        <DeleteSection />
                    </PrivateMainSettingsArea>
                </Route>
            )}
            <Route path={getSectionPath(path, language)}>
                <PrivateMainSettingsArea
                    config={language}
                    variant={SettingsLayoutVariant.Card}
                    maxWidth={SettingsCardMaxWidth.Narrow}
                >
                    <LanguageAndTimeSection />
                </PrivateMainSettingsArea>
            </Route>
            <Route path={getSectionPath(path, appearance)}>
                <PrivateMainSettingsArea
                    config={appearance}
                    variant={SettingsLayoutVariant.Card}
                    maxWidth={SettingsCardMaxWidth.Medium}
                >
                    <ThemesSection />
                    <AccessibilitySection />
                </PrivateMainSettingsArea>
            </Route>
            {getIsSectionAvailable(notifications) && (
                <Route path={getSectionPath(path, notifications)}>
                    <EmailSubscriptionSettings config={notifications} />
                </Route>
            )}
            <Route path={getSectionPath(path, dataPrivacy)}>
                <AutomaticSubscriptionModal />
                <PrivateMainSettingsArea
                    config={dataPrivacy}
                    variant={SettingsLayoutVariant.Card}
                    maxWidth={SettingsCardMaxWidth.Narrow}
                >
                    <ThirdPartySection />
                    <DigitalLegacyBanner
                        to={getSubroutePath(
                            getSectionPath(path, recovery),
                            recovery.subrouteGroups.advancedRecovery.subroutes.emergencyContacts
                        )}
                    />
                    <PrivacySection />
                    <DeleteSection />
                </PrivateMainSettingsArea>
            </Route>
            {getIsSectionAvailable(security) ? (
                <Route path={getSectionPath(path, security)}>
                    <AutomaticSubscriptionModal />
                    <SecuritySettingsRouter app={app} security={security} dataPrivacy={dataPrivacy} path={path} />
                </Route>
            ) : (
                <Route exact path={getSectionPath(path, security)}>
                    <LegacySecurityRedirect
                        path={path}
                        security={security}
                        dataPrivacy={dataPrivacy}
                        fallback={redirect}
                    />
                </Route>
            )}
            {getIsSectionAvailable(referral) && (
                <Route exact path={getSectionPath(path, referral)}>
                    <ReferralPageTelemetry />
                    <ReferralInvitesContextProvider>
                        <PrivateMainSettingsArea
                            config={referral}
                            variant={SettingsLayoutVariant.Card}
                            maxWidth={SettingsCardMaxWidth.Medium}
                        >
                            <InviteSection />
                            <RewardSection />
                        </PrivateMainSettingsArea>
                    </ReferralInvitesContextProvider>
                </Route>
            )}
            {getIsSectionAvailable(referralBusiness) && (
                <Route path={getSectionPath(path, referralBusiness)}>
                    <ReferralPageTelemetry />
                    <ReferralInvitesContextProvider>
                        <PrivateMainSettingsArea
                            config={referralBusiness}
                            variant={SettingsLayoutVariant.Card}
                            maxWidth={SettingsCardMaxWidth.Medium}
                        >
                            <BusinessReferralSection />
                        </PrivateMainSettingsArea>
                    </ReferralInvitesContextProvider>
                </Route>
            )}
            {getIsSectionAvailable(easySwitch) && (
                <Route path={getSectionPath(path, easySwitch)}>
                    <SettingsMaintenanceLayoutWrapper
                        config={easySwitch}
                        maintenanceFlag="MaintenanceImporter"
                        variant={SettingsLayoutVariant.Card}
                        maxWidth={SettingsCardMaxWidth.Medium}
                    >
                        <EasySwitchSettingsArea config={easySwitch} app={app} />
                    </SettingsMaintenanceLayoutWrapper>
                </Route>
            )}
            {getIsSectionAvailable(groupMembership) && (
                <Route path={getSectionPath(path, groupMembership)}>
                    <PrivateMainSettingsArea
                        config={groupMembership}
                        variant={SettingsLayoutVariant.Card}
                        maxWidth={SettingsCardMaxWidth.Narrow}
                    >
                        <GroupMembershipSection />
                    </PrivateMainSettingsArea>
                </Route>
            )}
            {redirect}
        </Switch>
    );
};

export default AccountSettingsRouter;
