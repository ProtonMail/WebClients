import { buildEntitlementCatalog } from '../../testing/buildEntitlementCatalog';
import { buildSubscription } from '../../testing/buildSubscription';
import {
    buildOrgAndUserEntitlementChecks,
    prodCatalogGrantsForTesting,
} from '../../testing/prodCatalogGrantsForTesting';
import { organizationMember, usersWhoCannotReadSubscriptions } from '../../testing/usersWhoCannotReadSubscriptions';
import { ADDON_NAMES, PLANS } from '../constants';
import type { PlanIDs } from '../interface';
import { EntitlementName } from './entitlement-names';
import { createEntitlementResolverForSelection } from './resolver';

const allCoreProducts = [
    EntitlementName.FlagsDrive,
    EntitlementName.FlagsInbox,
    EntitlementName.FlagsPass,
    EntitlementName.FlagsVpn,
];

const entitlementCatalog = buildEntitlementCatalog({
    [PLANS.BUNDLE]: allCoreProducts,
    [PLANS.DUO]: [...allCoreProducts, EntitlementName.MultiUser],
    [PLANS.FAMILY]: [...allCoreProducts, EntitlementName.MultiUser],
    [PLANS.VISIONARY]: [...allCoreProducts, EntitlementName.FlagsLumo, EntitlementName.MultiUser],
    [PLANS.MAIL]: [EntitlementName.FlagsInbox],
    [PLANS.VPN2024]: [EntitlementName.FlagsVpn],
    [PLANS.DRIVE]: [EntitlementName.FlagsDrive],
    [PLANS.PASS]: [EntitlementName.FlagsPass],
    [PLANS.LUMO]: [EntitlementName.FlagsLumo],
    [PLANS.MEET]: [EntitlementName.FlagsMeet],
    [PLANS.BUNDLE_PRO_2024]: [...allCoreProducts, EntitlementName.Business, EntitlementName.MultiUser],
    [PLANS.BUNDLE_BIZ_2025]: [...allCoreProducts, EntitlementName.Business, EntitlementName.MultiUser],
});

const hasAllCoreProductsB2C = (plan: PLANS) =>
    createEntitlementResolverForSelection(entitlementCatalog, buildSubscription(plan)).hasAllCoreProductsB2C;

describe('hasAllCoreProductsB2C', () => {
    it.each([PLANS.BUNDLE, PLANS.DUO, PLANS.FAMILY, PLANS.VISIONARY])('returns true for B2C bundle %s', (plan) => {
        expect(hasAllCoreProductsB2C(plan)).toBe(true);
    });

    it.each([PLANS.MAIL, PLANS.VPN2024, PLANS.DRIVE, PLANS.PASS, PLANS.LUMO, PLANS.MEET])(
        'returns false for plus plan %s',
        (plan) => {
            expect(hasAllCoreProductsB2C(plan)).toBe(false);
        }
    );

    it.each([PLANS.BUNDLE_PRO_2024, PLANS.BUNDLE_BIZ_2025])('returns false for B2B bundle %s', (plan) => {
        expect(hasAllCoreProductsB2C(plan)).toBe(false);
    });
});

describe('isMailB2C', () => {
    it.each([PLANS.MAIL, PLANS.BUNDLE, PLANS.DUO, PLANS.FAMILY, PLANS.VISIONARY] as const)(
        'returns true for %s',
        (plan) => {
            expect(buildOrgAndUserEntitlementChecks({ subscriptionPlans: [plan] }).isMailB2C).toBe(true);
        }
    );

    it.each([PLANS.MAIL_PRO, PLANS.BUNDLE_PRO_2024, PLANS.BUNDLE_BIZ_2025, PLANS.PASS, PLANS.VPN2024] as const)(
        'returns false for %s',
        (plan) => {
            expect(buildOrgAndUserEntitlementChecks({ subscriptionPlans: [plan] }).isMailB2C).toBe(false);
        }
    );

    it('returns true when Mail and business come from different subscriptions', () => {
        expect(buildOrgAndUserEntitlementChecks({ subscriptionPlans: [PLANS.MAIL, PLANS.PASS_PRO] }).isMailB2C).toBe(
            true
        );
    });
});

describe('isMailB2B', () => {
    it.each([PLANS.MAIL_PRO, PLANS.BUNDLE_PRO_2024, PLANS.BUNDLE_BIZ_2025] as const)('returns true for %s', (plan) => {
        expect(buildOrgAndUserEntitlementChecks({ subscriptionPlans: [plan] }).isMailB2B).toBe(true);
    });

    it.each([PLANS.MAIL, PLANS.BUNDLE, PLANS.PASS_PRO, PLANS.VPN2024] as const)('returns false for %s', (plan) => {
        expect(buildOrgAndUserEntitlementChecks({ subscriptionPlans: [plan] }).isMailB2B).toBe(false);
    });

    it('returns false when Mail and business come from different subscriptions', () => {
        expect(buildOrgAndUserEntitlementChecks({ subscriptionPlans: [PLANS.MAIL, PLANS.PASS_PRO] }).isMailB2B).toBe(
            false
        );
    });
});

describe('isPassB2B', () => {
    const passBusinessCatalog = buildEntitlementCatalog({
        [PLANS.PASS_BUSINESS]: [EntitlementName.Business, EntitlementName.FlagsPass],
        [PLANS.PASS_PRO]: [EntitlementName.Business, EntitlementName.FlagsPass],
        [PLANS.VPN_PASS_BUNDLE_BUSINESS]: [EntitlementName.Business, EntitlementName.FlagsPass],
        [PLANS.BUNDLE_PRO_2024]: [EntitlementName.Business, EntitlementName.FlagsPass],
        [PLANS.BUNDLE_BIZ_2025]: [EntitlementName.Business, EntitlementName.FlagsPass],
        [PLANS.VPN_BUSINESS]: [EntitlementName.Business],
        [PLANS.MAIL_PRO]: [EntitlementName.Business],
        [PLANS.PASS]: [EntitlementName.FlagsPass],
        [PLANS.DUO]: [EntitlementName.FlagsPass],
    });

    const isPassB2B = (plan: PLANS) =>
        createEntitlementResolverForSelection(passBusinessCatalog, buildSubscription(plan)).isPassB2B;

    it.each([
        PLANS.PASS_BUSINESS,
        PLANS.PASS_PRO,
        PLANS.VPN_PASS_BUNDLE_BUSINESS,
        PLANS.BUNDLE_PRO_2024,
        PLANS.BUNDLE_BIZ_2025,
    ])('returns true for business plan with Pass %s', (plan) => {
        expect(isPassB2B(plan)).toBe(true);
    });

    it.each([PLANS.VPN_BUSINESS, PLANS.MAIL_PRO])('returns false for business plan without Pass %s', (plan) => {
        expect(isPassB2B(plan)).toBe(false);
    });

    it.each([PLANS.PASS, PLANS.DUO])('returns false for consumer plan with Pass %s', (plan) => {
        expect(isPassB2B(plan)).toBe(false);
    });
});

describe('Pass business upgrade checks', () => {
    const passCatalog = buildEntitlementCatalog({
        [PLANS.PASS_PRO]: [EntitlementName.Business, EntitlementName.FlagsPass],
        [PLANS.PASS_BUSINESS]: [
            EntitlementName.Business,
            EntitlementName.FlagsPass,
            EntitlementName.ActivityMonitorPass,
            EntitlementName.OrganizationPolicy,
            EntitlementName.Groups,
        ],
        [PLANS.VPN_BUSINESS]: [EntitlementName.Business, EntitlementName.OrganizationPolicy, EntitlementName.Groups],
        [PLANS.PASS]: [EntitlementName.FlagsPass],
    });

    const checksFor = (plan: PLANS) => createEntitlementResolverForSelection(passCatalog, buildSubscription(plan));

    it('flags activity monitor and groups as upgrades for passpro2024', () => {
        const checks = checksFor(PLANS.PASS_PRO);

        expect(checks.isPassB2BWithoutActivityMonitor).toBe(true);
        expect(checks.isPassB2BWithoutGroups).toBe(true);
    });

    it('flags no upgrade for passbiz2024', () => {
        const checks = checksFor(PLANS.PASS_BUSINESS);

        expect(checks.isPassB2BWithoutActivityMonitor).toBe(false);
        expect(checks.isPassB2BWithoutGroups).toBe(false);
    });

    it.each([PLANS.VPN_BUSINESS, PLANS.PASS])('flags no upgrade for non Pass business plan %s', (plan) => {
        const checks = checksFor(plan);

        expect(checks.isPassB2BWithoutActivityMonitor).toBe(false);
        expect(checks.isPassB2BWithoutGroups).toBe(false);
    });
});

describe('hasOrganizationPolicy', () => {
    const organizationPolicyCatalog = buildEntitlementCatalog({
        [PLANS.PASS_BUSINESS]: [
            EntitlementName.Business,
            EntitlementName.FlagsPass,
            EntitlementName.OrganizationPolicy,
        ],
        [PLANS.PASS_PRO]: [EntitlementName.Business, EntitlementName.FlagsPass],
    });

    it('returns true for passbiz2024, which grants organization policy', () => {
        expect(
            createEntitlementResolverForSelection(organizationPolicyCatalog, PLANS.PASS_BUSINESS).hasOrganizationPolicy
        ).toBe(true);
    });

    it('returns false for passpro2024, which does not grant organization policy', () => {
        expect(
            createEntitlementResolverForSelection(organizationPolicyCatalog, PLANS.PASS_PRO).hasOrganizationPolicy
        ).toBe(false);
    });
});

describe('hasExternalManagedMembers', () => {
    const externalMembersCatalog = buildEntitlementCatalog({
        [PLANS.VPN_PRO]: [EntitlementName.Business, EntitlementName.ExternalManagedMembers],
        [PLANS.MAIL_PRO]: [EntitlementName.Business],
    });

    it('returns true for a plan that grants external managed members', () => {
        expect(
            createEntitlementResolverForSelection(externalMembersCatalog, PLANS.VPN_PRO).hasExternalManagedMembers
        ).toBe(true);
    });

    it('returns false for a plan without external managed members', () => {
        expect(
            createEntitlementResolverForSelection(externalMembersCatalog, PLANS.MAIL_PRO).hasExternalManagedMembers
        ).toBe(false);
    });
});

describe('hasDedicatedIpsOrIsVpnB2B', () => {
    const vpnBusinessCatalog = buildEntitlementCatalog({
        [PLANS.VPN_PRO]: [EntitlementName.Business, EntitlementName.FlagsVpn],
        [PLANS.VPN_BUSINESS]: [EntitlementName.Business, EntitlementName.FlagsVpn, EntitlementName.MaxDedicatedIps],
        [PLANS.BUNDLE_PRO_2024]: [EntitlementName.Business, EntitlementName.FlagsVpn, EntitlementName.FlagsInbox],
        [PLANS.PASS_BUSINESS]: [EntitlementName.Business, EntitlementName.FlagsPass],
        [PLANS.VPN2024]: [EntitlementName.FlagsVpn],
    });

    const hasDedicatedIpsOrIsVpnB2B = (plan: PLANS) =>
        createEntitlementResolverForSelection(vpnBusinessCatalog, buildSubscription(plan)).hasDedicatedIpsOrIsVpnB2B;

    it.each([PLANS.VPN_PRO, PLANS.VPN_BUSINESS, PLANS.BUNDLE_PRO_2024])(
        'returns true for VPN business plan %s',
        (plan) => {
            expect(hasDedicatedIpsOrIsVpnB2B(plan)).toBe(true);
        }
    );

    it.each([PLANS.PASS_BUSINESS, PLANS.VPN2024])('returns false for %s', (plan) => {
        expect(hasDedicatedIpsOrIsVpnB2B(plan)).toBe(false);
    });
});

describe('hasCustomDomainAddresses', () => {
    const customDomainCatalog = buildEntitlementCatalog({
        [PLANS.MAIL_PRO]: [EntitlementName.FlagsInbox, EntitlementName.CustomDomainAddresses],
        [PLANS.MEET_BUSINESS]: [EntitlementName.FlagsMeet, EntitlementName.CustomDomainAddresses],
        [PLANS.VPN_BUSINESS]: [EntitlementName.FlagsVpn, EntitlementName.MaxDomains],
    });

    const hasCustomDomainAddresses = (plan: PLANS) =>
        createEntitlementResolverForSelection(customDomainCatalog, plan).hasCustomDomainAddresses;

    it.each([PLANS.MAIL_PRO, PLANS.MEET_BUSINESS])('returns true for %s', (plan) => {
        expect(hasCustomDomainAddresses(plan)).toBe(true);
    });

    it('returns false for a plan that has domains only for SSO', () => {
        expect(hasCustomDomainAddresses(PLANS.VPN_BUSINESS)).toBe(false);
    });
});

describe('hasGroupMail', () => {
    it.each([PLANS.VISIONARY, PLANS.BUNDLE_PRO_2024, PLANS.BUNDLE_BIZ_2025] as const)('returns true for %s', (plan) => {
        expect(buildOrgAndUserEntitlementChecks({ subscriptionPlans: [plan] }).hasGroupMail).toBe(true);
    });

    it.each([
        PLANS.DRIVE_BUSINESS,
        PLANS.VPN_BUSINESS,
        PLANS.PASS_BUSINESS,
        PLANS.VPN_PRO,
        PLANS.MAIL,
        PLANS.MAIL_PRO,
    ] as const)('returns false for %s', (plan) => {
        expect(buildOrgAndUserEntitlementChecks({ subscriptionPlans: [plan] }).hasGroupMail).toBe(false);
    });

    it('returns false when groups and mail come from different subscriptions', () => {
        expect(
            buildOrgAndUserEntitlementChecks({ subscriptionPlans: [PLANS.DRIVE_BUSINESS, PLANS.MAIL] }).hasGroupMail
        ).toBe(false);
    });

    it('returns true when one of several subscriptions grants both groups and mail', () => {
        expect(
            buildOrgAndUserEntitlementChecks({ subscriptionPlans: [PLANS.LUMO, PLANS.BUNDLE_BIZ_2025] }).hasGroupMail
        ).toBe(true);
    });

    it.each(usersWhoCannotReadSubscriptions)('returns true for $case when the organization has group mail', (user) => {
        expect(buildOrgAndUserEntitlementChecks({ subscriptionPlans: [PLANS.VISIONARY], ...user }).hasGroupMail).toBe(
            true
        );
    });

    it.each(usersWhoCannotReadSubscriptions)(
        'returns false for $case when the organization has groups without mail',
        (user) => {
            expect(
                buildOrgAndUserEntitlementChecks({ subscriptionPlans: [PLANS.PASS_BUSINESS], ...user }).hasGroupMail
            ).toBe(false);
        }
    );

    it('returns false without entitlements', () => {
        expect(buildOrgAndUserEntitlementChecks({ subscriptionPlans: [] }).hasGroupMail).toBe(false);
    });
});

describe('hasOrgMailboxMigration', () => {
    it.each([PLANS.MAIL_PRO, PLANS.BUNDLE_PRO_2024, PLANS.BUNDLE_BIZ_2025] as const)('returns true for %s', (plan) => {
        expect(buildOrgAndUserEntitlementChecks({ subscriptionPlans: [plan] }).hasOrgMailboxMigration).toBe(true);
    });

    it.each([
        PLANS.MAIL,
        PLANS.FAMILY,
        PLANS.VISIONARY,
        PLANS.VPN_BUSINESS,
        PLANS.PASS_BUSINESS,
        PLANS.DRIVE_BUSINESS,
        PLANS.MEET_BUSINESS,
    ] as const)('returns false for %s', (plan) => {
        expect(buildOrgAndUserEntitlementChecks({ subscriptionPlans: [plan] }).hasOrgMailboxMigration).toBe(false);
    });

    it('returns false when business and mail come from different subscriptions', () => {
        expect(
            buildOrgAndUserEntitlementChecks({ subscriptionPlans: [PLANS.MAIL, PLANS.VPN_BUSINESS] })
                .hasOrgMailboxMigration
        ).toBe(false);
    });

    it('returns true for a member who cannot read the organization subscriptions', () => {
        expect(
            buildOrgAndUserEntitlementChecks({ subscriptionPlans: [PLANS.BUNDLE_PRO_2024], ...organizationMember })
                .hasOrgMailboxMigration
        ).toBe(true);
    });
});

describe('hasAdminConsole', () => {
    it.each([
        PLANS.MAIL_PRO,
        PLANS.BUNDLE_PRO_2024,
        PLANS.PASS_PRO,
        PLANS.VPN_PRO,
        PLANS.DUO,
        PLANS.FAMILY,
        PLANS.VISIONARY,
    ] as const)('returns true for %s', (plan) => {
        expect(buildOrgAndUserEntitlementChecks({ subscriptionPlans: [plan] }).hasAdminConsole).toBe(true);
    });

    it.each([PLANS.MAIL, PLANS.BUNDLE, PLANS.PASS, PLANS.VPN2024, PLANS.LUMO] as const)(
        'returns false for %s',
        (plan) => {
            expect(buildOrgAndUserEntitlementChecks({ subscriptionPlans: [plan] }).hasAdminConsole).toBe(false);
        }
    );

    it('returns false without a subscription', () => {
        expect(buildOrgAndUserEntitlementChecks({ subscriptionPlans: [] }).hasAdminConsole).toBe(false);
    });

    it('returns true for a member who cannot read the organization subscriptions', () => {
        expect(
            buildOrgAndUserEntitlementChecks({ subscriptionPlans: [PLANS.BUNDLE_PRO_2024], ...organizationMember })
                .hasAdminConsole
        ).toBe(true);
    });

    it('returns false for a consumer plan with multi-user but without full members', () => {
        const catalog = buildEntitlementCatalog({
            [PLANS.MEET]: [EntitlementName.FlagsMeet, EntitlementName.MultiUser],
        });
        expect(createEntitlementResolverForSelection(catalog, buildSubscription(PLANS.MEET)).hasAdminConsole).toBe(
            false
        );
    });
});

describe('hasB2BOnboarding', () => {
    it.each([PLANS.MAIL_PRO, PLANS.BUNDLE_PRO_2024, PLANS.BUNDLE_BIZ_2025] as const)('returns true for %s', (plan) => {
        expect(buildOrgAndUserEntitlementChecks({ subscriptionPlans: [plan] }).hasB2BOnboarding).toBe(true);
    });

    it.each([PLANS.MAIL, PLANS.PASS_BUSINESS, PLANS.VPN_BUSINESS] as const)('returns false for %s', (plan) => {
        expect(buildOrgAndUserEntitlementChecks({ subscriptionPlans: [plan] }).hasB2BOnboarding).toBe(false);
    });
});

describe('isDriveB2B', () => {
    it.each([PLANS.DRIVE_BUSINESS, PLANS.BUNDLE_PRO_2024, PLANS.BUNDLE_BIZ_2025] as const)(
        'returns true for %s',
        (plan) => {
            expect(buildOrgAndUserEntitlementChecks({ subscriptionPlans: [plan] }).isDriveB2B).toBe(true);
        }
    );

    it.each([PLANS.DRIVE, PLANS.DRIVE_LITE, PLANS.BUNDLE, PLANS.MAIL_PRO, PLANS.VPN_BUSINESS] as const)(
        'returns false for %s',
        (plan) => {
            expect(buildOrgAndUserEntitlementChecks({ subscriptionPlans: [plan] }).isDriveB2B).toBe(false);
        }
    );

    it('returns false when business and Drive come from different subscriptions', () => {
        expect(
            buildOrgAndUserEntitlementChecks({ subscriptionPlans: [PLANS.MAIL_PRO, PLANS.DRIVE_LITE] }).isDriveB2B
        ).toBe(false);
    });

    it('returns true for a member who cannot read the organization subscriptions', () => {
        expect(
            buildOrgAndUserEntitlementChecks({ subscriptionPlans: [PLANS.DRIVE_BUSINESS], ...organizationMember })
                .isDriveB2B
        ).toBe(true);
    });
});

describe('isPassB2BWithoutMail', () => {
    it.each([PLANS.PASS_PRO, PLANS.PASS_BUSINESS, PLANS.VPN_PASS_BUNDLE_BUSINESS] as const)(
        'returns true for %s',
        (plan) => {
            expect(buildOrgAndUserEntitlementChecks({ subscriptionPlans: [plan] }).isPassB2BWithoutMail).toBe(true);
        }
    );

    it.each([
        PLANS.BUNDLE_PRO_2024,
        PLANS.BUNDLE_BIZ_2025,
        PLANS.VPN_BUSINESS,
        PLANS.MAIL_PRO,
        PLANS.PASS,
        PLANS.FAMILY,
        PLANS.VISIONARY,
    ] as const)('returns false for %s', (plan) => {
        expect(buildOrgAndUserEntitlementChecks({ subscriptionPlans: [plan] }).isPassB2BWithoutMail).toBe(false);
    });

    it('returns true when Pass Business sits next to a Mail Plus subscription', () => {
        expect(
            buildOrgAndUserEntitlementChecks({ subscriptionPlans: [PLANS.MAIL, PLANS.PASS_BUSINESS] })
                .isPassB2BWithoutMail
        ).toBe(true);
    });

    it('returns false when business and Pass come from different subscriptions', () => {
        expect(
            buildOrgAndUserEntitlementChecks({ subscriptionPlans: [PLANS.PASS, PLANS.VPN_BUSINESS] })
                .isPassB2BWithoutMail
        ).toBe(false);
    });

    it('returns true for a member of a Pass Business organization', () => {
        expect(
            buildOrgAndUserEntitlementChecks({ subscriptionPlans: [PLANS.PASS_BUSINESS], ...organizationMember })
                .isPassB2BWithoutMail
        ).toBe(true);
    });

    it('returns false for a member of a Workspace organization', () => {
        expect(
            buildOrgAndUserEntitlementChecks({ subscriptionPlans: [PLANS.BUNDLE_PRO_2024], ...organizationMember })
                .isPassB2BWithoutMail
        ).toBe(false);
    });
});

describe('hasBusySlots', () => {
    it.each([
        PLANS.BUNDLE_PRO_2024,
        PLANS.BUNDLE_BIZ_2025,
        PLANS.VISIONARY,
        PLANS.FAMILY,
        PLANS.DUO,
        PLANS.MAIL_PRO,
    ] as const)('returns true for %s', (plan) => {
        expect(buildOrgAndUserEntitlementChecks({ subscriptionPlans: [plan] }).hasBusySlots).toBe(true);
    });

    it.each([
        PLANS.MAIL,
        PLANS.BUNDLE,
        PLANS.VPN_BUSINESS,
        PLANS.PASS_BUSINESS,
        PLANS.DRIVE_BUSINESS,
        PLANS.MEET_BUSINESS,
    ] as const)('returns false for %s', (plan) => {
        expect(buildOrgAndUserEntitlementChecks({ subscriptionPlans: [plan] }).hasBusySlots).toBe(false);
    });

    it('returns false when mail and multi-user come from different subscriptions', () => {
        expect(
            buildOrgAndUserEntitlementChecks({ subscriptionPlans: [PLANS.MAIL, PLANS.VPN_BUSINESS] }).hasBusySlots
        ).toBe(false);
    });

    it.each([PLANS.FAMILY, PLANS.BUNDLE_PRO_2024] as const)(
        'returns true for a member of a %s organization',
        (plan) => {
            expect(
                buildOrgAndUserEntitlementChecks({ subscriptionPlans: [plan], ...organizationMember }).hasBusySlots
            ).toBe(true);
        }
    );

    it('returns false for a member of a VPN Business organization', () => {
        expect(
            buildOrgAndUserEntitlementChecks({ subscriptionPlans: [PLANS.VPN_BUSINESS], ...organizationMember })
                .hasBusySlots
        ).toBe(false);
    });
});

describe('isLumoOnlyB2C', () => {
    const catalog = buildEntitlementCatalog(
        {
            ...prodCatalogGrantsForTesting,
            [PLANS.LUMO_BASIC]: [EntitlementName.FlagsLumo],
            [PLANS.LUMO_ULTRA]: [EntitlementName.FlagsLumo],
        },
        {
            [ADDON_NAMES.LUMO_MAIL]: [EntitlementName.FlagsLumo],
        }
    );

    const isLumoOnlyB2C = (selection: PlanIDs) =>
        createEntitlementResolverForSelection(catalog, selection).isLumoOnlyB2C;

    it.each([PLANS.LUMO_BASIC, PLANS.LUMO, PLANS.LUMO_ULTRA])('returns true for %s', (plan) => {
        expect(isLumoOnlyB2C({ [plan]: 1 })).toBe(true);
    });

    it.each([PLANS.LUMO_BUSINESS, PLANS.VISIONARY, PLANS.BUNDLE_BIZ_2025, PLANS.MAIL, PLANS.MEET_BUSINESS])(
        'returns false for %s',
        (plan) => {
            expect(isLumoOnlyB2C({ [plan]: 1 })).toBe(false);
        }
    );

    it('returns false for a Mail plan with the Lumo addon', () => {
        expect(isLumoOnlyB2C({ [PLANS.MAIL]: 1, [ADDON_NAMES.LUMO_MAIL]: 1 })).toBe(false);
    });

    it('returns false without a catalog', () => {
        expect(createEntitlementResolverForSelection(undefined, PLANS.LUMO).isLumoOnlyB2C).toBe(false);
    });

    it('returns true when one of several subscriptions is a B2C Lumo plan', () => {
        expect(buildOrgAndUserEntitlementChecks({ subscriptionPlans: [PLANS.MAIL, PLANS.LUMO] }).isLumoOnlyB2C).toBe(
            true
        );
    });

    it('returns false when Lumo comes from a bundle next to a single-product plan', () => {
        expect(
            buildOrgAndUserEntitlementChecks({ subscriptionPlans: [PLANS.VISIONARY, PLANS.MAIL] }).isLumoOnlyB2C
        ).toBe(false);
    });
});

describe('hasSmtpSubmission', () => {
    it.each([
        PLANS.MAIL,
        PLANS.BUNDLE,
        PLANS.DUO,
        PLANS.FAMILY,
        PLANS.VISIONARY,
        PLANS.MAIL_PRO,
        PLANS.BUNDLE_PRO_2024,
        PLANS.BUNDLE_BIZ_2025,
    ] as const)('returns true for %s', (plan) => {
        expect(buildOrgAndUserEntitlementChecks({ subscriptionPlans: [plan] }).hasSmtpSubmission).toBe(true);
    });

    it.each([PLANS.DRIVE_BUSINESS, PLANS.VPN2024, PLANS.PASS, PLANS.MEET_BUSINESS, PLANS.VPN_BUSINESS] as const)(
        'returns false for %s',
        (plan) => {
            expect(buildOrgAndUserEntitlementChecks({ subscriptionPlans: [plan] }).hasSmtpSubmission).toBe(false);
        }
    );

    it('returns true when Mail Plus comes next to VPN Plus', () => {
        expect(
            buildOrgAndUserEntitlementChecks({ subscriptionPlans: [PLANS.VPN2024, PLANS.MAIL] }).hasSmtpSubmission
        ).toBe(true);
    });

    it('returns true for a member who cannot read the organization subscriptions', () => {
        expect(
            buildOrgAndUserEntitlementChecks({ subscriptionPlans: [PLANS.BUNDLE_PRO_2024], ...organizationMember })
                .hasSmtpSubmission
        ).toBe(true);
    });
});

describe('Lumo API and Lumo credits', () => {
    const lumoEntitlements = [EntitlementName.FlagsLumo, EntitlementName.MaxLumoSeats];
    const lumoApiEntitlements = [...lumoEntitlements, EntitlementName.LumoApi, EntitlementName.LumoCredits];

    const lumoCatalog = buildEntitlementCatalog(
        {
            [PLANS.MAIL_BUSINESS]: [EntitlementName.FlagsInbox, EntitlementName.Business, EntitlementName.MultiUser],
            [PLANS.MAIL]: [EntitlementName.FlagsInbox],
            [PLANS.LUMO_BASIC]: lumoEntitlements,
            [PLANS.LUMO]: lumoEntitlements,
            [PLANS.LUMO_ULTRA]: lumoApiEntitlements,
        },
        {
            [ADDON_NAMES.LUMO_MAIL_BUSINESS]: [...lumoApiEntitlements, EntitlementName.Business],
            [ADDON_NAMES.LUMO_MAIL]: lumoEntitlements,
        }
    );

    const resolveFor = (planIDs: PlanIDs) => createEntitlementResolverForSelection(lumoCatalog, planIDs);

    it('grants the Lumo API and credits with the Lumo add-on on a business plan', () => {
        const resolver = resolveFor({ [PLANS.MAIL_BUSINESS]: 1, [ADDON_NAMES.LUMO_MAIL_BUSINESS]: 2 });

        expect(resolver.hasLumoApi).toBe(true);
        expect(resolver.isMultiUserWithLumoApi).toBe(true);
        expect(resolver.isLumoApiB2B).toBe(true);
        expect(resolver.hasLumoCredits).toBe(true);
    });

    it('grants neither without the Lumo add-on on a business plan', () => {
        const resolver = resolveFor({ [PLANS.MAIL_BUSINESS]: 1 });

        expect(resolver.hasLumoApi).toBe(false);
        expect(resolver.hasLumoCredits).toBe(false);
    });

    it('grants neither with the Lumo add-on on a consumer plan', () => {
        const resolver = resolveFor({ [PLANS.MAIL]: 1, [ADDON_NAMES.LUMO_MAIL]: 1 });

        expect(resolver.hasLumo).toBe(true);
        expect(resolver.hasLumoApi).toBe(false);
        expect(resolver.hasLumoCredits).toBe(false);
    });

    it.each([PLANS.LUMO_BASIC, PLANS.LUMO])('grants neither on %s', (plan) => {
        const resolver = resolveFor({ [plan]: 1 });

        expect(resolver.hasLumoApi).toBe(false);
        expect(resolver.hasLumoCredits).toBe(false);
    });

    it('grants both on Lumo Ultra', () => {
        const resolver = resolveFor({ [PLANS.LUMO_ULTRA]: 1 });

        expect(resolver.hasLumoApi).toBe(true);
        expect(resolver.isMultiUserWithLumoApi).toBe(false);
        expect(resolver.isLumoApiB2B).toBe(false);
        expect(resolver.hasLumoCredits).toBe(true);
    });
});
