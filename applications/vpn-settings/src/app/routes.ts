import { c } from 'ttag';

import { getIsVideoConferencingSettingAvailable } from '@proton/account/securitySettings/availability';
import type { SectionConfig, SettingsNotification } from '@proton/components/containers/layout/interface';
import { SettingsLayoutVariant } from '@proton/components/containers/layout/interface';
import { IcArrowDownLine } from '@proton/icons/icons/IcArrowDownLine';
import { IcCreditCard } from '@proton/icons/icons/IcCreditCard';
import { IcHouse } from '@proton/icons/icons/IcHouse';
import { IcMoneyBills } from '@proton/icons/icons/IcMoneyBills';
import { IcPaintRoller } from '@proton/icons/icons/IcPaintRoller';
import { IcSquaresInSquare } from '@proton/icons/icons/IcSquaresInSquare';
import { IcUserCircle } from '@proton/icons/icons/IcUserCircle';
import { isCancelSubscriptionSectionAvailable } from '@proton/payments/core/subscription/cancellable-subscriptions';
import {
    type MaybeFreeSubscription,
    getHasVpnB2BPlan,
    isCancellableOnlyViaSupport,
    isManagedExternally,
} from '@proton/payments/core/subscription/helpers';
import type { Subscription } from '@proton/payments/core/subscription/interface';
import {
    getDataPrivacySettings,
    getRecoverySettings,
    getSecuritySettings,
} from '@proton/settings/containers/account/routes';
import type {
    AccountRecoveryRouterFlags,
    Flags,
    OrganizationSettingsRouterParams,
} from '@proton/settings/router-params';
import { APPS, BRAND_NAME, VPN_APP_NAME } from '@proton/shared/lib/constants';
import type { Address } from '@proton/shared/lib/interfaces/Address';
import type { UserModel } from '@proton/shared/lib/interfaces/User';
import { getIsSSOVPNOnlyAccount } from '@proton/shared/lib/keys/accountType';
import type { VPNDashboardVariant } from '@proton/unleash/UnleashFeatureFlagsVariants';

interface Arguments {
    user: UserModel;
    addresses: Address[] | undefined;
    subscription: MaybeFreeSubscription;
    allSubscriptions: Subscription[];
    showVPNDashboard: boolean;
    showVPNDashboardVariant: VPNDashboardVariant | 'disabled' | undefined;
    recoveryNotification?: SettingsNotification;
    referralInfo: {
        refereeRewardAmount: string;
        referrerRewardAmount: string;
        maxRewardAmount: string;
    };
    organizationSettingsRouterParams: OrganizationSettingsRouterParams;
    flags: Flags;
    accountRecoveryRouterFlags: AccountRecoveryRouterFlags;
}

export const getRoutes = ({
    user,
    addresses,
    subscription,
    allSubscriptions,
    showVPNDashboard,
    showVPNDashboardVariant,
    referralInfo,
    recoveryNotification,
    organizationSettingsRouterParams,
    flags,
    accountRecoveryRouterFlags,
}: Arguments) => {
    const hasVpnB2BPlan = getHasVpnB2BPlan(subscription);
    const cancelSubscriptionAvailable = isCancelSubscriptionSectionAvailable(allSubscriptions);
    const cancellableOnlyViaSupport = isCancellableOnlyViaSupport(subscription);
    const isSSOUser = getIsSSOVPNOnlyAccount(user);
    const planIsManagedExternally = isManagedExternally(subscription);
    const credits = referralInfo.maxRewardAmount;

    const showVideoConferenceSection = getIsVideoConferencingSettingAvailable({
        isFeatureEnabled: flags.isZoomIntegrationEnabled || flags.isProtonMeetIntegrationEnabled,
        user,
        organization: organizationSettingsRouterParams.organization,
    });

    const recoverySettings = getRecoverySettings({
        recoveryNotification,
        accountRecoveryRouterFlags,
    });

    return {
        dashboardV2: {
            id: 'dashboardV2',
            text: c('Title').t`Home`,
            noTitle: true,
            to: '/dashboardV2',
            icon: IcHouse,
            available:
                showVPNDashboard && (user.isFree || user.canPay || !user.isMember || (user.isPaid && user.canPay)),
            subsections: [
                {
                    text: c('Title').t`Your plan`,
                    invisibleTitle: true,
                    id: 'YourPlanV2',
                    available: !(user.isFree && showVPNDashboardVariant === 'B'),
                },
                {
                    text: c('Title').t`Upgrade your privacy`,
                    invisibleTitle: true,
                    id: 'YourPlanUpsellsSectionV2',
                    available: user.canPay && !planIsManagedExternally,
                },
                {
                    text: c('Title').t`Downloads`,
                    invisibleTitle: true,
                    id: 'VpnDownloadAndInfoSection',
                },
                {
                    text: c('Title').t`Also in your plan`,
                    invisibleTitle: true,
                    id: 'VpnAlsoInYourPlanSection',
                },
                {
                    text: c('Title').t`Deep dive into VPN blog posts`,
                    invisibleTitle: true,
                    id: 'VpnBlogSection',
                },
            ],
        },
        subscription: {
            id: 'subscription',
            text: c('Title').t`Subscription`,
            noTitle: true,
            to: '/subscription',
            icon: IcCreditCard,
            available:
                showVPNDashboard && (user.isFree || user.canPay || !user.isMember || (user.isPaid && user.canPay)),
            subsections: [
                {
                    text: c('Title').t`Your plan`,
                    invisibleTitle: true,
                    id: 'YourPlanV2',
                },
                {
                    text: c('Title').t`Your subscriptions`,
                    id: 'your-subscriptions',
                    available: user.isPaid,
                    variant: SettingsLayoutVariant.Card,
                },
                {
                    text: c('Title').t`Payment methods`,
                    id: 'payment-methods',
                    variant: SettingsLayoutVariant.Card,
                },
                {
                    text: c('Title').t`Credits`,
                    id: 'credits',
                    variant: SettingsLayoutVariant.Card,
                },
                {
                    text: c('Title').t`Gift code`,
                    id: 'gift-code',
                    variant: SettingsLayoutVariant.Card,
                },
                {
                    text: c('Title').t`Invoices`,
                    id: 'invoices',
                    variant: SettingsLayoutVariant.Card,
                },
                {
                    text: c('Title').t`Cancel subscription`,
                    id: 'cancel-subscription',
                    available: user.isPaid && cancelSubscriptionAvailable,
                    variant: SettingsLayoutVariant.Card,
                },
                {
                    text: c('Title').t`Cancel subscription`,
                    id: 'cancel-via-support',
                    // B2B cancellation has a different flow, so we don't consider it a classic cancellable plan
                    available: user.isPaid && cancellableOnlyViaSupport,
                    variant: SettingsLayoutVariant.Card,
                },
            ],
        },
        dashboard: {
            id: 'dashboard',
            text: c('Title').t`Subscription`,
            to: '/dashboard',
            icon: IcSquaresInSquare,
            available: !showVPNDashboard && user.canPay,
            subsections: [
                {
                    text: c('Title').t`Plans`,
                    available: !user.hasPaidVpn,
                    id: 'plans',
                },
                {
                    text: !user.hasPaidVpn ? c('Title').t`Your current plan` : c('Title').t`Your plan`,
                    id: 'subscription',
                },
                {
                    text: c('Title').t`Upgrade your network protection with dedicated servers`,
                    id: 'upgrade',
                    available: user.isPaid && hasVpnB2BPlan,
                },
                {
                    text: c('Title').t`Your subscriptions`,
                    id: 'your-subscriptions',
                    available: user.isPaid,
                },
                {
                    text: c('Title').t`Payment methods`,
                    id: 'payment-methods',
                },
                {
                    text: c('Title').t`Credits`,
                    id: 'credits',
                },
                {
                    text: c('Title').t`Gift code`,
                    id: 'gift-code',
                },
                {
                    text: c('Title').t`Invoices`,
                    id: 'invoices',
                },
                {
                    text: c('Title').t`Cancel subscription`,
                    id: 'cancel-subscription',
                    available: user.isPaid && cancelSubscriptionAvailable,
                },
                {
                    text: c('Title').t`Cancel subscription`,
                    id: 'cancel-via-support',
                    // B2B cancellation has a different flow, so we don't consider it a classic cancellable plan
                    available: user.isPaid && cancellableOnlyViaSupport,
                },
            ],
        },
        recovery: recoverySettings,
        account: {
            id: 'account',
            text: c('Title').t`Account`,
            to: '/account-password',
            icon: IcUserCircle,
            subsections: [
                {
                    text: c('Title').t`User profile`,
                    invisibleTitle: true,
                    id: 'account',
                },
                {
                    text: c('Title').t`Password`,
                    invisibleTitle: true,
                    id: 'password',
                    available: !isSSOUser,
                },
                {
                    id: 'language',
                    variant: SettingsLayoutVariant.Card,
                },
                {
                    text: c('Title').t`Two-factor authentication`,
                    id: 'two-fa',
                    available: !isSSOUser,
                    variant: SettingsLayoutVariant.Card,
                    hasOwnCard: true,
                },
                {
                    text: c('Title').t`OpenVPN username`,
                    id: 'openvpn',
                    variant: SettingsLayoutVariant.Card,
                },
                {
                    text: c('Title').t`Email subscriptions`,
                    available: !user.isMember,
                    id: 'news',
                    variant: SettingsLayoutVariant.Card,
                },
                {
                    text: c('Title').t`Delete`,
                    invisibleTitle: true,
                    available: user.canPay && !user.isMember,
                    id: 'delete',
                },
            ],
        },
        appearance: {
            id: 'appearance',
            text: c('Title').t`Appearance`,
            to: '/appearance',
            icon: IcPaintRoller,
            subsections: [
                {
                    text: c('Themes').t`Themes`,
                    invisibleTitle: true,
                    id: 'themes',
                },
            ],
        },
        // The same Security overview and subpages as the account settings (SecuritySettingsRouter)
        security: getSecuritySettings({
            app: APPS.PROTONVPN_SETTINGS,
            user,
            addresses,
        }),
        // Same as the account settings, without Delete account, which VPN has on its Account page
        dataPrivacy: getDataPrivacySettings({ showVideoConferenceSection, recoverySettings }),
        downloads: {
            id: 'downloads',
            text: c('Title').t`Downloads`,
            to: '/downloads',
            icon: IcArrowDownLine,
            subsections: [
                {
                    text: c('Title').t`${VPN_APP_NAME} clients`,
                    id: 'protonvpn-clients',
                },
                {
                    text: c('Title').t`WireGuard configuration`,
                    id: 'wireguard-configuration',
                },
                {
                    text: c('Title').t`OpenVPN configuration files`,
                    id: 'openvpn-configuration-files',
                },
            ],
        },
        referral: {
            id: 'referral',
            text: c('Title').t`Refer a friend`,
            title: c('Title').t`Invite friends. Get credits.`,
            description: c('Description').t`Get up to ${credits} in credits by inviting friends to ${BRAND_NAME}.`,
            to: '/referral',
            icon: IcMoneyBills,
            available: flags.isReferralProgramEnabled,
            subsections: [
                {
                    id: 'referral-invite-section',
                },
                {
                    text: c('Title').t`Your referrals`,
                    invisibleTitle: true,
                    id: 'referral-reward-section',
                },
            ],
        },
    } satisfies Record<string, SectionConfig>;
};
