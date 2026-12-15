import { getOrgPermissions } from '@proton/account/userPermissions';
import { createEntitlementResolverForOrgAndUser } from '@proton/payments/core/entitlements/resolver';
import type { Subscription } from '@proton/payments/core/subscription/interface';
import { buildEntitlementCatalog } from '@proton/payments/testing/buildEntitlementCatalog';
import { regularAdmin } from '@proton/payments/testing/regularAdmin';
import { APPS } from '@proton/shared/lib/constants';
import { Renew } from '@proton/shared/lib/payments/subscription/constants';
import { buildUser } from '@proton/shared/testing/buildUser';

import type { AccountRecoveryRouterFlags, AccountRouterParams, Flags } from '../router-params';
import { defaultFlags } from './buildOrganizationRouterParams';

const accountRecoveryRouterFlags: AccountRecoveryRouterFlags = {
    isAccountRecoveryAvailable: false,
    isMnemonicAvailable: false,
    isRecoveryFileAvailable: false,
    isDataRecoveryAvailable: false,
    isSessionRecoveryAvailable: false,
    isDelegatedAccessAvailable: false,
    isNonPrivateDelegatedAccessAvailable: false,
    isRecoveryScoreBannerAvailable: false,
    isNonPrivateMemberRecoveryAvailable: false,
};

export type AccountRouterParamsOverrides = Omit<Partial<AccountRouterParams>, 'flags'> & { flags?: Partial<Flags> };

export function buildAccountRouterParams({
    flags: flagOverrides,
    ...rest
}: AccountRouterParamsOverrides = {}): AccountRouterParams {
    return {
        app: APPS.PROTONMAIL,
        user: buildUser(),
        subscription: { Renew: Renew.Enabled } as Subscription,
        allSubscriptions: [],
        entitlements: createEntitlementResolverForOrgAndUser({
            entitlementCatalog: buildEntitlementCatalog(),
            entitlements: undefined,
            subscriptions: [],
            ...regularAdmin,
        }),
        recoveryNotification: undefined,
        accountRecoveryRouterFlags,
        organization: undefined,
        showVPNDashboard: false,
        showVPNDashboardVariant: 'disabled',
        showThemeSelection: false,
        assistantKillSwitch: false,
        memberships: undefined,
        isGroupOwner: null,
        isOrganizationOwner: false,
        referralInfo: { refereeRewardAmount: '0', referrerRewardAmount: '0', maxRewardAmount: '0' },
        showDashboard: true,
        showDriveDashboard: false,
        showDriveDashboardVariant: 'disabled',
        showGenericDashboard: false,
        hasPendingInvitations: false,
        isPasswordReminderAvailable: true,
        permissions: getOrgPermissions([], true),
        isAdminRolesUIShown: false,
        flags: { ...defaultFlags, ...flagOverrides },
        groups: undefined,
        ...rest,
    };
}
