import type { SubSectionConfig } from '@proton/components/containers/layout/interface';
import { PLANS } from '@proton/payments/core/constants';
import type { Subscription } from '@proton/payments/core/subscription/interface';
import { buildSubscription } from '@proton/payments/testing/buildSubscription';
import { buildOrganizationRouterParams } from '@proton/settings/testing/buildOrganizationRouterParams';
import type { UserModel } from '@proton/shared/lib/interfaces/User';
import { Renew } from '@proton/shared/lib/payments/subscription/constants';
import { buildUser } from '@proton/shared/testing/buildUser';
import type { VPNDashboardVariant } from '@proton/unleash/UnleashFeatureFlagsVariants';

import { getRoutes } from './routes';

const paidUser = buildUser({ isFree: false, isPaid: true, canPay: true });
const freeUser = buildUser({ isFree: true, isPaid: false, canPay: true });

const buildRoutes = ({
    user = paidUser,
    subscription,
    allSubscriptions = [],
    showVPNDashboardVariant = 'B',
}: {
    user?: UserModel;
    subscription?: Subscription;
    allSubscriptions?: Subscription[];
    showVPNDashboardVariant?: VPNDashboardVariant;
}) => {
    const {
        organization,
        isGroupOwner,
        isOrganizationOwner,
        memberships,
        groups,
        permissions,
        isAdminRolesUIShown,
        flags,
    } = buildOrganizationRouterParams();

    return getRoutes({
        user,
        addresses: [],
        subscription,
        allSubscriptions,
        showVPNDashboard: true,
        showVPNDashboardVariant,
        referralInfo: { refereeRewardAmount: '0', referrerRewardAmount: '0', maxRewardAmount: '0' },
        organizationSettingsRouterParams: {
            organization,
            isGroupOwner,
            isOrganizationOwner,
            memberships,
            groups,
            permissions,
            isAdminRolesUIShown,
        },
        flags,
        accountRecoveryRouterFlags: {
            isAccountRecoveryAvailable: false,
            isMnemonicAvailable: false,
            isRecoveryFileAvailable: false,
            isDataRecoveryAvailable: false,
            isSessionRecoveryAvailable: false,
            isDelegatedAccessAvailable: false,
            isNonPrivateDelegatedAccessAvailable: false,
            isRecoveryScoreBannerAvailable: false,
            isNonPrivateMemberRecoveryAvailable: false,
        },
    });
};

const getYourPlanAvailability = (options: Parameters<typeof buildRoutes>[0]) =>
    buildRoutes(options).dashboardV2.subsections.find((subsection) => subsection.id === 'YourPlanV2')?.available;

const getCancelSubscriptionAvailability = (options: Parameters<typeof buildRoutes>[0]) => {
    const routes = buildRoutes(options);
    const findCancelSubscription = (subsections: SubSectionConfig[]) =>
        subsections.find((subsection) => subsection.id === 'cancel-subscription')?.available;

    return {
        subscriptionPage: findCancelSubscription(routes.subscription.subsections),
        dashboard: findCancelSubscription(routes.dashboard.subsections),
    };
};

describe('YourPlanV2 subsection in the VPN dashboard', () => {
    it('is hidden in variant B for a free user', () => {
        expect(getYourPlanAvailability({ user: freeUser })).toBe(false);
    });

    it('is shown in variant B for a user on the Lumo plan', () => {
        expect(getYourPlanAvailability({ subscription: buildSubscription(PLANS.LUMO) })).toBe(true);
    });

    it('is shown in variant B for a VPN Plus subscription', () => {
        expect(getYourPlanAvailability({ subscription: buildSubscription(PLANS.VPN2024) })).toBe(true);
    });

    it('is shown in variant A for a free user', () => {
        expect(getYourPlanAvailability({ user: freeUser, showVPNDashboardVariant: 'A' })).toBe(true);
    });
});

describe('cancel-subscription subsection', () => {
    const vpn: Subscription = { ...buildSubscription(PLANS.VPN2024), ID: 'sub-vpn' };
    const pass: Subscription = { ...buildSubscription(PLANS.PASS), ID: 'sub-pass' };

    it('is available on both pages with several cancellable web subscriptions', () => {
        expect(
            getCancelSubscriptionAvailability({
                subscription: { ...vpn, Renew: Renew.Disabled },
                allSubscriptions: [vpn, pass],
            })
        ).toEqual({ subscriptionPage: true, dashboard: true });
    });

    it('is not available when no subscription renews', () => {
        const notRenewing = { ...vpn, Renew: Renew.Disabled };

        expect(
            getCancelSubscriptionAvailability({ subscription: notRenewing, allSubscriptions: [notRenewing] })
        ).toEqual({ subscriptionPage: false, dashboard: false });
    });

    it('is not available for a free user', () => {
        expect(getCancelSubscriptionAvailability({ user: freeUser, allSubscriptions: [vpn, pass] })).toEqual({
            subscriptionPage: false,
            dashboard: false,
        });
    });
});

describe('Security and Data and privacy', () => {
    it('has the same Security overview groups and subpages as the account settings', () => {
        const { security } = buildRoutes({});

        expect(security.to).toBe('/security');
        expect(
            Object.fromEntries(
                Object.entries(security.subrouteGroups).map(([key, group]) => [key, Object.keys(group.subroutes)])
            )
        ).toEqual({
            signInProtection: ['signInRestriction', 'twoFactor'],
            threatProtection: ['sentinel', 'breaches'],
            activity: ['devices', 'sessions', 'logs'],
        });
    });

    it('moves Third-party apps and Data collection to their own Data and privacy page', () => {
        const { dataPrivacy } = buildRoutes({});

        expect(dataPrivacy.to).toBe('/data-privacy');
        expect(dataPrivacy.subsections.map(({ id }) => id)).toEqual([
            'third-party',
            'digital-legacy',
            'data-collection',
        ]);
    });

    // Global SSO accounts have Proton keys: the VPN settings offer them 2FA, on both pages
    it('offers 2FA to global SSO accounts on Account and password and on Security, like before the split', () => {
        const globalSSOUser = buildUser({
            ...paidUser,
            Flags: { ...paidUser.Flags, sso: true },
            Keys: [{ ID: 'key' }] as UserModel['Keys'],
        });
        const { account, security } = buildRoutes({ user: globalSSOUser });

        expect(account.subsections.find(({ id }) => id === 'two-fa')?.available).toBe(true);
        expect(security.subrouteGroups.signInProtection.subroutes.twoFactor.available).toBe(true);
    });
});
