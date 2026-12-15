import type { SettingsNotification } from '@proton/components/containers/layout/interface';
import type { EntitlementChecksForOrgAndUser } from '@proton/payments/core/entitlements/interface';
import type { MaybeFreeSubscription } from '@proton/payments/core/subscription/helpers';
import type { Subscription } from '@proton/payments/core/subscription/interface';
import type { APP_NAMES } from '@proton/shared/lib/constants';
import type { Address } from '@proton/shared/lib/interfaces/Address';
import type { Group } from '@proton/shared/lib/interfaces/Group';
import type { GroupMembershipReturn } from '@proton/shared/lib/interfaces/GroupMember';
import type { OrganizationExtended } from '@proton/shared/lib/interfaces/Organization';
import type { UserModel } from '@proton/shared/lib/interfaces/User';
import type { OrgPermissions } from '@proton/shared/lib/interfaces/UserPermission';
import type { DriveDashboardVariant, VPNDashboardVariant } from '@proton/unleash/UnleashFeatureFlagsVariants';

export type AccountRecoveryRouterFlags = {
    isAccountRecoveryAvailable: boolean;
    isMnemonicAvailable: boolean;
    isRecoveryFileAvailable: boolean;
    isDataRecoveryAvailable: boolean;
    isSessionRecoveryAvailable: boolean;
    isDelegatedAccessAvailable: boolean;
    isNonPrivateDelegatedAccessAvailable: boolean;
    isRecoveryScoreBannerAvailable: boolean;
    isNonPrivateMemberRecoveryAvailable: boolean;
};

export type AccountSettingsRouterParams = {
    accountRecoveryRouterFlags: AccountRecoveryRouterFlags;
    recoveryNotification?: SettingsNotification;
    showVPNDashboard: boolean;
    showVPNDashboardVariant: VPNDashboardVariant | 'disabled' | undefined;
    showThemeSelection: boolean;
    assistantKillSwitch: boolean;
    referralInfo: {
        refereeRewardAmount: string;
        referrerRewardAmount: string;
        maxRewardAmount: string;
    };
    showDashboard: boolean;
    showDriveDashboard: boolean;
    showDriveDashboardVariant: DriveDashboardVariant | 'disabled' | undefined;
    showGenericDashboard: boolean;
    hasPendingInvitations: boolean;
    isPasswordReminderAvailable: boolean;
};

// Define the feature flag that are used in the account app
export type Flags = {
    canDisplayNonPrivateEmailPhone: boolean;
    isScribeEnabled: boolean;
    isZoomIntegrationEnabled: boolean;
    isProtonMeetIntegrationEnabled: boolean;
    isAlwaysOnVpnEnabled: boolean;
    isCryptoPostQuantumOptInEnabled: boolean;
    isSsoForPbsEnabled: boolean;
    isRetentionPoliciesEnabled: boolean;
    isServiceAccountsEnabled: boolean;
    isCategoryViewEnabled: boolean;
    isLumoApiEnabled: boolean;
    isReferralProgramEnabled: boolean;
    isReferralBusinessEnabled: boolean;
    isMemberResetEnabled: boolean;
    isCustomAdminRolesEnabled: boolean;
};

export type OrganizationSettingsRouterParams = {
    organization: OrganizationExtended | undefined;
    isGroupOwner: boolean | null;
    isOrganizationOwner: boolean;
    memberships: GroupMembershipReturn[] | undefined;
    groups: Group[] | undefined;
    permissions: OrgPermissions;
    // `useAdminRolesUI()` is `Enabled`
    isAdminRolesUIShown: boolean;
};

export type GeneralRouterParams = {
    app: APP_NAMES;
    user: UserModel;
    addresses?: Address[];
    subscription: MaybeFreeSubscription;
    allSubscriptions: Subscription[];
    entitlements: EntitlementChecksForOrgAndUser;
    flags: Flags;
};

export type OrganizationRouterParams = GeneralRouterParams & OrganizationSettingsRouterParams;
export type AccountRouterParams = GeneralRouterParams & AccountSettingsRouterParams & OrganizationSettingsRouterParams;

export type AllRouterParams = GeneralRouterParams & {
    accountSettingsRouterParams: AccountSettingsRouterParams;
    organizationSettingsRouterParams: OrganizationSettingsRouterParams;
};
