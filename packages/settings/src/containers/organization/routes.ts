import { c } from 'ttag';

import type { SectionConfig, SidebarConfig } from '@proton/components/containers/layout/interface';
import { isScribeSupported } from '@proton/components/helpers/assistant';
import { getAccessControlPageAvailability } from '@proton/console/organization/getAccessControlPageAvailability';
import { getActivityMonitorPageAvailability } from '@proton/console/organization/getActivityMonitorPageAvailability';
import { getAdminRolesPageAvailability } from '@proton/console/organization/getAdminRolesPageAvailability';
import { getAlwaysOnVpnPageAvailability } from '@proton/console/organization/getAlwaysOnVpnPageAvailability';
import { getDataRetentionPageAvailability } from '@proton/console/organization/getDataRetentionPageAvailability';
import { getGatewaysPageAvailability } from '@proton/console/organization/getGatewaysPageAvailability';
import { getGroupsPageAvailability } from '@proton/console/organization/getGroupsPageAvailability';
import { getOrganizationFiltersPageAvailability } from '@proton/console/organization/getOrganizationFiltersPageAvailability';
import { getOrganizationKeysPageAvailability } from '@proton/console/organization/getOrganizationKeysPageAvailability';
import { getSecurityPageAvailability } from '@proton/console/organization/getSecurityPageAvailability';
import { getServiceAccountsPageAvailability } from '@proton/console/organization/getServiceAccountsPageAvailability';
import { getSharedServersPageAvailability } from '@proton/console/organization/getSharedServersPageAvailability';
import { getSingleSignOnPageAvailability } from '@proton/console/organization/getSingleSignOnPageAvailability';
import { getUsersPageAvailability } from '@proton/console/organization/getUsersPageAvailability';
import { IcArchiveBox } from '@proton/icons/icons/IcArchiveBox';
import { IcBuildings } from '@proton/icons/icons/IcBuildings';
import { IcCardIdentity } from '@proton/icons/icons/IcCardIdentity';
import { IcEarth } from '@proton/icons/icons/IcEarth';
import { IcFilter } from '@proton/icons/icons/IcFilter';
import { IcGlobe } from '@proton/icons/icons/IcGlobe';
import { IcKey } from '@proton/icons/icons/IcKey';
import { IcMonitor } from '@proton/icons/icons/IcMonitor';
import { IcNotepadChecklist } from '@proton/icons/icons/IcNotepadChecklist';
import { IcPassGroup } from '@proton/icons/icons/IcPassGroup';
import { IcRobot } from '@proton/icons/icons/IcRobot';
import { IcServers } from '@proton/icons/icons/IcServers';
import { IcShield } from '@proton/icons/icons/IcShield';
import { IcSliders } from '@proton/icons/icons/IcSliders';
import { IcUsers } from '@proton/icons/icons/IcUsers';
import { IcVault } from '@proton/icons/icons/IcVault';
import {
    APPS,
    BRAND_NAME,
    LUMO_APP_NAME,
    ORGANIZATION_STATE,
    PROTON_SENTINEL_NAME,
} from '@proton/shared/lib/constants';
import { hasOrganizationSetup, hasOrganizationSetupWithKeys } from '@proton/shared/lib/helpers/organization';
import { canScheduleOrganizationPhoneCalls } from '@proton/shared/lib/helpers/support';
import { getOrganizationDenomination } from '@proton/shared/lib/organization/helper';

import type { OrganizationRouterParams } from '../../router-params';

export interface FeatureAccessVisibility {
    canShowScribe: boolean;
    canShowVideoConference: boolean;
    canShowLumoApi: boolean;
}

const videoConferenceValidApplications = new Set<string>([APPS.PROTONMAIL, APPS.PROTONCALENDAR]);
const scribeValidApplications = new Set<string>([APPS.PROTONMAIL]);

export const getOrganizationAppRoutes = ({
    app,
    user,
    organization,
    allSubscriptions,
    entitlements,
    groups,
    isGroupOwner,
    flags,
    permissions,
    isAdminRolesUIShown,
}: OrganizationRouterParams): SidebarConfig & { featureAccess: FeatureAccessVisibility } => {
    const {
        isScribeEnabled = false,
        isZoomIntegrationEnabled = false,
        isProtonMeetIntegrationEnabled = false,
        isAlwaysOnVpnEnabled = false,
        isSsoForPbsEnabled = false,
        isRetentionPoliciesEnabled = false,
        isLumoApiEnabled = false,
        isServiceAccountsEnabled = false,
        isMemberResetEnabled = false,
        isCustomAdminRolesEnabled = false,
    } = flags;
    const hasOrganizationKey = hasOrganizationSetupWithKeys(organization);
    const hasOrganization = hasOrganizationSetup(organization);
    const isOrgActive = organization?.State === ORGANIZATION_STATE.ACTIVE;
    const isOrgDelinquent = organization?.State === ORGANIZATION_STATE.DELINQUENT;
    const isOrgConfigured = hasOrganizationKey || hasOrganization;
    const hasActiveOrganizationKey = isOrgActive && hasOrganizationKey;
    const hasActiveOrganization = isOrgActive && hasOrganization;
    const hasMemberCapablePlan = entitlements.isMultiUser;

    const canManageOrganization = !!organization && permissions['account.organization_identity.read'];
    const canSchedulePhoneCalls = canScheduleOrganizationPhoneCalls({ organization, user });

    // MSP subsidiary orgs don't own their subscription (it belongs to the MSP manager), so `subscription`
    // resolves to the free/dummy value for them. Workaround: MSP currently only runs on Pass Pro, which is
    // already an external-member-capable plan, so treat subsidiaries as such directly.
    const hasExternalMemberCapableB2BPlan = entitlements.hasExternalManagedMembers || !!organization?.IsSubsidiary;

    const canShowB2BActivityMonitorEvents = getActivityMonitorPageAvailability({
        organization,
        entitlements,
        permissions,
    }).activityMonitor;

    const canShowB2BConnectionEvents =
        entitlements.hasVpnActivityMonitor &&
        app === APPS.PROTONVPN_SETTINGS &&
        permissions['account.activity_log.read'] &&
        isOrgConfigured;

    //Change the title of the section when managing a family and avoid weird UI jump when no subscription is present
    const isPartOfFamily = getOrganizationDenomination(organization) === 'familyGroup';

    const groupsPageAvailability = getGroupsPageAvailability({
        organization,
        entitlements,
        permissions,
        groups,
        isGroupOwner: !!isGroupOwner,
    });

    const canShowUsersAndAddressesSection = getUsersPageAvailability({ organization, entitlements, permissions }).users;

    const hasUsedDomains = (organization?.UsedDomains ?? 0) > 0;
    const canShowDomainNamesSection =
        permissions['account.domain.read'] &&
        // NOTE: This configuration is tied with the mail/routes.tsx domains availability
        ((hasOrganizationKey && entitlements.hasCustomDomainAddresses) ||
            // If the organization is not active (end of subscription without renewal), we allow users to access this page to delete domains
            (isOrgDelinquent && hasUsedDomains));

    const canShowScribeSection = Boolean(
        isScribeEnabled &&
        // Some b2b accounts do not support scribe
        isScribeSupported(organization, user) &&
        // The user must have a plan that supports multi-user
        hasMemberCapablePlan &&
        scribeValidApplications.has(app)
    );

    // add test to only show if org is elligible for zoom
    const canShowVideoConferenceSection =
        (isZoomIntegrationEnabled || isProtonMeetIntegrationEnabled) &&
        (hasActiveOrganizationKey || (isPartOfFamily && hasOrganization)) &&
        user.hasPaidMail &&
        videoConferenceValidApplications.has(app);

    const { accessControl: canShowAccessControl, lumoApi: canShowLumoApiSection } = getAccessControlPageAvailability({
        organization,
        entitlements,
        permissions,
        isLumoApiEnabled,
    });

    const { dataRetention: canShowRetentionPolicies } = getDataRetentionPageAvailability({
        app,
        organization,
        permissions,
        isRetentionPoliciesEnabled,
    });

    const securityPageAvailability = getSecurityPageAvailability({ organization, entitlements, permissions });
    const organizationKeysPageAvailability = getOrganizationKeysPageAvailability({
        organization,
        entitlements,
        permissions,
    });

    const sectionTitle = isPartOfFamily
        ? c('familyOffer_2023:Settings section title').t`Family`
        : c('Settings section title').t`Organization`;

    const subMenuTitle = isPartOfFamily
        ? c('familyOffer_2023:Title').t`Manage family group`
        : c('Title').t`Multi-user support`;

    const subSectionTitle = isPartOfFamily ? '' : c('Title').t`Activate multi-user support`;

    const subSectionTitleAppearance = isPartOfFamily ? '' : c('Title').t`Customization`;

    const singleSignOnPageAvailability = getSingleSignOnPageAvailability({
        app,
        organization,
        entitlements,
        permissions,
        allSubscriptions,
        isSsoForPbsEnabled,
    });

    const routes = {
        users: {
            id: 'users',
            text: hasExternalMemberCapableB2BPlan ? c('Title').t`Users` : c('Title').t`Users and addresses`,
            to: '/users-addresses',
            icon: IcUsers,
            available: canShowUsersAndAddressesSection,
            subsections: [
                {
                    id: 'schedule-call',
                    available: app === APPS.PROTONVPN_SETTINGS && canSchedulePhoneCalls,
                    keywords: [
                        c('Headline').t`Contact us`,
                        c('Action').t`Request a call`,
                        c('Action').t`Start live chat`,
                    ],
                },
                {
                    id: 'members',
                    keywords: [c('Action').t`Add user`, c('Action').t`Invite user`, c('Action').t`Add address`],
                },
                {
                    text: c('Title').t`Create multiple user accounts`,
                    id: 'multi-user-creation',
                    available: organization && !!organization.RequiresKey && !hasExternalMemberCapableB2BPlan,
                    keywords: [
                        c('Select file').t`Upload CSV file`,
                        c('Action').t`Download CSV sample`,
                        c('account_search_index').t`Bulk user import`,
                    ],
                },
            ],
        },
        groups: {
            id: 'groups',
            text: c('Title').t`Groups`,
            to: '/user-groups',
            icon: IcPassGroup,
            noTitle: true,
            available: groupsPageAvailability.groups,
            upgradeRequired: groupsPageAvailability.upgradeRequired,
            subsections: [
                {
                    id: 'groups-management',
                    keywords: [
                        c('Action').t`New group`,
                        c('Placeholder').t`Group name`,
                        c('account_search_index').t`Group members`,
                    ],
                },
            ],
        },
        adminRoles: {
            id: 'adminRoles',
            text: c('Title').t`Admin roles`,
            to: '/admin-roles',
            icon: IcNotepadChecklist,
            // The section renders its own title and description: a route description isn't large,
            // and without one the default title has a large bottom margin
            noTitle: true,
            available: getAdminRolesPageAvailability({
                organization,
                permissions,
                isAdminRolesUIShown,
                isCustomAdminRolesEnabled,
            }).adminRoles,
            subsections: [
                {
                    id: 'admin-roles',
                    keywords: [c('account_search_index').t`Admin permissions`],
                },
            ],
        },
        domains: {
            id: 'domains',
            text: c('Title').t`Domain names`,
            to: '/domain-names',
            icon: IcGlobe,
            available: canShowDomainNamesSection,
            subsections: [
                {
                    id: 'domains',
                    keywords: [
                        c('Action').t`Add domain`,
                        c('account_search_index').t`Custom domain`,
                        c('account_search_index').t`Verify domain`,
                    ],
                },
                {
                    text: c('Title').t`Catch-all address`,
                    id: 'catch-all',
                    keywords: [c('account_search_index').t`Receive misaddressed emails`],
                },
            ],
        },
        orgKeys: {
            id: 'orgKeys',
            text: subMenuTitle,
            to: '/organization-keys',
            icon: IcBuildings,
            available: organizationKeysPageAvailability.organizationKeys,
            subsections: [
                {
                    id: 'schedule-call',
                    available: canSchedulePhoneCalls,
                    keywords: [
                        c('Headline').t`Contact us`,
                        c('Action').t`Request a call`,
                        c('Action').t`Start live chat`,
                    ],
                },
                {
                    text: subSectionTitleAppearance,
                    id: 'organization',
                    keywords: [
                        isPartOfFamily ? c('familyOffer_2023:Label').t`Family name` : c('Label').t`Organization name`,
                        c('orgidentity').t`Organization identity`,
                        c('Label').t`Logo`,
                    ],
                },
                {
                    text: c('Title').t`Organization key`,
                    id: 'password-keys',
                    available: organizationKeysPageAvailability.passwordKeys,
                    keywords: [
                        c('Header').t`Organization key fingerprint`,
                        c('passwordless').t`Change organization key`,
                        c('Action').t`Change password`,
                    ],
                },
            ],
        },
        gateways: {
            id: 'gateways',
            text: c('Title').t`Gateways`,
            to: '/gateways',
            icon: IcServers,
            available: getGatewaysPageAvailability({ entitlements, permissions }).gateways,
            subsections: [
                {
                    id: 'servers',
                    keywords: [
                        c('Action').t`Create Gateway`,
                        c('Action').t`Get more servers`,
                        c('Info').t`dedicated servers`,
                    ],
                },
            ],
        },
        sharedServers: {
            id: 'sharedServers',
            text: c('Title').t`Shared servers`,
            to: '/shared-servers',
            icon: IcEarth,
            available: getSharedServersPageAvailability({ entitlements, permissions }).sharedServers,
            subsections: [
                {
                    id: 'servers',
                    keywords: [
                        c('Action').t`Publish changes`,
                        c('account_search_index').t`Shared server access`,
                        c('account_search_index').t`Server access policy`,
                    ],
                },
            ],
        },
        alwaysOnVpn: {
            id: 'alwaysOnVpn',
            text: c('Title').t`Always-on VPN`,
            description: c('Subtitle')
                .t`Enforce VPN usage across your organization by blocking internet access unless a VPN connection is active.`,
            to: '/always-on-vpn',
            icon: IcVault,
            available: getAlwaysOnVpnPageAvailability({ entitlements, permissions, isAlwaysOnVpnEnabled }).alwaysOnVpn,
        },
        connectionEvents: {
            id: 'connectionEvents',
            text: c('Title').t`Gateway monitor`,
            description: c('Subtitle').t`View VPN session details for your organization.`,
            to: '/gateway-monitor',
            icon: IcMonitor,
            available: canShowB2BConnectionEvents,
            subsections: [
                {
                    id: 'vpn-connection-events',
                    keywords: [
                        c('account_search_index').t`VPN session details`,
                        c('account_search_index').t`Connection events`,
                        c('account_search_index').t`Gateway logs`,
                    ],
                },
            ],
        },
        activityMonitor: {
            id: 'activityMonitor',
            text: c('Title').t`Activity monitor`,
            to: '/activity-monitor',
            icon: IcCardIdentity,
            available: canShowB2BActivityMonitorEvents,
            upgradeRequired: entitlements.isPassB2BWithoutActivityMonitor,
            subsections: [
                {
                    id: 'activity-monitor-dashboard',
                    keywords: [
                        c('account_search_index').t`Audit log`,
                        c('account_search_index').t`Account events`,
                        c('VPN Gateways').t`VPN Gateways`,
                    ],
                },
            ],
        },
        setup: {
            id: 'setup',
            text: subMenuTitle,
            to: '/multi-user-support',
            icon: IcUsers,
            available: !!(
                canManageOrganization && (isPartOfFamily ? !hasActiveOrganization : !hasActiveOrganizationKey)
            ),
            subsections: [
                {
                    id: 'schedule-call',
                    available: canSchedulePhoneCalls,
                    keywords: [
                        c('Headline').t`Contact us`,
                        c('Action').t`Request a call`,
                        c('Action').t`Start live chat`,
                    ],
                },
                {
                    text: subSectionTitle,
                    id: 'name',
                    keywords: isPartOfFamily
                        ? [
                              c('familyOffer_2023:Action').t`Set up family group`,
                              c('familyOffer_2023:Info').t`Create and manage family members.`,
                          ]
                        : [c('Action').t`Enable multi-user support`, c('account_search_index').t`Create organization`],
                },
            ],
        },
        filter: {
            id: 'filter',
            text: c('Title').t`Organization filters`,
            to: '/organization-filters',
            icon: IcFilter,
            available: getOrganizationFiltersPageAvailability({ app, organization, entitlements, permissions })
                .organizationFilters,
            subsections: [
                {
                    text: c('Title').t`Spam, block, and allow lists`,
                    id: 'spam',
                    keywords: [
                        c('Action').t`Add address or domain`,
                        c('account_search_index').t`Block sender for the organization`,
                        c('account_search_index').t`Allow list`,
                    ],
                },
            ],
        },
        retentionPolicies: {
            id: 'retentionPolicies',
            text: c('Title').t`Data retention`,
            to: '/retention-policies',
            icon: IcArchiveBox,
            available: canShowRetentionPolicies,
            subsections: [
                {
                    id: 'retention-policies',
                    keywords: [
                        c('retention_policy_2025_Action').t`Create retention rule`,
                        c('retention_policy_2025_TableHeader').t`Retention period`,
                        c('account_search_index').t`Automatically delete data`,
                    ],
                },
            ],
        },
        security: {
            id: 'security',
            text: c('Title').t`Security`,
            to: '/authentication-security',
            icon: IcShield,
            available: securityPageAvailability.security,
            subsections: [
                {
                    text: c('Title').t`${PROTON_SENTINEL_NAME} for organizations`,
                    id: 'sentinel',
                    available: securityPageAvailability.sentinel,
                    keywords: [
                        c('account_search_index').t`Advanced account protection`,
                        c('account_search_index').t`Protection from cyber attacks`,
                    ],
                },
                {
                    text: c('Title').t`${BRAND_NAME} Account password rules`,
                    id: 'proton-account-password-rules',
                    keywords: [
                        c('Label').t`Minimum number of characters`,
                        c('Label').t`Special characters`,
                        c('Label').t`Common passwords`,
                    ],
                },
                {
                    text: c('Title').t`Account recovery`,
                    id: 'account-recovery',
                    available: isMemberResetEnabled,
                    keywords: [
                        c('Label').t`Require admin approval`,
                        c('account_search_index').t`Reset member password`,
                    ],
                },
                {
                    text: c('Title').t`Password check-ins`,
                    id: 'password-check-ins',
                    keywords: [
                        c('Label').t`Require password check-ins`,
                        c('account_search_index').t`Password reminders`,
                        c('account_search_index').t`Verify password`,
                    ],
                },
                {
                    text: c('Title').t`Two-factor authentication reminders`,
                    id: 'two-factor-authentication-reminders',
                    keywords: [
                        c('Label').t`Members without 2FA`,
                        c('Label').t`Ask members to set up 2FA`,
                        c('Action').t`Send email reminder`,
                    ],
                },
                {
                    text: c('Title').t`Two-factor authentication enforcement`,
                    id: 'two-factor-authentication-enforcement',
                    keywords: [c('Label').t`Require 2FA for administrators`, c('Label').t`Require 2FA for everyone`],
                },
            ],
        },
        sso: {
            id: 'sso',
            text: c('Title').t`Single sign-on`,
            to: '/single-sign-on',
            icon: IcKey,
            available: singleSignOnPageAvailability.singleSignOn,
            upgradeRequired: singleSignOnPageAvailability.upgradeRequired,
        },
        serviceAccounts: {
            id: 'service-accounts',
            text: c('Title').t`Service accounts`,
            to: '/service-accounts',
            icon: IcRobot,
            available: getServiceAccountsPageAvailability({
                organization,
                entitlements,
                permissions,
                isServiceAccountsEnabled,
            }).serviceAccounts,
            subsections: [
                {
                    id: 'service-accounts-list',
                    keywords: [c('Action').t`Add service account`, c('Label').t`Managers`, c('Label').t`Access tokens`],
                },
            ],
        },
        accessControl: {
            id: 'accessControl',
            text: c('Title').t`Access control`,
            to: '/access-control',
            icon: IcSliders,
            available: canShowAccessControl,
            subsections: [
                {
                    id: 'application-access',
                    text: c('Title').t`Application access`,
                    keywords: [
                        c('account_search_index').t`Enable or disable apps for members`,
                        c('account_search_index').t`Restrict app access`,
                    ],
                },
                {
                    id: 'feature-access',
                    text: c('Title').t`Feature access`,
                    available: canShowVideoConferenceSection || canShowScribeSection || canShowLumoApiSection,
                    keywords: [
                        c('Title').t`${BRAND_NAME} Scribe writing assistant`,
                        c('Title').t`Video conferencing with Zoom`,
                        c('Title').t`Email categories`,
                        c('Title').t`${LUMO_APP_NAME} API`,
                    ],
                },
            ],
        },
    } satisfies Record<string, SectionConfig>;

    // show the whole organization section if organization is present and at least one feature is available
    const showOrganizationSection = !!organization && Object.values(routes).some((route) => route.available);

    return {
        available: showOrganizationSection,
        header: sectionTitle,
        routes,
        featureAccess: {
            canShowScribe: canShowScribeSection,
            canShowVideoConference: canShowVideoConferenceSection,
            canShowLumoApi: canShowLumoApiSection,
        },
    };
};
