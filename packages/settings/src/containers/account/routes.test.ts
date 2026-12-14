import { getOrgPermissions } from '@proton/account/userPermissions';
import { getIsSectionAvailable } from '@proton/components/containers/layout/helper';
import type { SubrouteConfig } from '@proton/components/containers/layout/interface';
import { PLANS } from '@proton/payments/core/constants';
import { isCancellableOnlyViaSupport } from '@proton/payments/core/subscription/helpers';
import type { Subscription } from '@proton/payments/core/subscription/interface';
import { buildSubscription } from '@proton/payments/testing/buildSubscription';
import {
    type CataloguedPlan,
    buildOrgAndUserEntitlementChecks,
} from '@proton/payments/testing/prodCatalogGrantsForTesting';
import { APPS, USER_ROLES } from '@proton/shared/lib/constants';
import type { OrganizationExtended } from '@proton/shared/lib/interfaces/Organization';
import { UserType } from '@proton/shared/lib/interfaces/User';
import { Renew } from '@proton/shared/lib/payments/subscription/constants';
import { buildUser } from '@proton/shared/testing/buildUser';

import type { AccountRecoveryRouterFlags } from '../../router-params';
import { type AccountRouterParamsOverrides, buildAccountRouterParams } from '../../testing/buildAccountRouterParams';
import { getAccountAppRoutes, getRecoverySettings } from './routes';

vi.mock('@proton/payments/core/subscription/helpers', async () => ({
    ...(await vi.importActual('@proton/payments/core/subscription/helpers')),
    isCancellableOnlyViaSupport: vi.fn(),
    isManagedExternally: vi.fn().mockReturnValue(false),
}));

const mockedIsCancellableOnlyViaSupport = vi.mocked(isCancellableOnlyViaSupport);

function getCancelSubscriptionSubsection(result: ReturnType<typeof getAccountAppRoutes>) {
    return result.routes.subscription.subsections.find((s) => s.id === 'cancel-subscription');
}

function getDashboardAvailability(overrides: AccountRouterParamsOverrides) {
    return getAccountAppRoutes(buildAccountRouterParams(overrides)).routes.dashboard.available;
}

function getTwoFaSubsection(result: ReturnType<typeof getAccountAppRoutes>) {
    return result.routes.password.subsections.find((subsection) => subsection.id === 'two-fa');
}

function getTwoFaSecuritySubroute(result: ReturnType<typeof getAccountAppRoutes>) {
    return result.routes.security.subrouteGroups.signInProtection.subroutes.twoFactor;
}

function getDeleteSubsections(result: ReturnType<typeof getAccountAppRoutes>) {
    return [result.routes.password, result.routes.dataPrivacy].map((section) =>
        section.subsections.find((subsection) => subsection.id === 'delete')
    );
}

// SSO accounts with keys use all apps; VPN-only SSO accounts have no keys
const globalSsoUser = buildUser({
    Flags: { ...buildUser().Flags, sso: true },
    Keys: buildUser().Keys,
});
const vpnOnlySsoUser = buildUser({
    Flags: { ...buildUser().Flags, sso: true },
    Keys: [],
});

describe('getAccountAppRoutes', () => {
    describe('cancel-subscription subsection available property', () => {
        const renewing = { ID: 'sub-mail', Renew: Renew.Enabled } as Subscription;
        const buildParams = (overrides: AccountRouterParamsOverrides = {}) =>
            buildAccountRouterParams({ allSubscriptions: [renewing], ...overrides });

        beforeEach(() => {
            mockedIsCancellableOnlyViaSupport.mockReturnValue(false);
        });

        it('should be available when all conditions are met', () => {
            const result = getAccountAppRoutes(buildParams());
            expect(getCancelSubscriptionSubsection(result)?.available).toBe(true);
        });

        it('is available while one subscription renews, whatever useSubscription returns', () => {
            const result = getAccountAppRoutes(
                buildParams({
                    subscription: { ID: 'sub-lumo', Renew: Renew.Disabled } as Subscription,
                    allSubscriptions: [
                        { ID: 'sub-mail', Renew: Renew.Enabled },
                        { ID: 'sub-lumo', Renew: Renew.Disabled },
                    ] as Subscription[],
                })
            );
            expect(getCancelSubscriptionSubsection(result)?.available).toBe(true);
        });

        it.each([
            {
                description: 'user is not paid',
                overrides: { user: buildUser({ isPaid: false, isFree: true }) },
                mockSetup: {},
            },
            {
                description: 'user cannot pay',
                overrides: { user: buildUser({ canPay: false }) },
                mockSetup: {},
            },
            {
                description: 'subscription renewal is disabled',
                overrides: { allSubscriptions: [{ ...renewing, Renew: Renew.Disabled }] },
                mockSetup: {},
            },
            {
                description: 'upcoming subscription renewal is disabled',
                overrides: {
                    allSubscriptions: [
                        { ...renewing, UpcomingSubscription: { Renew: Renew.Disabled } } as Subscription,
                    ],
                },
                mockSetup: {},
            },
            {
                description: 'subscription is only cancellable via support',
                overrides: {},
                mockSetup: { isCancellableOnlyViaSupport: true },
            },
            {
                description: 'there is no subscription',
                overrides: { allSubscriptions: [] },
                mockSetup: {},
            },
        ])('should not be available when $description', ({ overrides, mockSetup }) => {
            if ('isCancellableOnlyViaSupport' in mockSetup) {
                mockedIsCancellableOnlyViaSupport.mockReturnValue(mockSetup.isCancellableOnlyViaSupport as boolean);
            }

            const result = getAccountAppRoutes(buildParams(overrides));
            expect(getCancelSubscriptionSubsection(result)?.available).toBeFalsy();
        });
    });

    describe('dashboard available property', () => {
        const orgAdmin = buildUser({ isAdmin: true, isMember: false, canPay: true, isFree: false, isPaid: true });
        const subscribedOrgMember = buildUser({
            isAdmin: false,
            isMember: true,
            canPay: false,
            isFree: false,
            isPaid: true,
        });
        const freeOrgMember = buildUser({
            isAdmin: false,
            isMember: true,
            canPay: false,
            isFree: true,
            isPaid: false,
        });
        const individual = buildUser({ isAdmin: false, isMember: false, canPay: true, isFree: true, isPaid: false });

        it('is available for an admin with the dashboard permission', () => {
            const permissions = getOrgPermissions(['account.dashboard.read'], false);
            expect(getDashboardAvailability({ user: orgAdmin, permissions })).toBe(true);
        });

        it('is not available for an admin without the dashboard permission', () => {
            // A real admin role without dashboard access (e.g. User Admin) still holds some other
            // permissions (member/group CRUD), unlike the transitional all-false state below.
            const permissions = getOrgPermissions(['account.user.read'], false);
            expect(getDashboardAvailability({ user: orgAdmin, permissions })).toBe(false);
            expect(getDashboardAvailability({ user: orgAdmin, permissions, showDashboard: false })).toBe(false);
        });

        it('is available for an admin in the transitional state right after a free-to-paid upgrade', () => {
            // Right after upgrading, isAdmin flips to true before the org permissions have been
            // refetched, so every permission is still false. We treat that as eligible by default.
            const permissions = getOrgPermissions([], false);
            expect(getDashboardAvailability({ user: orgAdmin, permissions })).toBe(true);
            expect(getDashboardAvailability({ user: orgAdmin, permissions, showDashboard: false })).toBe(true);
        });

        it('is not available for a member of a free organization without any permission', () => {
            const permissions = getOrgPermissions([], false);
            expect(getDashboardAvailability({ user: freeOrgMember, permissions })).toBe(false);
            expect(getDashboardAvailability({ user: freeOrgMember, permissions, showDashboard: false })).toBe(false);
        });

        it('is available for a user outside an organization without any permission', () => {
            const permissions = getOrgPermissions([], false);
            expect(getDashboardAvailability({ user: individual, permissions })).toBe(true);
        });

        it('is available for a member of a subscribed organization with the dashboard permission', () => {
            const permissions = getOrgPermissions(['account.dashboard.read'], false);
            expect(getDashboardAvailability({ user: subscribedOrgMember, permissions })).toBe(true);
        });

        it('is not available for a member of a subscribed organization without the dashboard permission', () => {
            const permissions = getOrgPermissions([], false);
            expect(getDashboardAvailability({ user: subscribedOrgMember, permissions })).toBe(false);
        });
    });

    describe('two-factor authentication subsection for SSO users', () => {
        it('is hidden for global SSO users in Lumo account settings', () => {
            const result = getAccountAppRoutes(
                buildAccountRouterParams({
                    app: APPS.PROTONLUMO,
                    user: globalSsoUser,
                })
            );

            expect(result.routes.password.available).toBe(true);
            expect(getTwoFaSubsection(result)?.available).toBe(false);
            expect(getTwoFaSecuritySubroute(result)?.available).toBe(false);
        });

        it('is hidden for VPN-only SSO users', () => {
            const result = getAccountAppRoutes(
                buildAccountRouterParams({
                    app: APPS.PROTONLUMO,
                    user: vpnOnlySsoUser,
                })
            );

            expect(result.routes.password.available).toBe(false);
            expect(getTwoFaSubsection(result)?.available).toBe(false);
            expect(getTwoFaSecuritySubroute(result)?.available).toBe(false);
        });

        it('is available on both Account and password and Security for non-SSO users', () => {
            const result = getAccountAppRoutes(buildAccountRouterParams());

            expect(getTwoFaSubsection(result)?.available).toBe(true);
            expect(getTwoFaSecuritySubroute(result)?.available).toBe(true);
        });
    });

    // The sidebar, search and router all decide through getIsSectionAvailable
    describe('security section', () => {
        it('is available for regular users', () => {
            const result = getAccountAppRoutes(buildAccountRouterParams());

            expect(getIsSectionAvailable(result.routes.security)).toBe(true);
        });

        it('is available for global SSO users, who keep devices and sessions', () => {
            const result = getAccountAppRoutes(buildAccountRouterParams({ user: globalSsoUser }));

            expect(getIsSectionAvailable(result.routes.security)).toBe(true);
        });

        it('is hidden for VPN-only SSO users, who have none of its subpages', () => {
            const result = getAccountAppRoutes(buildAccountRouterParams({ user: vpnOnlySsoUser }));

            expect(getIsSectionAvailable(result.routes.security)).toBe(false);
        });
    });

    // AccountSettingsRouter renders the Data and privacy sections in this order, and PrivateMainSettingsArea pairs
    // them with the config by position: a change to one must be made to the other
    it('lists the Data and privacy sections in the order the page renders them', () => {
        const { dataPrivacy } = getAccountAppRoutes(buildAccountRouterParams()).routes;

        expect(dataPrivacy.subsections.map(({ id }) => id)).toEqual([
            'third-party',
            'digital-legacy',
            'data-collection',
            'delete',
        ]);
    });

    describe('digital legacy banner on Data and privacy', () => {
        const getDigitalLegacySubsection = (overrides: AccountRouterParamsOverrides = {}) =>
            getAccountAppRoutes(buildAccountRouterParams(overrides)).routes.dataPrivacy.subsections.find(
                ({ id }) => id === 'digital-legacy'
            );
        const withRecoveryFlags = (flags: {
            isAccountRecoveryAvailable: boolean;
            isDelegatedAccessAvailable: boolean;
        }) =>
            ({
                accountRecoveryRouterFlags: {
                    ...buildAccountRouterParams().accountRecoveryRouterFlags,
                    ...flags,
                },
            }) satisfies AccountRouterParamsOverrides;

        it('is shown when Recovery and its Emergency access page are available', () => {
            const subsection = getDigitalLegacySubsection(
                withRecoveryFlags({ isAccountRecoveryAvailable: true, isDelegatedAccessAvailable: true })
            );
            expect(subsection?.available).toBe(true);
        });

        it.each([
            [
                'Emergency access is not available',
                { isAccountRecoveryAvailable: true, isDelegatedAccessAvailable: false },
            ],
            [
                'the Recovery page is not available',
                { isAccountRecoveryAvailable: false, isDelegatedAccessAvailable: true },
            ],
        ])('is hidden when %s, since its link would lead nowhere', (_case, flags) => {
            expect(getDigitalLegacySubsection(withRecoveryFlags(flags))?.available).toBe(false);
        });
    });

    describe('delete account subsection', () => {
        it('is available on both Account and password and Data and privacy for the account owner', () => {
            const result = getAccountAppRoutes(buildAccountRouterParams({ user: buildUser({ isSelf: true }) }));

            expect(getDeleteSubsections(result).map((subsection) => subsection?.available)).toEqual([true, true]);
        });

        it('is hidden on both pages when an admin accesses a member account', () => {
            const result = getAccountAppRoutes(buildAccountRouterParams({ user: buildUser({ isSelf: false }) }));

            expect(getDeleteSubsections(result).map((subsection) => subsection?.available)).toEqual([false, false]);
        });
    });

    describe('YourPlanV2 subsection in the VPN dashboard', () => {
        function getYourPlanAvailability(overrides: AccountRouterParamsOverrides) {
            return getAccountAppRoutes(
                buildAccountRouterParams({
                    app: APPS.PROTONVPN_SETTINGS,
                    showVPNDashboard: true,
                    showVPNDashboardVariant: 'B',
                    ...overrides,
                })
            ).routes.vpnDashboardV2.subsections.find((subsection) => subsection.id === 'YourPlanV2')?.available;
        }

        it('is hidden in variant B for a free user', () => {
            expect(getYourPlanAvailability({ user: buildUser({ isFree: true, isPaid: false }) })).toBe(false);
        });

        it('is shown in variant B for a user on the Lumo plan', () => {
            const lumoSubscription = buildSubscription(PLANS.LUMO);
            expect(
                getYourPlanAvailability({
                    user: buildUser({ isFree: false, isPaid: true }),
                    subscription: lumoSubscription,
                    allSubscriptions: [lumoSubscription],
                })
            ).toBe(true);
        });

        it('is shown in variant A for a free user', () => {
            expect(
                getYourPlanAvailability({
                    user: buildUser({ isFree: true, isPaid: false }),
                    showVPNDashboardVariant: 'A',
                })
            ).toBe(true);
        });
    });

    describe('notifications section', () => {
        // The settings used to live on the dashboard and subscription pages, in a subsection hidden from members,
        // so the page keeps exactly that audience
        const orgAdmin = buildUser({ isAdmin: true, isMember: false, canPay: true, isFree: false, isPaid: true });
        const getAvailability = (overrides: AccountRouterParamsOverrides) => {
            const { routes } = getAccountAppRoutes(buildAccountRouterParams(overrides));
            return { dashboard: routes.dashboard.available, notifications: routes.notifications.available };
        };

        it('is available to a user outside an organization', () => {
            const user = buildUser({ isAdmin: false, isMember: false, canPay: true, isFree: true, isPaid: false });

            expect(getAvailability({ user })).toEqual({ dashboard: true, notifications: true });
        });

        it('is available to an admin with the dashboard permission', () => {
            const permissions = getOrgPermissions(['account.dashboard.read'], false);

            expect(getAvailability({ user: orgAdmin, permissions })).toEqual({ dashboard: true, notifications: true });
        });

        it('is not available to an admin without the dashboard permission', () => {
            const permissions = getOrgPermissions(['account.user.read'], false);

            expect(getAvailability({ user: orgAdmin, permissions })).toEqual({
                dashboard: false,
                notifications: false,
            });
        });

        it('is not available in an MSP subsidiary organization', () => {
            const permissions = getOrgPermissions(['account.dashboard.read'], false);
            const organization = { IsSubsidiary: true } as unknown as OrganizationExtended;

            expect(getAvailability({ user: orgAdmin, permissions, organization })).toEqual({
                dashboard: false,
                notifications: false,
            });
        });

        it('is not available to a member, even one who can see the dashboard', () => {
            const user = buildUser({ isAdmin: false, isMember: true, canPay: false, isFree: false, isPaid: true });
            const permissions = getOrgPermissions(['account.dashboard.read'], false);

            expect(getAvailability({ user, permissions })).toEqual({ dashboard: true, notifications: false });
        });

        it('has one card subsection per category, in the order the router renders them', () => {
            const result = getAccountAppRoutes(buildAccountRouterParams());

            expect(result.routes.notifications.subsections.map(({ id }) => id)).toEqual([
                'email-subscriptions',
                'product-updates',
                'account-updates',
                'application-notifications',
            ]);
        });

        it('makes every visible toggle searchable', () => {
            const result = getAccountAppRoutes(buildAccountRouterParams());
            const keywords = result.routes.notifications.subsections.flatMap((subsection) => subsection.keywords);

            expect(keywords).toEqual(
                expect.arrayContaining(['In-app notifications', 'Recovery checklist', 'Password check-ins'])
            );
            expect(keywords).not.toContain('Daily email notifications');
        });

        it('only makes password check-ins searchable when they are available', () => {
            const getPasswordReminderKeywords = (isPasswordReminderAvailable: boolean) => {
                const { routes } = getAccountAppRoutes(buildAccountRouterParams({ isPasswordReminderAvailable }));
                return [...routes.notifications.subsections, ...routes.password.subsections]
                    .flatMap((subsection) => subsection.keywords ?? [])
                    .filter((keyword) => keyword === 'Password check-ins');
            };

            expect(getPasswordReminderKeywords(true)).toHaveLength(2);
            expect(getPasswordReminderKeywords(false)).toHaveLength(0);
        });
    });

    describe('easy switch section', () => {
        const defaultEntitlements = buildAccountRouterParams().entitlements;
        const getAvailability = (overrides: AccountRouterParamsOverrides) =>
            getAccountAppRoutes(buildAccountRouterParams(overrides)).routes.easySwitch.available;

        it('is hidden in Drive for a B2B user', () => {
            expect(
                getAvailability({
                    app: APPS.PROTONDRIVE,
                    entitlements: { ...defaultEntitlements, isB2B: true },
                })
            ).toBe(false);
        });

        it('is shown in Drive for a non B2B user', () => {
            expect(
                getAvailability({
                    app: APPS.PROTONDRIVE,
                    entitlements: { ...defaultEntitlements, isB2B: false },
                })
            ).toBe(true);
        });

        describe.each([
            ['an external user', () => buildUser({ Type: UserType.EXTERNAL })],
            [
                'a user with the no-proton-address flag',
                () => buildUser({ Flags: { ...buildUser().Flags, 'no-proton-address': true } }),
            ],
        ])('for %s', (_, getUser) => {
            it('is shown in Drive', () => {
                expect(
                    getAvailability({
                        app: APPS.PROTONDRIVE,
                        user: getUser(),
                    })
                ).toBe(true);
            });

            it('is hidden in Mail', () => {
                expect(
                    getAvailability({
                        app: APPS.PROTONMAIL,
                        user: getUser(),
                    })
                ).toBe(false);
            });
        });

        it('is shown in Mail for a B2B user', () => {
            expect(
                getAvailability({
                    app: APPS.PROTONMAIL,
                    entitlements: { ...defaultEntitlements, isB2B: true },
                })
            ).toBe(true);
        });
    });

    describe('pass-b2b-onboarding dashboard section', () => {
        function getPassB2BOnboardingAvailability(
            subscriptionPlans: CataloguedPlan[],
            overrides: AccountRouterParamsOverrides = {}
        ) {
            return getAccountAppRoutes(
                buildAccountRouterParams({
                    app: APPS.PROTONPASS,
                    showDashboard: false,
                    entitlements: buildOrgAndUserEntitlementChecks({ subscriptionPlans }),
                    ...overrides,
                })
            ).routes.dashboard.subsections.find((subsection) => subsection.id === 'pass-b2b-onboarding')?.available;
        }

        it.each([
            { name: 'Pass Professional', plans: [PLANS.PASS_BUSINESS], expected: true },
            { name: 'Pass Essentials', plans: [PLANS.PASS_PRO], expected: true },
            { name: 'VPN and Pass Professional', plans: [PLANS.VPN_PASS_BUNDLE_BUSINESS], expected: true },
            { name: 'a B2B bundle with Mail', plans: [PLANS.BUNDLE_PRO_2024], expected: false },
            { name: 'Pass Plus', plans: [PLANS.PASS], expected: false },
        ] satisfies { name: string; plans: CataloguedPlan[]; expected: boolean }[])(
            'is $expected for $name admins',
            ({ plans, expected }) => {
                expect(getPassB2BOnboardingAvailability(plans)).toBe(expected);
            }
        );

        it('is hidden for members', () => {
            expect(
                getPassB2BOnboardingAvailability([PLANS.PASS_BUSINESS], { user: buildUser({ isAdmin: false }) })
            ).toBe(false);
        });

        it('is hidden outside the Pass app', () => {
            expect(getPassB2BOnboardingAvailability([PLANS.PASS_BUSINESS], { app: APPS.PROTONMAIL })).toBe(false);
        });
    });

    describe('your-storage dashboard section', () => {
        function getYourStorageAvailability({
            subscriptionPlans,
            ...overrides
        }: AccountRouterParamsOverrides & { subscriptionPlans: PLANS[] }) {
            const allSubscriptions = subscriptionPlans.map((plan) => buildSubscription(plan));
            return getAccountAppRoutes(
                buildAccountRouterParams({
                    showDashboard: false,
                    subscription: allSubscriptions[0],
                    allSubscriptions,
                    ...overrides,
                })
            ).routes.dashboard.subsections.find((subsection) => subsection.id === 'your-storage')?.available;
        }

        const organizationWithPlan = (planName: PLANS) => ({ PlanName: planName }) as OrganizationExtended;
        const member = buildUser({ isAdmin: false, isMember: true, Role: USER_ROLES.MEMBER_ROLE });

        it.each([
            { subscriptionPlans: [PLANS.MAIL], expected: true },
            { subscriptionPlans: [PLANS.PASS_BUSINESS], expected: true },
            { subscriptionPlans: [PLANS.PASS], expected: false },
            { subscriptionPlans: [PLANS.PASS_FAMILY], expected: false },
            { subscriptionPlans: [PLANS.VPN_PASS_BUNDLE], expected: false },
            { subscriptionPlans: [PLANS.PASS_BASIC], expected: false },
            { subscriptionPlans: [PLANS.VPN_BUSINESS], expected: false },
            { subscriptionPlans: [PLANS.MAIL, PLANS.LUMO], expected: true },
            { subscriptionPlans: [PLANS.MAIL, PLANS.VPN2024], expected: true },
            { subscriptionPlans: [PLANS.LUMO, PLANS.PASS], expected: false },
            { subscriptionPlans: [PLANS.LUMO, PLANS.VPN_PASS_BUNDLE], expected: false },
        ] as const)('is $expected for an admin with $subscriptionPlans', ({ subscriptionPlans, expected }) => {
            expect(getYourStorageAvailability({ subscriptionPlans: [...subscriptionPlans] })).toBe(expected);
        });

        it('reads every subscription, not only the one passed as subscription', () => {
            const lumo = buildSubscription(PLANS.LUMO);
            expect(
                getYourStorageAvailability({
                    subscriptionPlans: [],
                    subscription: lumo,
                    allSubscriptions: [lumo, buildSubscription(PLANS.PASS)],
                    organization: organizationWithPlan(PLANS.LUMO),
                })
            ).toBe(false);
        });

        it.each([
            { app: APPS.PROTONMAIL, expected: true },
            { app: APPS.PROTONPASS, expected: false },
            { app: APPS.PROTONLUMO, expected: false },
        ] as const)('is $expected for a free user in $app', ({ app, expected }) => {
            expect(
                getYourStorageAvailability({
                    subscriptionPlans: [],
                    app,
                    user: buildUser({ isFree: true, isPaid: false }),
                })
            ).toBe(expected);
        });

        it.each([
            { organizationPlan: PLANS.PASS_FAMILY, expected: false },
            { organizationPlan: PLANS.FAMILY, expected: true },
            { organizationPlan: PLANS.PASS_BASIC, expected: true },
            { organizationPlan: PLANS.VPN_BUSINESS, expected: true },
        ] as const)(
            'is $expected for a member of a $organizationPlan organization, who cannot read its subscriptions',
            ({ organizationPlan, expected }) => {
                expect(
                    getYourStorageAvailability({
                        subscriptionPlans: [],
                        user: member,
                        organization: organizationWithPlan(organizationPlan),
                    })
                ).toBe(expected);
            }
        );
    });
});

describe('getRecoverySettings', () => {
    const { accountRecoveryRouterFlags } = buildAccountRouterParams();
    const privateFlags: AccountRecoveryRouterFlags = {
        ...accountRecoveryRouterFlags,
        isAccountRecoveryAvailable: true,
        isMnemonicAvailable: true,
        isSessionRecoveryAvailable: true,
        isDelegatedAccessAvailable: true,
        isRecoveryScoreBannerAvailable: true,
    };
    const memberFlags: AccountRecoveryRouterFlags = {
        ...accountRecoveryRouterFlags,
        isNonPrivateMemberRecoveryAvailable: true,
        isNonPrivateDelegatedAccessAvailable: true,
    };
    const getAvailableIds = (flags: AccountRecoveryRouterFlags) => {
        const { subrouteGroups } = getRecoverySettings({ accountRecoveryRouterFlags: flags });
        return Object.values(subrouteGroups).flatMap((group) =>
            Object.values<SubrouteConfig>(group.subroutes)
                .filter((subroute) => subroute.available !== false)
                .map((subroute) => subroute.id)
        );
    };

    it('shows a private user their recovery methods', () => {
        const recovery = getRecoverySettings({ accountRecoveryRouterFlags: privateFlags });

        expect(recovery.available).toBe(true);
        expect(getAvailableIds(privateFlags)).toEqual([
            'email',
            'phone',
            'recovery-contacts',
            'phrase',
            'signed-in-reset',
            'qr-code',
            'emergency-contacts',
        ]);
    });

    it('shows a member the methods they can use', () => {
        const recovery = getRecoverySettings({ accountRecoveryRouterFlags: memberFlags });

        expect(recovery.available).toBe(true);
        expect(recovery.subrouteGroups.advancedRecovery.title).toBe('Recovery options');
        expect(getAvailableIds(memberFlags)).toEqual(['email', 'phone', 'qr-code', 'incoming-emergency-contacts']);
    });

    it('offers a member the recovery phrase when their organization allows it', () => {
        expect(getAvailableIds({ ...memberFlags, isMnemonicAvailable: true })).toContain('phrase');
    });

    it('isn’t available to a member without the member reset', () => {
        expect(getRecoverySettings({ accountRecoveryRouterFlags }).available).toBe(false);
    });
});
