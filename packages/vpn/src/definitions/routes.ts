import { c } from 'ttag';

import {
    getIsVideoConferencingSettingAvailable,
    getSecuritySubpagesAvailability,
} from '@proton/account/securitySettings/availability';
import { getAlwaysOnVpnPageAvailability } from '@proton/console/organization/getAlwaysOnVpnPageAvailability';
import { getGatewaysPageAvailability } from '@proton/console/organization/getGatewaysPageAvailability';
import { getSharedServersPageAvailability } from '@proton/console/organization/getSharedServersPageAvailability';
import { IcAlias } from '@proton/icons/icons/IcAlias';
import { IcArrowDownLine } from '@proton/icons/icons/IcArrowDownLine';
import { IcArrowDownToSquare } from '@proton/icons/icons/IcArrowDownToSquare';
import { IcBrandProtonVpnFilled } from '@proton/icons/icons/IcBrandProtonVpnFilled';
import { IcBrandWireguard } from '@proton/icons/icons/IcBrandWireguard';
import { IcHouse } from '@proton/icons/icons/IcHouse';
import { IcKey } from '@proton/icons/icons/IcKey';
import { IcLink } from '@proton/icons/icons/IcLink';
import { IcMonitor } from '@proton/icons/icons/IcMonitor';
import { IcPaintRoller } from '@proton/icons/icons/IcPaintRoller';
import { IcShield } from '@proton/icons/icons/IcShield';
import { IcShield2 } from '@proton/icons/icons/IcShield2';
import { IcUser } from '@proton/icons/icons/IcUser';
import { IcUsers } from '@proton/icons/icons/IcUsers';
import { applyPrefix } from '@proton/nav/api/applyPrefix';
import { defineNavigation } from '@proton/nav/api/defineNavigation';
import { findNavItemById } from '@proton/nav/api/findNavItem';
import type { NavContext } from '@proton/nav/types/models';
import type { NavDefinition, NavItemDefinition, NavItemResolved, NavResolved } from '@proton/nav/types/nav';
import type { NavDefinitionIds, NavSectionIds as SectionIds } from '@proton/nav/types/navIds';
import type { NavSectionResolved } from '@proton/nav/types/section';
import type { EntitlementChecksForOrgAndUser } from '@proton/payments/core/entitlements/interface';
import {
    type MaybeFreeSubscription,
    getHasExternalMemberCapableB2BPlan,
    getHasMemberCapablePlan,
    getHasVpnB2BPlan,
    isCancellableOnlyViaSupport,
} from '@proton/payments/core/subscription/helpers';
import type { Subscription } from '@proton/payments/core/subscription/interface';
import type { APP_NAMES } from '@proton/shared/lib/constants';
import {
    APPS,
    BRAND_NAME,
    DARK_WEB_MONITORING_NAME,
    ORGANIZATION_STATE,
    ORGANIZATION_TWOFA_SETTING,
    PRODUCT_NAMES,
    PROTON_SENTINEL_NAME,
    VPN_APP_NAME,
} from '@proton/shared/lib/constants';
import { hasOrganizationSetup, hasOrganizationSetupWithKeys } from '@proton/shared/lib/helpers/organization';
import type { Address } from '@proton/shared/lib/interfaces/Address';
import type { OrgPermissions } from '@proton/shared/lib/interfaces/UserPermission';
import { getIsBYOEAccount, getIsExternalAccount, getIsSSOVPNOnlyAccount } from '@proton/shared/lib/keys/accountType';
import { getOrganizationDenomination } from '@proton/shared/lib/organization/helper';
import { getHasSsoUpsell, getIsB2BAudienceFromPlan, getIsSsoAvailable } from '@proton/shared/lib/payments/plan/helpers';
import { isSubscriptionRenewEnabled } from '@proton/shared/lib/payments/subscription/helpers/renew';
import type { FeatureFlag } from '@proton/unleash/Flags';

type PropContext = {
    isDataRecoveryAvailable: boolean;
    isSessionRecoveryAvailable: boolean;
    appName: APP_NAMES;
    addresses?: Address[];
};

type VpnNavContext = {
    subscription: MaybeFreeSubscription;
    allSubscriptions: Subscription[];
    entitlements: EntitlementChecksForOrgAndUser;
    notifications?: Record<NavItemDefinition<NavContext>['id'], any>;
    canHaveOrganization: boolean;
    hasActiveOrganizationKey: boolean;
    hasActiveOrganization: boolean;
    needsOrgSetup: boolean;
    hasOrganizationAccess: boolean;
    organizationHasSecurityFeatures: boolean;
    flags: Partial<Record<FeatureFlag, boolean>>;
    permissions: OrgPermissions;
} & NavContext &
    PropContext;

// Which Security subpages show: the same rules as the account and VPN settings
const getSecurityAvailability = (context: VpnNavContext) =>
    getSecuritySubpagesAvailability({
        app: APPS.PROTONVPN_SETTINGS,
        user: context.user,
        addresses: context.addresses,
    });

const routesDefinition = {
    items: [
        {
            id: 'organization',
            label: () => c('Title').t`Organization`,
            isVisible: ({ context }) => context.entitlements.isVpnB2B,
            children: [
                {
                    id: 'organization.home',
                    label: () => c('Title').t`Home`,
                    to: '/dashboard',
                    icon: IcHouse,
                    isVisible: ({ context }) => context.permissions['account.dashboard.read'],
                    sections: [
                        {
                            id: 'organization.home.your-plan',
                            text: ({ context }) =>
                                context.user.hasPaidVpn ? c('Title').t`Your plan` : c('Title').t`Your current plan`,
                            to: 'subscription',
                        },
                        {
                            id: 'organization.home.upgrade',
                            text: () => c('Title').t`Upgrade your network protection with dedicated servers`,
                            to: 'upgrade',
                            isVisible: ({ context }) => context.user.isPaid && getHasVpnB2BPlan(context.subscription),
                        },
                        {
                            id: 'organization.home.your-subscriptions',
                            text: () => c('Title').t`Your subscriptions`,
                            to: 'your-subscriptions',
                            isVisible: ({ context }) => context.user.isPaid,
                        },
                        {
                            id: 'organization.home.credits',
                            text: () => c('Title').t`Credits`,
                            to: 'credits',
                        },
                        {
                            id: 'organization.home.gift-code',
                            text: () => c('Title').t`Gift code`,
                            to: 'gift-code',
                        },
                        {
                            id: 'organization.home.invoices',
                            text: () => c('Title').t`Invoices`,
                            to: 'invoices',
                        },
                        {
                            id: 'organization.home.cancel-subscription',
                            text: () => c('Title').t`Cancel subscription`,
                            to: 'cancel-subscription',
                            isVisible: ({ context }) =>
                                context.user.isPaid &&
                                isSubscriptionRenewEnabled(context.subscription) &&
                                !isCancellableOnlyViaSupport(context.subscription),
                        },
                        {
                            id: 'organization.home.cancel-via-support',
                            text: () => c('Title').t`Cancel subscription`,
                            to: 'cancel-via-support',
                            // B2B cancellation has a different flow, so we don't consider it a classic cancellable plan
                            isVisible: ({ context }) =>
                                context.user.isPaid && isCancellableOnlyViaSupport(context.subscription),
                        },
                    ],
                },
                {
                    id: 'organization.org-and-people',
                    label: () => c('Title').t`Organization and people`,
                    icon: IcUsers,
                    meta: { defaultOpen: true },
                    children: [
                        {
                            id: 'organization.org-and-people.users',
                            label: () => c('Title').t`Users`,
                            to: '/users-addresses',
                            isVisible: ({ context }) =>
                                !context.needsOrgSetup && context.permissions['account.user.read'],
                            sections: [
                                {
                                    id: 'organization.org-and-people.users.multi-user-creation',
                                    to: 'multi-user-creation',
                                    text: () => c('Title').t`Create multiple user accounts`,
                                    isVisible: ({ context }) =>
                                        !!context.organization?.RequiresKey &&
                                        !getHasExternalMemberCapableB2BPlan(context.subscription),
                                },
                            ],
                        },
                        {
                            id: 'organization.org-and-people.groups',
                            label: () => c('Title').t`Groups`,
                            to: '/user-groups',
                            isVisible: ({ context }) =>
                                !context.needsOrgSetup && context.permissions['account.group.read'],
                        },
                        {
                            id: 'organization.org-and-people.access-control',
                            label: () => c('Title').t`Access control`,
                            to: '/access-control',
                            isVisible: ({ context }) =>
                                !context.needsOrgSetup && context.permissions['account.access_control.read'],
                            sections: [
                                {
                                    id: 'organization.org-and-people.access-control.feature-access',
                                    text: () => c('Title').t`Feature access`,
                                    to: 'feature-access',
                                    isVisible: ({ context }) => {
                                        const showVideoConferenceSection =
                                            (!context.flags.ZoomIntegrationDisabled ||
                                                context.flags.NewScheduleOption) &&
                                            !getIsExternalAccount(context.user) &&
                                            (context.organization?.Settings.VideoConferencingEnabled ||
                                                !context.user.hasPaidMail);

                                        return !!showVideoConferenceSection;
                                    },
                                },
                            ],
                        },
                        {
                            id: 'organization.org-and-people.multi-user',
                            label: () => c('Title').t`Multi-user support`,
                            to: '/multi-user-support',
                            isVisible: ({ context }) =>
                                context.needsOrgSetup && context.permissions['account.organization_identity.read'],
                            sections: [
                                {
                                    id: 'organization.org-and-people.multi-user.name',
                                    to: 'name',
                                    text: () => c('Title').t`Activate multi-user support`,
                                },
                            ],
                        },
                        {
                            id: 'organization.org-and-people.organization-keys',
                            label: () => c('Title').t`Multi-user support`,
                            to: '/organization-keys',
                            isVisible: ({ context }) =>
                                !context.needsOrgSetup &&
                                !!context.organization &&
                                context.permissions['account.organization_identity.read'] &&
                                (getOrganizationDenomination(context.organization) === 'familyGroup' ||
                                    !!context.organization?.RequiresKey),

                            sections: [
                                {
                                    id: 'organization.org-and-people.organization-keys.organization',
                                    to: 'organization',
                                    text: () => c('Title').t`Customization`,
                                },
                                {
                                    id: 'organization.org-and-people.organization-keys.password-keys',
                                    text: () => c('Title').t`Organization key`,
                                    to: 'password-keys',
                                    isVisible: ({ context }) =>
                                        getHasMemberCapablePlan(context.organization, context.subscription) &&
                                        context.hasActiveOrganizationKey,
                                },
                            ],
                        },
                    ],
                },
                {
                    id: 'organization.vpn',
                    label: () => c('Title').t`VPN`,
                    icon: IcBrandProtonVpnFilled,
                    children: [
                        {
                            id: 'organization.vpn.gateways',
                            label: () => c('Title').t`Gateways`,
                            to: '/gateways',
                            isVisible: ({ context }) => getGatewaysPageAvailability(context).gateways,
                            sections: [{ id: 'organization.vpn.gateways.servers', to: 'servers' }],
                        },
                        {
                            id: 'organization.vpn.shared-servers',
                            label: () => c('Title').t`Shared servers`,
                            to: '/shared-servers',
                            isVisible: ({ context }) => getSharedServersPageAvailability(context).sharedServers,
                            sections: [{ id: 'organization.vpn.shared-servers.servers', to: 'servers' }],
                        },
                        {
                            id: 'organization.vpn.always-on',
                            label: () => c('Title').t`Always-on VPN`,
                            to: '/always-on-vpn',
                            meta: { beta: true },
                            isVisible: ({ context }) =>
                                getAlwaysOnVpnPageAvailability({
                                    ...context,
                                    isAlwaysOnVpnEnabled: !!context.flags.B2BAlwaysOnEnabled,
                                }).alwaysOnVpn,
                        },
                        {
                            id: 'organization.vpn.gateway-monitor',
                            label: () => c('Title').t`Gateway monitor`,
                            to: '/gateway-monitor',
                            isVisible: ({ context }) =>
                                context.permissions['account.activity_log.read'] &&
                                context.entitlements.hasVpnActivityMonitor &&
                                context.hasOrganizationAccess,
                            sections: [
                                {
                                    id: 'organization.vpn.gateway-monitor.vpn-connection-events',
                                    to: 'vpn-connection-events',
                                },
                            ],
                        },
                    ],
                },
                {
                    id: 'organization.security-and-compliance',
                    label: () => c('Title').t`Security and compliance`,
                    icon: IcShield,
                    to: '/authentication-security',
                    isVisible: ({ context }) =>
                        context.permissions['account.security_policy.read'] &&
                        context.hasOrganizationAccess &&
                        context.organizationHasSecurityFeatures,
                    sections: [
                        {
                            id: 'organization.security-and-compliance.sentinel',
                            to: 'sentinel',
                            text: () => c('Title').t`${PROTON_SENTINEL_NAME} for organizations`,
                            isVisible: ({ context }) =>
                                !context.needsOrgSetup || getIsB2BAudienceFromPlan(context.organization?.PlanName),
                        },
                        {
                            id: 'organization.security-and-compliance.proton-account-password-rules',
                            to: 'proton-account-password-rules',
                            text: () => c('Title').t`${BRAND_NAME} Account password rules`,
                        },
                        {
                            id: 'organization.security-and-compliance.two-factor-authentication-reminders',
                            to: 'two-factor-authentication-reminders',
                            text: () => c('Title').t`Two-factor authentication reminders`,
                        },
                        {
                            id: 'organization.security-and-compliance.two-factor-authentication-enforcement',
                            to: 'two-factor-authentication-enforcement',
                            text: () => c('Title').t`Two-factor authentication enforcement`,
                        },
                    ],
                },
                {
                    id: 'organization.sso',
                    label: () => c('Title').t`Single sign-on (SSO)`,
                    icon: IcLink,
                    to: '/single-sign-on',
                    isVisible: ({ context }) =>
                        !!(
                            context.permissions['account.sso_config.read'] &&
                            (getIsSsoAvailable({
                                hasSso: context.entitlements.hasSso,
                                subscriptions: context.allSubscriptions,
                                isSsoForPbsEnabled: !!context.flags?.SsoForPbs,
                            }) ||
                                getHasSsoUpsell(context.allSubscriptions)) &&
                            (context.hasActiveOrganization || context.hasActiveOrganizationKey)
                        ),
                },
                {
                    id: 'organization.monitoring',
                    label: () => c('Title').t`Activity monitor`,
                    icon: IcMonitor,
                    to: '/activity-monitor',
                    isVisible: ({ context }) => context.permissions['account.activity_log.read'],
                },
            ],
        },
        {
            id: 'my-account',
            label: () => c('Title').t`My account`,
            children: [
                {
                    id: 'my-account.account-and-password',
                    label: () => c('Title').t`Account and password`,
                    to: '/account-password',
                    icon: IcUser,
                    sections: [
                        {
                            id: 'my-account.my-account-and-password.two-fa',
                            text: () => c('Title').t`Two-factor authentication`,
                            to: 'two-fa',
                            isVisible: ({ context }) => !getIsSSOVPNOnlyAccount(context.user),
                        },
                        {
                            id: 'my-account.account-and-password.openvpn',
                            to: 'openvpn',
                            text: () => c('Title').t`OpenVPN username`,
                        },
                        {
                            id: 'my-account.account-and-password.news',
                            text: () => c('Title').t`Email subscriptions`,
                            to: 'news',
                            isVisible: ({ context }) => !context.user.isMember,
                        },
                        {
                            id: 'my-account.account-and-password.delete',
                            to: 'delete',
                            text: () => c('Title').t`Delete`,
                            isVisible: ({ context }) => context.user.canPay && !context.user.isMember,
                        },
                    ],
                },
                {
                    id: 'my-account.recovery',
                    label: () => c('Title').t`Recovery`,
                    to: '/recovery',
                    icon: IcKey,
                    meta: ({ context }) =>
                        context.notifications?.recovery
                            ? {
                                  hasNotifications: context.notifications.recovery.color,
                                  notificationLabel: context.notifications.recovery.label,
                              }
                            : {},
                    sections: [
                        {
                            id: 'my-account.recovery.account',
                            to: 'account',
                            text: () => c('Title').t`Account recovery`,
                        },
                        {
                            id: 'my-account.recovery.data',
                            to: 'data',
                            text: () => c('Title').t`Data recovery`,
                            isVisible: ({ context }) => context.isDataRecoveryAvailable,
                        },
                        {
                            id: 'my-account.recovery.password-reset',
                            to: 'password-reset',
                            text: () => c('Title').t`Password reset settings`,
                            isVisible: ({ context }) => context.isSessionRecoveryAvailable,
                        },
                    ],
                },
                {
                    id: 'my-account.appearance',
                    label: () => c('Title').t`Appearance`,
                    to: '/appearance',
                    icon: IcPaintRoller,
                    sections: [
                        {
                            id: 'my-account.appearance.themes',
                            text: () => c('Themes').t`Themes`,
                            to: 'themes',
                        },
                    ],
                },
                // The same Security overview and subpages as the VPN settings (SecuritySettingsRouter): the
                // overview's groups are its sections, and each subpage is a child kept out of the sidebar, for search
                {
                    id: 'my-account.security',
                    label: () => c('Title').t`Security`,
                    to: '/security',
                    icon: IcShield2,
                    isVisible: ({ context }) => Object.values(getSecurityAvailability(context)).some(Boolean),
                    sections: [
                        {
                            id: 'my-account.security.sign-in',
                            text: () => c('Title').t`Sign-in protection`,
                            to: 'sign-in',
                            isVisible: ({ context }) => {
                                const { signInRestriction, twoFactor } = getSecurityAvailability(context);
                                return signInRestriction || twoFactor;
                            },
                        },
                        {
                            id: 'my-account.security.threat-protection',
                            text: () => c('Title').t`Threat protection`,
                            to: 'threat-protection',
                            isVisible: ({ context }) => {
                                const { sentinel, breaches } = getSecurityAvailability(context);
                                return sentinel || breaches;
                            },
                        },
                        {
                            id: 'my-account.security.activity',
                            text: () => c('Title').t`Activity`,
                            to: 'activity',
                            isVisible: ({ context }) => {
                                const { devices, sessions, logs } = getSecurityAvailability(context);
                                return devices || sessions || logs;
                            },
                        },
                    ],
                    children: [
                        {
                            id: 'my-account.security.sign-in-restriction',
                            label: () => c('Title').t`Restrict sign-in`,
                            to: '/security/sign-in-restriction',
                            hideFromSidebar: true,
                            isVisible: ({ context }) => getSecurityAvailability(context).signInRestriction,
                        },
                        {
                            id: 'my-account.security.two-fa',
                            label: () => c('Title').t`Two-factor authentication`,
                            to: '/security/two-fa',
                            hideFromSidebar: true,
                            isVisible: ({ context }) => getSecurityAvailability(context).twoFactor,
                        },
                        {
                            id: 'my-account.security.sentinel',
                            label: PROTON_SENTINEL_NAME,
                            to: '/security/sentinel',
                            hideFromSidebar: true,
                            isVisible: ({ context }) => getSecurityAvailability(context).sentinel,
                        },
                        {
                            id: 'my-account.security.breaches',
                            label: DARK_WEB_MONITORING_NAME,
                            to: '/security/breaches',
                            hideFromSidebar: true,
                            isVisible: ({ context }) => getSecurityAvailability(context).breaches,
                        },
                        {
                            id: 'my-account.security.devices',
                            label: () => c('sso').t`Devices management`,
                            to: '/security/devices',
                            hideFromSidebar: true,
                            isVisible: ({ context }) => getSecurityAvailability(context).devices,
                        },
                        {
                            id: 'my-account.security.sessions',
                            label: () => c('Title').t`Session management`,
                            to: '/security/sessions',
                            hideFromSidebar: true,
                            isVisible: ({ context }) => getSecurityAvailability(context).sessions,
                        },
                        {
                            id: 'my-account.security.logs',
                            label: () => c('Title').t`Account monitor and security logs`,
                            to: '/security/logs',
                            hideFromSidebar: true,
                            isVisible: ({ context }) => getSecurityAvailability(context).logs,
                        },
                    ],
                },
                {
                    id: 'my-account.data-privacy',
                    label: () => c('Title').t`Data and privacy`,
                    to: '/data-privacy',
                    icon: IcAlias,
                    sections: [
                        {
                            id: 'my-account.data-privacy.third-party',
                            text: () => c('Title').t`Third-party apps and services`,
                            to: 'third-party',
                            isVisible: ({ context }) =>
                                getIsVideoConferencingSettingAvailable({
                                    isFeatureEnabled:
                                        !context.flags.ZoomIntegrationDisabled || !!context.flags.NewScheduleOption,
                                    user: context.user,
                                    organization: context.organization,
                                }),
                        },
                        {
                            id: 'my-account.data-privacy.data-collection',
                            text: () => c('Title').t`Data collection`,
                            to: 'data-collection',
                        },
                    ],
                },
                {
                    id: 'my-account.import-via-easy-switch',
                    label: () => c('Title').t`Import via ${PRODUCT_NAMES.EASY_SWITCH}`,
                    to: '/easy-switch',
                    icon: IcArrowDownToSquare,
                    isVisible: ({ context }) => {
                        if (context.appName !== APPS.PROTONACCOUNT) {
                            return false;
                        }

                        const isExternalUser = getIsExternalAccount(context.user);
                        const isBYOEUser = getIsBYOEAccount(context.user);
                        const isSSOUser = getIsSSOVPNOnlyAccount(context.user);

                        const showEasySwitchSection = (!isExternalUser || isBYOEUser) && !isSSOUser;
                        return showEasySwitchSection;
                    },
                    sections: [
                        {
                            id: 'my-account.import-via-easy-switch.import-list',
                            text: () => c('Title').t`Imports`,
                            to: 'import-list',
                        },
                        {
                            id: 'my-account.import-via-easy-switch.forwarding-list',
                            text: () => c('Title').t`Connected emails`,
                            to: 'forwarding-list',
                        },
                    ],
                },
            ],
        },
        {
            id: 'my-vpn',
            label: () => c('Title').t`My VPN`,
            children: [
                {
                    id: 'my-vpn.download-apps',
                    label: ({ context }) =>
                        context.appName === APPS.PROTONACCOUNT ? c('Title').t`VPN apps` : c('Title').t`Download apps`,
                    to: ({ context }) => (context.appName === APPS.PROTONACCOUNT ? '/vpn-apps' : '/downloads'),
                    icon: IcArrowDownLine,
                    sections: [
                        {
                            id: 'my-vpn.download-apps.protonvpn-clients',
                            to: 'protonvpn-clients',
                            text: () => c('Title').t`${VPN_APP_NAME} clients`,
                        },
                        {
                            id: 'my-vpn.download-apps.wireguard-configuration',
                            to: 'wireguard-configuration',
                            text: () => c('Title').t`WireGuard configuration`,
                            isVisible: ({ context }) => context.appName === APPS.PROTONVPN_SETTINGS,
                        },
                        {
                            id: 'my-vpn.download-apps.openvpn-configuration-files',
                            to: 'openvpn-configuration-files',
                            text: () => c('Title').t`OpenVPN configuration files`,
                            isVisible: ({ context }) => context.appName === APPS.PROTONVPN_SETTINGS,
                        },
                    ],
                },
                {
                    id: 'my-vpn.wireguard',
                    label: () => c('Title').t`WireGuard`,
                    to: '/WireGuard',
                    icon: IcBrandWireguard,
                    isVisible: ({ context }) => context.appName === APPS.PROTONACCOUNT,
                    sections: [
                        {
                            id: 'my-vpn.download-apps.wireguard-configuration',
                            to: 'wireguard-configuration',
                            text: () => c('Title').t`WireGuard configuration`,
                        },
                    ],
                },
                {
                    id: 'my-vpn.openvpn',
                    icon: IcKey,
                    to: '/OpenVpn',
                    label: c('Title').t`OpenVpn`,
                    isVisible: ({ context }) => context.appName === APPS.PROTONACCOUNT,
                },
            ],
        },
    ],
} as const satisfies NavDefinition<VpnNavContext>;

type Args = {
    prefix?: string;
    user: NavContext['user'];
    organization?: NavContext['organization'];
    notifications?: Record<NavItemDefinition<NavContext>['id'], any>;
    subscription: MaybeFreeSubscription;
    allSubscriptions: Subscription[];
    entitlements: EntitlementChecksForOrgAndUser;
    context: PropContext;
    flags?: Partial<Record<FeatureFlag, boolean>>;
    permissions: OrgPermissions;
};

export const resolveNavigation = ({
    prefix,
    notifications,
    user,
    subscription,
    allSubscriptions,
    entitlements,
    organization,
    flags,
    context,
    permissions,
}: Args) => {
    const isOrgActive = organization?.State === ORGANIZATION_STATE.ACTIVE;

    const canHaveOrganization = !user.isMember && !!organization;
    const hasActiveOrganizationKey = isOrgActive && hasOrganizationSetupWithKeys(organization);
    const hasActiveOrganization = isOrgActive && hasOrganizationSetup(organization);
    const hasOrganizationAccess = hasActiveOrganization || hasActiveOrganizationKey;

    const isPartOfFamily = getOrganizationDenomination(organization) === 'familyGroup';
    const needsOrgSetup = canHaveOrganization && (isPartOfFamily ? !hasActiveOrganization : !hasActiveOrganizationKey);

    const organizationHasSecurityFeatures =
        (organization && organization?.MaxMembers > 1) ||
        organization?.TwoFactorRequired !== ORGANIZATION_TWOFA_SETTING.NOT_REQUIRED;

    const nav = defineNavigation<VpnNavContext>({
        definition: routesDefinition,
        context: {
            user,
            subscription,
            allSubscriptions,
            entitlements,
            organization,
            notifications,
            canHaveOrganization,
            hasActiveOrganizationKey,
            hasActiveOrganization,
            needsOrgSetup,
            hasOrganizationAccess,
            organizationHasSecurityFeatures,
            ...context,
            flags: flags ?? {},
            permissions,
        },
    });

    return prefix ? applyPrefix(nav, prefix) : nav;
};

type NavId = NavDefinitionIds<typeof routesDefinition>;

/**
 * Given an item id, type-safe and autocomplete, finds all section ids
 * It's tied to `routesDefinition`
 *
 * @example
 * type DownloadSectionIds = NavSectionIds<'my-vpn.download-apps'>;
 * // 'my-vpn.download-apps.protonvpn-clients' | 'my-vpn.download-apps.wireguard-configuration'
 * //   | 'my-vpn.download-apps.openvpn-configuration-files'
 */
type NavSectionIds<ParentId extends NavId> = SectionIds<typeof routesDefinition, ParentId>;

/**
 * Utility type to have typed resolved nav items, otherwise its `id` would default back to string.
 *
 * @example
 * const item: NavItem<'my-vpn.download-apps'> | undefined = findNavItem(nav, 'my-vpn.download-apps');
 * item?.id;               // 'my-vpn.download-apps'                — a literal, not `string`
 * item?.sections?.[0].id; // NavSectionIds<'my-vpn.download-apps'> — a literal, not `string`
 */
interface NavItem<Id extends NavId> extends Omit<NavItemResolved, 'id' | 'sections'> {
    id: Id;
    sections: (Omit<NavSectionResolved, 'id'> & { id: NavSectionIds<Id> })[] | undefined;
}

/**
 * Adds a literal type back because a NavResolved is dynamic. TypeScript widens it since it doesn't know the final outcome.
 *
 *
 * The returned item's `id` is `Id` and each `section.id` is a {@link NavSectionIds}`<Id>` —
 * `id` is constrained to {@link NavId} for autocomplete and typo safety.
 *
 * @example
 * const downloads = findNavItem(adminSidebarFeature.nav, 'my-vpn.download-apps');
 * if (downloads) {
 *     downloads.to;               // the resolved route path
 *     downloads.sections?.[0].id; // NavSectionIds<'my-vpn.download-apps'>
 * }
 */
export const findNavItem = <Id extends NavId>(nav: NavResolved, id: Id): NavItem<Id> | undefined =>
    findNavItemById(nav, id) as NavItem<Id> | undefined;
