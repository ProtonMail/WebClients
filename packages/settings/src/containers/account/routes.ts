import { c } from 'ttag';

import {
    getIsVideoConferencingSettingAvailable,
    getSecuritySubpagesAvailability,
} from '@proton/account/securitySettings/availability';
import { filterNews, getEmailSubscriptions } from '@proton/components/containers/account/constants/email-subscriptions';
import { getIsSectionAvailable, getIsSubrouteAvailable } from '@proton/components/containers/layout/helper';
import { SettingsLayoutVariant } from '@proton/components/containers/layout/interface';
import type {
    SectionConfig,
    SettingsNotification,
    SubrouteGroup,
    SubSectionConfig,
} from '@proton/components/containers/layout/interface';
import { getShowPassOrgSetupChecklist } from '@proton/components/containers/pass/dashboard/interface';
import { getBillingPageAvailability } from '@proton/console/billing/getBillingPageAvailability';
import { IcAlias } from '@proton/icons/icons/IcAlias';
import { IcArrowDownToSquare } from '@proton/icons/icons/IcArrowDownToSquare';
import { IcArrowUpBigLine } from '@proton/icons/icons/IcArrowUpBigLine';
import { IcBell } from '@proton/icons/icons/IcBell';
import { IcBuildings } from '@proton/icons/icons/IcBuildings';
import { IcChartLine } from '@proton/icons/icons/IcChartLine';
import { IcCreditCard } from '@proton/icons/icons/IcCreditCard';
import { IcHouse } from '@proton/icons/icons/IcHouse';
import { IcKey } from '@proton/icons/icons/IcKey';
import { IcLanguage } from '@proton/icons/icons/IcLanguage';
import { IcMoneyBills } from '@proton/icons/icons/IcMoneyBills';
import { IcPaintRoller } from '@proton/icons/icons/IcPaintRoller';
import { IcPassGroup } from '@proton/icons/icons/IcPassGroup';
import { IcShield } from '@proton/icons/icons/IcShield';
import { IcSquaresInSquare } from '@proton/icons/icons/IcSquaresInSquare';
import { IcUser } from '@proton/icons/icons/IcUser';
import { getIsLumoOrganizationAdmin } from '@proton/lumo-plans/lumoPlanState';
import { PLANS } from '@proton/payments/core/constants';
import { isCancelSubscriptionSectionAvailable } from '@proton/payments/core/subscription/cancellable-subscriptions';
import {
    getHasVpnB2BPlan,
    hasPassBasic,
    isCancellableOnlyViaSupport,
    isManagedExternally,
} from '@proton/payments/core/subscription/helpers';
import { getPlanNamesOfSubscriptions } from '@proton/payments/core/subscription/plan-names';
import { getIsLumoProductApp } from '@proton/shared/lib/authentication/apps';
import { SessionAccessTypeFlag } from '@proton/shared/lib/authentication/sessionAccessType';
import type { APP_NAMES } from '@proton/shared/lib/constants';
import {
    APPS,
    BRAND_NAME,
    DARK_WEB_MONITORING_NAME,
    PRODUCT_NAMES,
    PROTON_SENTINEL_NAME,
} from '@proton/shared/lib/constants';
import { hasBit } from '@proton/shared/lib/helpers/bitset';
import { UserType } from '@proton/shared/lib/interfaces/User';
import { getIsBYOEAccount, getIsExternalAccount, getIsSSOVPNOnlyAccount } from '@proton/shared/lib/keys/accountType';
import { getOrganizationDenomination, isOrganizationVisionary } from '@proton/shared/lib/organization/helper';
import { getIsConsumerPassPlan } from '@proton/shared/lib/payments/plan/helpers';
import { getHasStorageSplit } from '@proton/shared/lib/user/storage';

import type { AccountRecoveryRouterFlags, AccountRouterParams } from '../../router-params';
import { recoveryIds } from './recoveryIds';

function getV2DashboardSections(
    app: APP_NAMES,
    canPay: boolean,
    planIsManagedExternally: boolean,
    hasPendingInvitations: boolean
) {
    return [
        {
            text: c('Title').t`Pending invitations`,
            id: 'PendingInvitations',
            available: hasPendingInvitations,
            invisibleTitle: true,
            keywords: [
                c('familyOffer_2023:Action').t`View invitation`,
                c('account_search_index').t`Join organization`,
                c('account_search_index').t`Group plan invitation`,
            ],
        },
        {
            text: c('Title').t`Your plan`,
            invisibleTitle: true,
            id: 'YourPlan',
            keywords: [
                c('Action').t`Manage subscription`,
                c('Action').t`Edit billing cycle`,
                c('Action').t`Explore other plans`,
            ],
        },
        {
            text: c('Title').t`Compare plans`,
            invisibleTitle: true,
            id: 'YourPlanUpsell',
            available: canPay && !planIsManagedExternally,
            keywords: [
                c('Title').t`Get complete privacy coverage`,
                c('account_search_index').t`Upgrade plan`,
                c('account_search_index').t`Compare plans`,
            ],
        },
        {
            text: c('Title').t`Downloads`,
            invisibleTitle: true,
            available: !([APPS.PROTONACCOUNT, APPS.PROTONSPACES] as APP_NAMES[]).includes(app),
            id: 'DownloadAndInfo',
            keywords: [
                c('account_search_index').t`Download apps`,
                c('Download').t`Installation guide`,
                c('account_search_index').t`Desktop and mobile apps`,
            ],
        },
        {
            text: c('Title').t`Also in your plan`,
            invisibleTitle: true,
            id: 'AlsoInYourPlan',
            keywords: [
                c('Title').t`Get more from your privacy suite`,
                c('account_search_index').t`Included apps`,
                c('account_search_index').t`Privacy services`,
            ],
        },
        {
            text: c('Title').t`Deep dive into email blog posts`,
            invisibleTitle: true,
            id: 'Blog',
            available: !([APPS.PROTONACCOUNT, APPS.PROTONMEET, APPS.PROTONSPACES] as APP_NAMES[]).includes(app),
            keywords: [c('account_search_index').t`Blog articles`, c('account_search_index').t`Privacy guides`],
        },
    ];
}

function getV1DashboardSections(
    hasSplitStorage: boolean,
    showStorageSection: boolean,
    canPay: boolean,
    assistantKillSwitch: boolean,
    isPaid: boolean,
    cancelSubscriptionAvailable: boolean,
    cancellableOnlyViaSupport: boolean,
    showPassB2BOnboarding: boolean
) {
    // "Your plan" only needs its own heading when the "pass-b2b-onboarding" or "your-storage"
    // section directly above it in this list is actually rendered — otherwise "Your plan" is the
    // first section on the page and doesn't need to visually separate itself from anything.
    const isSectionAboveYourPlanRendered = showPassB2BOnboarding || (hasSplitStorage && showStorageSection);

    return [
        {
            id: 'pass-b2b-onboarding',
            available: showPassB2BOnboarding,
            keywords: [
                c('account_search_index').t`Onboarding checklist`,
                c('account_search_index').t`Pass Professional trial`,
            ],
        },
        // do not show Your Plan section for Pass users
        {
            text: hasSplitStorage ? c('Title').t`Your storage` : undefined,
            id: 'your-storage',
            available: hasSplitStorage && showStorageSection,
            keywords: [
                c('storage_split: info').t`Get more storage`,
                c('account_search_index').t`Storage usage`,
                c('account_search_index').t`Storage space`,
            ],
        },
        {
            text: isSectionAboveYourPlanRendered ? c('Title').t`Your plan` : undefined,
            id: 'your-plan',
            available: canPay,
            keywords: [
                c('Action').t`Customize plan`,
                c('Action').t`Edit billing cycle`,
                c('new_plans: Title').t`Your account's usage`,
            ],
        },
        {
            id: 'assistant-toggle',
            available: !assistantKillSwitch,
            keywords: [
                c('Info').t`${BRAND_NAME} Scribe writing assistant`,
                c('account_search_index').t`Writing assistant`,
                c('account_search_index').t`AI assistant`,
            ],
        },
        {
            text: c('Title').t`Your subscriptions`,
            id: 'your-subscriptions',
            available: isPaid && canPay,
            keywords: [
                c('Action subscription').t`Reactivate`,
                c('account_search_index').t`Subscription status`,
                c('account_search_index').t`Subscription end date`,
            ],
        },
        {
            text: c('Title').t`Payment methods`,
            id: 'payment-methods',
            available: canPay,
            keywords: [
                c('Action').t`Add credit / debit card`,
                c('Action').t`Add PayPal`,
                c('account_search_index').t`Automatic renewal`,
            ],
        },
        {
            text: c('Title').t`Credits`,
            id: 'credits',
            available: canPay,
            keywords: [c('Action').t`Add credits`, c('Credits').t`Available credits`],
        },
        {
            text: c('Title').t`Gift code`,
            id: 'gift-code',
            available: canPay,
            keywords: [c('Placeholder').t`Add gift code`, c('account_search_index').t`Redeem discount code`],
        },
        {
            text: c('Title').t`Invoices`,
            id: 'invoices',
            available: canPay,
            keywords: [
                c('Action').t`Edit billing address`,
                c('Select invoice document').t`Credit note`,
                c('Select invoice document').t`Transactions`,
            ],
        },
        {
            text: c('Title').t`Cancel subscription`,
            id: 'cancel-subscription',
            available: isPaid && canPay && cancelSubscriptionAvailable,
            keywords: [
                c('account_search_index').t`Cancel plan`,
                c('account_search_index').t`Stop subscription renewal`,
                c('account_search_index').t`Downgrade to Free`,
            ],
        },
        {
            text: c('Title').t`Cancel subscription`,
            id: 'cancel-via-support',
            available: isPaid && canPay && cancellableOnlyViaSupport,
            keywords: [
                c('Action').t`Contact us`,
                c('account_search_index').t`Cancel plan`,
                c('account_search_index').t`Customer support`,
            ],
        },
    ];
}

export const getRecoverySettings = ({
    accountRecoveryRouterFlags: {
        isRecoveryScoreBannerAvailable,
        isAccountRecoveryAvailable,
        isNonPrivateMemberRecoveryAvailable,
        isMnemonicAvailable,
        isDelegatedAccessAvailable,
        isNonPrivateDelegatedAccessAvailable,
        isRecoveryFileAvailable,
        isSessionRecoveryAvailable,
    },
    recoveryNotification,
}: {
    accountRecoveryRouterFlags: AccountRecoveryRouterFlags;
    recoveryNotification?: SettingsNotification;
}) => {
    const recoverySubrouteGroups = {
        passwordReset: {
            id: 'password-reset-options',
            title: c('Title').t`Password reset options`,
            description: isNonPrivateMemberRecoveryAvailable
                ? c('Description').t`This allows you to regain access to your ${BRAND_NAME} account.`
                : c('Description')
                      .t`This allows you to regain access to your ${BRAND_NAME} account but does not recover your encrypted data.`,
            subroutes: {
                email: {
                    id: 'email',
                    text: c('Title').t`Email verification`,
                    to: '/email',
                    variant: SettingsLayoutVariant.Card,
                    keywords: [
                        c('Status').t`Add an email address`,
                        c('account_search_index').t`Recovery email address`,
                        c('account_search_index').t`One-time code`,
                    ],
                },
                phone: {
                    id: 'phone',
                    text: c('Title').t`SMS verification`,
                    to: '/phone',
                    variant: SettingsLayoutVariant.Card,
                    keywords: [
                        c('Status').t`Add a phone number`,
                        c('account_search_index').t`Recovery phone number`,
                        c('account_search_index').t`One-time code`,
                    ],
                },
            },
        },
        dataRecovery: {
            id: 'data-recovery-options',
            title: c('Title').t`Data recovery options`,
            description: c('Description').t`How you unlock your encrypted data if you lose your password.`,
            subroutes: {
                deviceRecovery: {
                    id: 'device-backup',
                    text: c('Title').t`Device data backup`,
                    to: '/device-backup',
                    available: isRecoveryFileAvailable,
                    variant: SettingsLayoutVariant.Card,
                    keywords: [
                        c('Status').t`Available on this device`,
                        c('account_search_index').t`Encryption backup in this browser`,
                    ],
                },
                backupFile: {
                    id: 'backup-file',
                    text: c('Title').t`Recovery file`,
                    to: '/backup-file',
                    available: isRecoveryFileAvailable,
                    variant: SettingsLayoutVariant.Card,
                    keywords: [
                        c('account_search_index').t`Encryption backup file`,
                        c('account_search_index').t`Download recovery file`,
                    ],
                },
                recoveryContacts: {
                    id: 'recovery-contacts',
                    text: c('emergency_access').t`Data recovery contacts`,
                    to: '/recovery-contacts',
                    available: isDelegatedAccessAvailable,
                    variant: SettingsLayoutVariant.Card,
                    keywords: [
                        c('emergency_access').t`Add recovery contact`,
                        c('emergency_access').t`Send recovery request`,
                        c('account_search_index').t`Trusted contact`,
                    ],
                },
            },
        },
        advancedRecovery: {
            id: 'advanced-recovery-options',
            title: isNonPrivateMemberRecoveryAvailable
                ? c('Title').t`Recovery options`
                : c('Title').t`Advanced recovery options`,
            description: isNonPrivateMemberRecoveryAvailable
                ? c('Description')
                      .t`This allows you to regain access to your ${BRAND_NAME} account if you lose your password.`
                : c('Description').t`Methods that include both password reset and data recovery.`,
            subroutes: {
                phrase: {
                    id: 'phrase',
                    text: c('Title').t`Recovery phrase`,
                    to: '/phrase',
                    available: isMnemonicAvailable,
                    variant: SettingsLayoutVariant.Card,
                    keywords: [
                        c('Status').t`Generate a recovery phrase`,
                        c('account_search_index').t`12-word phrase`,
                        c('account_search_index').t`Mnemonic`,
                    ],
                },
                signedInReset: {
                    id: 'signed-in-reset',
                    text: c('Title').t`Signed-in reset`,
                    to: '/signed-in-reset',
                    available: isSessionRecoveryAvailable,
                    variant: SettingsLayoutVariant.Card,
                    keywords: [
                        c('Tooltip').t`Allow resetting your password from the account settings`,
                        c('account_search_index').t`Password reset request`,
                    ],
                },
                qrCode: {
                    id: 'qr-code',
                    text: c('Title').t`QR code sign-in`,
                    to: '/qr-code',
                    variant: SettingsLayoutVariant.Card,
                    keywords: [c('edm').t`Sign in with QR code`, c('account_search_index').t`Scan QR code`],
                },
                emergencyContacts: {
                    id: 'emergency-contacts',
                    text: c('emergency_access').t`Emergency access`,
                    to: '/emergency-contacts',
                    available: isDelegatedAccessAvailable,
                    variant: SettingsLayoutVariant.Card,
                    keywords: [
                        c('emergency_access').t`Add emergency contact`,
                        c('emergency_access').t`People who trust me`,
                        c('emergency_access').t`Wait time for access`,
                    ],
                },
                incomingEmergencyContacts: {
                    id: 'incoming-emergency-contacts',
                    text: c('emergency_access').t`Emergency access`,
                    to: '/emergency-contacts',
                    available: isNonPrivateMemberRecoveryAvailable && isNonPrivateDelegatedAccessAvailable,
                    variant: SettingsLayoutVariant.Card,
                    keywords: [c('emergency_access').t`People who trust me`],
                },
            },
        },
    } satisfies Record<string, SubrouteGroup>;

    return {
        id: 'recovery',
        text: c('Title').t`Recovery`,
        description: isNonPrivateMemberRecoveryAvailable
            ? c('Description')
                  .t`${BRAND_NAME}'s end-to-end encryption means only your administrator can unlock your data if you lose your password.`
            : c('Description')
                  .t`${BRAND_NAME}'s end-to-end encryption means only you can unlock your data. Set up recovery options now to ensure you never lose access.`,
        to: '/recovery',
        icon: IcKey,
        available: isAccountRecoveryAvailable || isNonPrivateMemberRecoveryAvailable,
        notification: recoveryNotification?.color,
        notificationLabel: recoveryNotification?.label,
        subsections: [
            {
                text: '',
                id: 'checklist',
                available: isRecoveryScoreBannerAvailable,
                keywords: [
                    c('Recovery score').t`Recoverability`,
                    c('Action').t`View recovery setup details`,
                    c('account_search_index').t`Recovery score`,
                ],
            },
            {
                text: '',
                id: 'password-reminder',
                keywords: [
                    c('Password reminder').t`Do you remember your ${BRAND_NAME} password?`,
                    c('account_search_index').t`Password reminder`,
                ],
            },
        ],
        subrouteGroups: recoverySubrouteGroups,
    } satisfies SectionConfig;
};

/** Two-factor authentication: a Security subpage, and a section of Account and password */
const getTwoFactorEntry = (available: boolean) => ({
    id: 'two-fa',
    text: c('Title').t`Two-factor authentication`,
    available,
    keywords: [
        c('Label').t`Authenticator app`,
        c('fido2: Info').t`Security key`,
        c('fido2: Info').t`Require PIN for security key`,
    ],
});

type SecuritySettingsParams = Parameters<typeof getSecuritySubpagesAvailability>[0];

/** The groups of the Security overview, each row opening a subpage. The same in the account and VPN settings */
const getSecuritySubrouteGroups = (params: SecuritySettingsParams) => {
    const available = getSecuritySubpagesAvailability(params);
    const twoFactorEntry = getTwoFactorEntry(available.twoFactor);

    return {
        signInProtection: {
            // Not `sign-in-protection`: links with that anchor open Restrict sign-in (getLegacySecurityRedirect)
            id: 'sign-in',
            title: c('Title').t`Sign-in protection`,
            description: c('Description').t`Control which credentials can be used to reach your account.`,
            subroutes: {
                signInRestriction: {
                    id: 'sign-in-restriction',
                    text: c('Title').t`Restrict sign-in`,
                    to: '/sign-in-restriction',
                    available: available.signInRestriction,
                    variant: SettingsLayoutVariant.Card,
                    keywords: [
                        c('Label').t`Restrict sign-in to username and matching ${BRAND_NAME} addresses`,
                        c('Label').t`Restrict sign-in to username`,
                        c('Label').t`Restrict sign-in to email address`,
                    ],
                },
                twoFactor: {
                    ...twoFactorEntry,
                    to: '/two-fa',
                    variant: SettingsLayoutVariant.Card,
                },
            },
        },
        threatProtection: {
            id: 'threat-protection',
            title: c('Title').t`Threat protection`,
            description: c('Description').t`Monitoring and advanced defense against attacks.`,
            subroutes: {
                sentinel: {
                    id: 'sentinel',
                    text: PROTON_SENTINEL_NAME,
                    to: '/sentinel',
                    available: available.sentinel,
                    variant: SettingsLayoutVariant.Card,
                    keywords: [
                        c('account_search_index').t`Advanced account protection`,
                        c('account_search_index').t`High-security mode`,
                    ],
                },
                breaches: {
                    id: 'breaches',
                    text: DARK_WEB_MONITORING_NAME,
                    to: '/breaches',
                    available: available.breaches,
                    variant: SettingsLayoutVariant.Card,
                    keywords: [
                        c('Link').t`How does monitoring work?`,
                        c('account_search_index').t`Data breach alerts`,
                        c('account_search_index').t`Leaked password`,
                    ],
                },
            },
        },
        activity: {
            id: 'activity',
            title: c('Title').t`Activity`,
            description: c('Description').t`Review where and how your account has been used.`,
            subroutes: {
                // Global SSO accounts manage their devices here; they also see sessions
                devices: {
                    id: 'devices',
                    text: c('sso').t`Devices management`,
                    to: '/devices',
                    available: available.devices,
                    variant: SettingsLayoutVariant.Card,
                    keywords: [c('Action').t`Remove all other devices`, c('sso').t`Current device`],
                },
                sessions: {
                    id: 'sessions',
                    text: c('Title').t`Session management`,
                    to: '/sessions',
                    available: available.sessions,
                    variant: SettingsLayoutVariant.Card,
                    keywords: [
                        c('Action').t`Revoke all other sessions`,
                        c('account_search_index').t`Active sessions`,
                        c('account_search_index').t`Sign out other devices`,
                    ],
                },
                logs: {
                    id: 'logs',
                    text: c('Title').t`Account monitor and security logs`,
                    to: '/logs',
                    available: available.logs,
                    variant: SettingsLayoutVariant.Card,
                    keywords: [
                        c('Log preference').t`Enable detailed events`,
                        c('account_search_index').t`Authentication logs`,
                        c('account_search_index').t`Sign-in history`,
                    ],
                },
            },
        },
    } satisfies Record<string, SubrouteGroup>;
};

/** Security: an overview of the groups above, rendered by SecuritySettingsRouter. Like getRecoverySettings */
export const getSecuritySettings = (params: SecuritySettingsParams) =>
    ({
        id: 'security',
        text: c('Title').t`Security`,
        description: c('Description').t`Protect access to your account and get alerted to suspicious activity.`,
        to: '/security',
        icon: IcShield,
        subrouteGroups: getSecuritySubrouteGroups(params),
    }) satisfies SectionConfig;

export type SecuritySettings = ReturnType<typeof getSecuritySettings>;

/**
 * Data and privacy: third-party apps, digital legacy and data collection. The same in the account and VPN settings,
 * which add their own sections after these (`extraSubsections`). Like getRecoverySettings
 */
export const getDataPrivacySettings = ({
    showVideoConferenceSection,
    recoverySettings,
    extraSubsections = [],
}: {
    showVideoConferenceSection: boolean;
    recoverySettings: ReturnType<typeof getRecoverySettings>;
    extraSubsections?: SubSectionConfig[];
}) =>
    ({
        id: 'data-privacy',
        text: c('Title').t`Data and privacy`,
        to: '/data-privacy',
        icon: IcAlias,
        subsections: [
            {
                text: c('Title').t`Third-party apps and services`,
                id: 'third-party',
                invisibleTitle: true,
                available: showVideoConferenceSection,
                keywords: [
                    c('Service provider').t`Zoom`,
                    c('account_search_index').t`Connected apps`,
                    c('account_search_index').t`Video conferencing`,
                ],
            },
            {
                text: c('Title').t`Make a plan for your digital legacy`,
                invisibleTitle: true,
                id: 'digital-legacy',
                // Links to Recovery › Emergency access, so only shown when that page can be opened
                available:
                    getIsSectionAvailable(recoverySettings) &&
                    getIsSubrouteAvailable(
                        recoverySettings.subrouteGroups.advancedRecovery.subroutes.emergencyContacts
                    ),
                keywords: [c('account_search_index').t`Digital legacy`, c('account_search_index').t`Trusted contacts`],
            },
            {
                text: c('Title').t`Data collection`,
                id: 'data-collection',
                invisibleTitle: true,
                keywords: [
                    c('Label').t`Collect anonymous usage diagnostics`,
                    c('Label').t`Send crash reports`,
                    c('account_search_index').t`Telemetry`,
                ],
            },
            ...extraSubsections,
        ],
    }) satisfies SectionConfig;

export const getAccountAppRoutes = ({
    app,
    user,
    addresses,
    subscription,
    allSubscriptions,
    entitlements,
    organization,
    recoveryNotification,
    showVPNDashboard,
    showVPNDashboardVariant,
    showThemeSelection,
    assistantKillSwitch,
    memberships,
    referralInfo,
    showDashboard,
    showDriveDashboard,
    showGenericDashboard,
    hasPendingInvitations,
    isPasswordReminderAvailable,
    permissions,
    flags,
    accountRecoveryRouterFlags,
}: AccountRouterParams) => {
    const { isFree, canPay, isPaid, isMember, isAdmin, Type } = user;
    const credits = referralInfo.maxRewardAmount;

    // Used to determine if a user is on a family plan or a duo plan
    const isFamilyOrg = !!organization && getOrganizationDenomination(organization) === 'familyGroup';
    const isFamilyOrDuoPlanMember = isFamilyOrg && isMember && isPaid;

    const planNamesOfOrganization = getPlanNamesOfSubscriptions(allSubscriptions, organization?.PlanName ?? PLANS.FREE);
    const hasConsumerPassPlan = planNamesOfOrganization.some(getIsConsumerPassPlan);
    const showPassB2BOnboarding = getShowPassOrgSetupChecklist({ app, isAdmin, entitlements });
    // Lumo and Translate each have a page for their API's usage. The Translate API is part of the Lumo API, so both
    // come with the Lumo API entitlement
    const showApiUsage = getIsLumoProductApp(app) && entitlements.hasLumoApi;
    const isLumoOrganizationAdmin = getIsLumoOrganizationAdmin(user, organization);
    // The balance is the subscription's: an organization's members who don't administer it have none of their own
    const showApiBalance = showApiUsage && !(isMember && !isLumoOrganizationAdmin);

    const showStorageSection = !(
        hasConsumerPassPlan ||
        allSubscriptions.some(hasPassBasic) ||
        (isFree && app === APPS.PROTONPASS) ||
        (isFree && getIsLumoProductApp(app)) ||
        (isFree && app === APPS.PROTONMEET)
    );

    //Used to determine if a user is on a visionary plan (works for both old and new visionary plans)
    const isVisionaryPlan = !!organization && isOrganizationVisionary(organization);
    const isMemberProton = Type === UserType.PROTON;
    const emailSubscriptions = getEmailSubscriptions((emailSubscription) =>
        filterNews({ emailSubscription, user, userSettings: undefined })
    );
    const passwordReminderKeywords = isPasswordReminderAvailable ? [c('Label').t`Password check-ins`] : [];

    const cancelSubscriptionAvailable = isCancelSubscriptionSectionAvailable(allSubscriptions);
    const cancellableOnlyViaSupport = isCancellableOnlyViaSupport(subscription);

    const planIsManagedExternally = isManagedExternally(subscription);

    const isSSOUser = getIsSSOVPNOnlyAccount(user);
    const isExternalUser = getIsExternalAccount(user);
    const isBYOEUser = getIsBYOEAccount(user);

    const hasSplitStorage =
        getHasStorageSplit(user) && !allSubscriptions.some(getHasVpnB2BPlan) && app !== APPS.PROTONVPN_SETTINGS;

    // External users have no Proton address to import mail into, but can still import files into Drive
    const isDriveOnlyEasySwitch = app === APPS.PROTONDRIVE;
    const showEasySwitchSection =
        (!isExternalUser || isBYOEUser || isDriveOnlyEasySwitch) &&
        !(
            app === APPS.PROTONPASS ||
            app === APPS.PROTONMEET ||
            app === APPS.PROTONACCOUNT ||
            getIsLumoProductApp(app)
        ) &&
        !isSSOUser &&
        !(app === APPS.PROTONDRIVE && entitlements.isB2B);

    const showVideoConferenceSection = getIsVideoConferencingSettingAvailable({
        isFeatureEnabled: flags.isZoomIntegrationEnabled || flags.isProtonMeetIntegrationEnabled,
        user,
        organization,
    });

    // Two-factor authentication and Delete account are listed on two pages each. Both entries share
    // these, so who can see them and what search finds them by can't drift apart
    const securityAvailability = getSecuritySubpagesAvailability({
        app,
        user,
        addresses,
    });
    const twoFactorEntry = getTwoFactorEntry(securityAvailability.twoFactor);
    const deleteAccountEntry: SubSectionConfig = {
        id: 'delete',
        text: c('Title').t`Delete account`,
        invisibleTitle: true,
        available: user.isSelf && (user.Type === UserType.PROTON || user.Type === UserType.EXTERNAL),
        keywords: [
            c('Action').t`Delete your account`,
            c('account_search_index').t`Close account`,
            c('account_search_index').t`Permanently delete data`,
        ],
    };

    const recoverySettings = getRecoverySettings({
        recoveryNotification,
        accountRecoveryRouterFlags,
    });

    const paymentsSectionAvailable =
        isFamilyOrDuoPlanMember ||
        // we do NOT display payment sections to Visionary admins here (display only to members),
        // because they should have them on the dashboard or subscription pages
        (isVisionaryPlan && isMemberProton && isMember);

    const shouldShowDashboard = getBillingPageAvailability({ user, organization, permissions }).dashboard;
    // We do not have to check app names here as the hook responsible to populate these values will do it for us.
    const shouldShowV2Dashboard = showGenericDashboard || showVPNDashboard || showDashboard || showDriveDashboard;

    // As VPN dashboard has its own route for v2 dashboard, we need to check for APP and Feature flag to decide between v1 vs v2 dashboard
    const isVPNDashboardEnabled = app === APPS.PROTONVPN_SETTINGS && showVPNDashboard;

    return <const>{
        available: !hasBit(user.accessTypeMask, SessionAccessTypeFlag.OrgAccess),
        header: c('Settings section title').t`Account`,
        routes: {
            vpnDashboardV2: {
                id: 'vpnDashboardV2',
                text: c('Title').t`Home`,
                noTitle: true,
                to: '/dashboardV2',
                icon: IcHouse,
                available: isVPNDashboardEnabled && shouldShowDashboard,
                subsections: [
                    {
                        text: c('Title').t`Your plan`,
                        invisibleTitle: true,
                        id: 'YourPlanV2',
                        available: !(isFree && showVPNDashboardVariant === 'B'),
                        keywords: [
                            c('Action').t`Manage subscription`,
                            c('Action').t`Edit billing cycle`,
                            c('Action').t`Explore other plans`,
                        ],
                    },
                    {
                        text: c('Title').t`Upgrade your privacy`,
                        invisibleTitle: true,
                        id: 'YourPlanUpsellsSectionV2',
                        available: canPay && !planIsManagedExternally,
                        keywords: [
                            c('Title').t`Get complete privacy coverage`,
                            c('account_search_index').t`Upgrade plan`,
                            c('account_search_index').t`Compare plans`,
                        ],
                    },
                    {
                        text: c('Title').t`Downloads`,
                        invisibleTitle: true,
                        id: 'VpnDownloadAndInfoSection',
                        keywords: [
                            c('Title').t`Get more from your VPN`,
                            c('Download').t`Download for Windows`,
                            c('Download').t`Installation guide`,
                        ],
                    },
                    {
                        text: c('Title').t`Also in your plan`,
                        invisibleTitle: true,
                        id: 'VpnAlsoInYourPlanSection',
                        keywords: [
                            c('account_search_index').t`Included apps`,
                            c('account_search_index').t`Privacy services`,
                        ],
                    },
                    {
                        text: c('Title').t`Deep dive into VPN blog posts`,
                        invisibleTitle: true,
                        id: 'VpnBlogSection',
                        keywords: [
                            c('account_search_index').t`Blog articles`,
                            c('account_search_index').t`Privacy guides`,
                        ],
                    },
                ],
            },
            dashboard: {
                text: shouldShowV2Dashboard ? c('Title').t`Home` : c('Title').t`Dashboard`,
                noTitle: shouldShowV2Dashboard,
                icon: shouldShowV2Dashboard ? IcHouse : IcSquaresInSquare,
                available: !isVPNDashboardEnabled && shouldShowDashboard,
                id: shouldShowV2Dashboard ? 'dashboardV2' : 'dashboard',
                to: '/dashboard',
                subsections: shouldShowV2Dashboard
                    ? getV2DashboardSections(app, canPay, planIsManagedExternally, hasPendingInvitations)
                    : getV1DashboardSections(
                          hasSplitStorage,
                          showStorageSection,
                          canPay,
                          assistantKillSwitch,
                          isPaid,
                          cancelSubscriptionAvailable,
                          cancellableOnlyViaSupport,
                          showPassB2BOnboarding
                      ),
            },
            apiUsage: {
                id: 'api-usage',
                text: c('Title').t`API usage`,
                to: '/api-usage',
                icon: IcChartLine,
                available: showApiUsage,
                subsections: [
                    {
                        id: 'api-usage-overview',
                        variant: SettingsLayoutVariant.Card,
                        keywords: [
                            c('account_search_index').t`API usage`,
                            c('account_search_index').t`API credits`,
                            c('account_search_index').t`Tokens`,
                        ],
                    },
                    {
                        text: c('Title').t`Balance`,
                        id: 'api-balance',
                        variant: SettingsLayoutVariant.Card,
                        available: showApiBalance,
                        keywords: [
                            c('account_search_index').t`API credits`,
                            c('account_search_index').t`Top up`,
                            c('account_search_index').t`Automatic top-up`,
                        ],
                    },
                    {
                        text: c('Title').t`API keys`,
                        id: 'api-keys',
                        // The section draws its own header, with its description, and its card
                        invisibleTitle: true,
                        variant: SettingsLayoutVariant.Card,
                        hasOwnCard: true,
                        keywords: [c('account_search_index').t`API keys`, c('account_search_index').t`Access tokens`],
                    },
                    {
                        text: c('Title').t`Members`,
                        id: 'api-members',
                        invisibleTitle: true,
                        variant: SettingsLayoutVariant.Card,
                        hasOwnCard: true,
                        available: isLumoOrganizationAdmin,
                        keywords: [c('account_search_index').t`API access`, c('account_search_index').t`Members`],
                    },
                ],
            },
            subscription: {
                id: 'subscription',
                text: c('Title').t`Subscription`,
                noTitle: true,
                to: '/subscription',
                icon: IcCreditCard,
                available: shouldShowV2Dashboard && shouldShowDashboard,
                subsections: [
                    {
                        text: c('Title').t`Your plan`,
                        invisibleTitle: true,
                        id: 'YourPlanV2',
                        keywords: [
                            c('Action').t`Manage subscription`,
                            c('Action').t`Edit billing cycle`,
                            c('Action').t`Explore other plans`,
                        ],
                    },
                    {
                        id: 'assistant-toggle',
                        available: !assistantKillSwitch,
                        keywords: [
                            c('Info').t`${BRAND_NAME} Scribe writing assistant`,
                            c('account_search_index').t`Writing assistant`,
                            c('account_search_index').t`AI assistant`,
                        ],
                    },
                    {
                        text: c('Title').t`Your subscriptions`,
                        id: 'your-subscriptions',
                        available: isPaid && canPay,
                        variant: SettingsLayoutVariant.Card,
                        keywords: [
                            c('Action subscription').t`Reactivate`,
                            c('account_search_index').t`Subscription status`,
                            c('account_search_index').t`Subscription end date`,
                        ],
                    },
                    {
                        text: c('Title').t`Payment methods`,
                        id: 'payment-methods',
                        available: canPay,
                        variant: SettingsLayoutVariant.Card,
                        keywords: [
                            c('Action').t`Add credit / debit card`,
                            c('Action').t`Add PayPal`,
                            c('account_search_index').t`Automatic renewal`,
                        ],
                    },
                    {
                        text: c('Title').t`Credits`,
                        id: 'credits',
                        available: canPay,
                        variant: SettingsLayoutVariant.Card,
                        keywords: [c('Action').t`Add credits`, c('Credits').t`Available credits`],
                    },
                    {
                        text: c('Title').t`Gift code`,
                        id: 'gift-code',
                        available: canPay,
                        variant: SettingsLayoutVariant.Card,
                        keywords: [
                            c('Placeholder').t`Add gift code`,
                            c('account_search_index').t`Redeem discount code`,
                        ],
                    },
                    {
                        text: c('Title').t`Invoices`,
                        id: 'invoices',
                        available: canPay,
                        variant: SettingsLayoutVariant.Card,
                        keywords: [
                            c('Action').t`Edit billing address`,
                            c('Select invoice document').t`Credit note`,
                            c('Select invoice document').t`Transactions`,
                        ],
                    },
                    {
                        text: c('Title').t`Cancel subscription`,
                        id: 'cancel-subscription',
                        available: isPaid && canPay && cancelSubscriptionAvailable,
                        variant: SettingsLayoutVariant.Card,
                        keywords: [
                            c('account_search_index').t`Cancel plan`,
                            c('account_search_index').t`Stop subscription renewal`,
                            c('account_search_index').t`Downgrade to Free`,
                        ],
                    },
                    {
                        text: c('Title').t`Cancel subscription`,
                        id: 'cancel-via-support',
                        available: isPaid && canPay && cancellableOnlyViaSupport,
                        variant: SettingsLayoutVariant.Card,
                        keywords: [
                            c('Action').t`Contact us`,
                            c('account_search_index').t`Cancel plan`,
                            c('account_search_index').t`Customer support`,
                        ],
                    },
                ],
            },
            upgrade: {
                id: 'upgrade',
                text: c('Title').t`Upgrade plan`,
                to: '/upgrade',
                icon: IcArrowUpBigLine,
                available: canPay && isFree,
                subsections: [
                    {
                        text: '',
                        id: 'upgrade',
                        keywords: [
                            c('new_plans: title').t`Unlock premium features by upgrading`,
                            c('Action').t`View plans details`,
                            c('account_search_index').t`Compare plans`,
                        ],
                    },
                ],
            },
            recovery: recoverySettings,
            password: {
                id: 'password',
                text: c('Title').t`Account and password`,
                to: '/account-password',
                icon: IcUser,
                available: !isSSOUser,
                subsections: [
                    {
                        text: c('Title').t`User profile`,
                        invisibleTitle: true,
                        id: 'account',
                        keywords: [c('Label').t`Username`, c('Label').t`Display name`],
                    },
                    {
                        text: c('Title').t`Password`,
                        invisibleTitle: true,
                        id: 'password',
                        keywords: [
                            c('Title').t`Change password`,
                            c('Label').t`Two-password mode`,
                            ...passwordReminderKeywords,
                        ],
                    },
                    {
                        ...twoFactorEntry,
                        // TwoFactorSection has no title of its own, and draws its own cards
                        variant: SettingsLayoutVariant.Card,
                        hasOwnCard: true,
                    },
                    {
                        text: c('Title').t`Notifications`,
                        id: 'notifications',
                        available:
                            !user.isPrivate &&
                            !accountRecoveryRouterFlags.isAccountRecoveryAvailable &&
                            !accountRecoveryRouterFlags.isNonPrivateMemberRecoveryAvailable &&
                            flags.canDisplayNonPrivateEmailPhone,
                        keywords: [c('Label').t`Notification email address`, c('label').t`Notification phone number`],
                        variant: SettingsLayoutVariant.Card,
                    },
                    {
                        text: c('Title').t`Account recovery`,
                        id: 'account-recovery',
                        // This is a special section for non-private users that only contains the QR code sign in
                        available:
                            !user.isPrivate &&
                            !accountRecoveryRouterFlags.isAccountRecoveryAvailable &&
                            !accountRecoveryRouterFlags.isNonPrivateMemberRecoveryAvailable,
                        keywords: [c('edm').t`Sign in with QR code`, c('account_search_index').t`Scan QR code`],
                        variant: SettingsLayoutVariant.Card,
                    },
                    {
                        text: c('Title').t`Emergency access`,
                        invisibleTitle: true,
                        id: 'emergency-access',
                        // This is a special section for non-private users that only contains incoming delegated access
                        available:
                            accountRecoveryRouterFlags.isNonPrivateDelegatedAccessAvailable &&
                            !accountRecoveryRouterFlags.isNonPrivateMemberRecoveryAvailable,
                        keywords: [
                            c('emergency_access').t`People who trust me`,
                            c('emergency_access').t`Request access`,
                            c('account_search_index').t`Trusted contact`,
                        ],
                    },
                    {
                        text: c('emergency_access').t`Data recovery contacts`,
                        invisibleTitle: true,
                        id: recoveryIds.recoveryContacts,
                        available:
                            accountRecoveryRouterFlags.isNonPrivateDelegatedAccessAvailable &&
                            !accountRecoveryRouterFlags.isNonPrivateMemberRecoveryAvailable,
                        keywords: [
                            c('emergency_access').t`Add recovery contact`,
                            c('emergency_access').t`Send recovery request`,
                            c('account_search_index').t`Trusted contact`,
                        ],
                    },
                    {
                        text: isFamilyOrg
                            ? c('familyOffer_2023:Title').t`Family`
                            : c('familyOffer_2023: Title').t`Your account's benefits`,
                        id: 'family-plan',
                        // We don't want admin to leave the organization, they need first to be demoted
                        available: !isAdmin && (isFamilyOrg || (isVisionaryPlan && isMemberProton)),
                        keywords: [
                            c('familyOffer_2023:Family plan').t`Leave Family plan`,
                            c('account_search_index').t`Leave organization`,
                        ],
                        variant: SettingsLayoutVariant.Card,
                    },
                    //Family members or Proton account that are part of Visionary don't have access to the dashboard, display the payment methods for them here
                    {
                        text: c('Title').t`Payment methods`,
                        id: 'payment-methods',
                        available: paymentsSectionAvailable,
                        keywords: [
                            c('Action').t`Add credit / debit card`,
                            c('Action').t`Add PayPal`,
                            c('account_search_index').t`Automatic renewal`,
                        ],
                        variant: SettingsLayoutVariant.Card,
                    },
                    //Family members or Proton account that are part of Visionary don't have access to the dashboard, display the credits for them here
                    {
                        text: c('Title').t`Credits`,
                        id: 'credits',
                        available: paymentsSectionAvailable,
                        keywords: [c('Action').t`Add credits`, c('Credits').t`Available credits`],
                        variant: SettingsLayoutVariant.Card,
                    },
                    //Family members or Proton account that are part of Visionary don't have access to the dashboard, display the invoices for them here
                    {
                        text: c('Title').t`Invoices`,
                        id: 'invoices',
                        available: paymentsSectionAvailable,
                        keywords: [
                            c('Action').t`Edit billing address`,
                            c('Select invoice document').t`Credit note`,
                            c('Select invoice document').t`Transactions`,
                        ],
                        variant: SettingsLayoutVariant.Card,
                    },
                    deleteAccountEntry,
                ],
            },
            security: getSecuritySettings({
                app,
                user,
                addresses,
            }),
            language: {
                id: 'language',
                text: c('Title').t`Language and time`,
                to: '/language-time',
                icon: IcLanguage,
                subsections: [
                    {
                        id: 'language-time',
                        keywords: [c('Label').t`Default language`, c('Label').t`Time format`, c('Label').t`Week start`],
                    },
                ],
            },
            appearance: {
                id: 'appearance',
                text: c('Title').t`Appearance`,
                to: '/appearance',
                icon: IcPaintRoller,
                available: !getIsLumoProductApp(app),
                subsections: [
                    {
                        text: c('Title').t`Theme`,
                        invisibleTitle: true,
                        id: 'theme',
                        available: showThemeSelection,
                        keywords: [
                            c('Label').t`Sync with system`,
                            c('account_search_index').t`Dark mode`,
                            c('account_search_index').t`Light mode`,
                        ],
                    },
                    {
                        text: c('Title').t`Accessibility`,
                        invisibleTitle: true,
                        id: 'accessibility',
                        keywords: [
                            c('Label').t`Font size`,
                            c('Label').t`Font family`,
                            c('Label').t`Disable animations`,
                        ],
                    },
                ],
            },
            dataPrivacy: getDataPrivacySettings({
                showVideoConferenceSection,
                recoverySettings,
                // Delete account is also on Account and password, but only the account settings have it here
                extraSubsections: [deleteAccountEntry],
            }),
            notifications: {
                // Not `notifications`, which the account and password page already uses for a subsection
                id: 'email-notifications',
                text: c('Title').t`Notifications`,
                to: '/notifications',
                icon: IcBell,
                // Same audience as the dashboard and subscription pages these settings moved from
                available: shouldShowDashboard && !isMember,
                // Every group keeps toggles that are never filtered out, so each card is always shown
                subsections: [
                    {
                        id: 'email-subscriptions',
                        text: emailSubscriptions.general.title,
                        variant: SettingsLayoutVariant.Card,
                        keywords: emailSubscriptions.general.toggles.map(({ title }) => title),
                    },
                    {
                        id: 'product-updates',
                        text: emailSubscriptions.product.title,
                        variant: SettingsLayoutVariant.Card,
                        keywords: emailSubscriptions.product.toggles.map(({ title }) => title),
                    },
                    {
                        id: 'account-updates',
                        text: emailSubscriptions.accountUpdates.title,
                        variant: SettingsLayoutVariant.Card,
                        keywords: emailSubscriptions.accountUpdates.toggles.map(({ title }) => title),
                    },
                    {
                        id: 'application-notifications',
                        text: emailSubscriptions.notifications.title,
                        variant: SettingsLayoutVariant.Card,
                        keywords: [
                            ...emailSubscriptions.notifications.toggles.map(({ title }) => title),
                            ...passwordReminderKeywords,
                        ],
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
                        keywords: [
                            c('Label').t`Share your referral link`,
                            c('Label').t`Invite via email`,
                            c('account_search_index').t`Referral link`,
                        ],
                    },
                    {
                        text: c('Title').t`Your referrals`,
                        invisibleTitle: true,
                        id: 'referral-reward-section',
                        keywords: [
                            c('account_search_index').t`Referral rewards`,
                            c('account_search_index').t`Referral credits`,
                        ],
                    },
                ],
            },
            referralBusiness: {
                id: 'referral-business',
                text: c('Title').t`Refer businesses`,
                title: c('Title').t`Know a business that would benefit with ${BRAND_NAME}? Earn credits.`,
                to: '/referral/business',
                icon: IcBuildings,
                available: flags.isReferralBusinessEnabled,
                subsections: [
                    {
                        id: 'referral-business-invite-section',
                        keywords: [
                            c('Label').t`Share your invite link`,
                            c('Label').t`Invite via email`,
                            c('account_search_index').t`Business referral link`,
                        ],
                    },
                ],
            },
            easySwitch: {
                id: 'easySwitch',
                text: c('Title').t`Import via ${PRODUCT_NAMES.EASY_SWITCH}`,
                description:
                    app === APPS.PROTONDRIVE
                        ? c('Description').t`Bring over your files and folders from another provider.`
                        : c('Description')
                              .t`Bring over your email, calendar events, and contacts from another provider.`,
                to: '/easy-switch',
                icon: IcArrowDownToSquare,
                available: showEasySwitchSection,
                subsections: [
                    {
                        id: 'easy-switch',
                        keywords: [
                            c('Info').t`Choose your service to connect with`,
                            c('Action').t`Google`,
                            c('Import provider').t`More import options`,
                        ],
                    },
                    {
                        text: c('Title').t`Imports`,
                        id: 'import-list',
                        // Rendered by the section, with its description
                        invisibleTitle: true,
                        keywords: [
                            c('Title header').t`Organization migrations`,
                            c('account_search_index').t`Import history`,
                        ],
                    },
                    {
                        text: c('Title').t`Connected emails`,
                        id: 'forwarding-list',
                        // Rendered by the section, with its description
                        invisibleTitle: true,
                        keywords: [
                            c('account_search_index').t`External mailbox`,
                            c('account_search_index').t`Connected addresses`,
                            c('account_search_index').t`Reminder`,
                        ],
                    },
                ],
            },
            groupMembership: {
                id: 'groupMembership',
                text: c('Title').t`Group membership`,
                to: '/group-membership',
                icon: IcPassGroup,
                available: (memberships?.length ?? 0) > 0,
                subsections: [
                    {
                        id: 'group-membership',
                        keywords: [
                            c('account_search_index').t`Group invitations`,
                            c('account_search_index').t`Leave group`,
                        ],
                    },
                ],
            },
        } satisfies Record<string, SectionConfig>,
    };
};
