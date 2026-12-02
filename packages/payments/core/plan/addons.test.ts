import { SubscriptionPlatform } from '@proton/shared/lib/payments/subscription/constants';

import { buildSubscription } from '../../testing/buildSubscription';
import { ADDON_NAMES, ADDON_PREFIXES, PLANS } from '../constants';
import type { PlanIDs } from '../interface';
import type { SupportedAddons } from './addons';
import { getSubscriptionSupportingAddon, getSupportedAddons, supportsAddonType, supportsMemberAddon } from './addons';

describe('getSupportedAddons', () => {
    describe('B2C plans', () => {
        it('should return correct addons for PLANS.MAIL', () => {
            const planIDs: PlanIDs = { [PLANS.MAIL]: 1 };
            const result = getSupportedAddons(planIDs);
            const expected: SupportedAddons = {
                [ADDON_NAMES.LUMO_MAIL]: true,
                [ADDON_NAMES.MEET_MAIL]: true,
            };
            expect(result).toEqual(expected);
        });

        it('should return correct addons for PLANS.DRIVE', () => {
            const planIDs: PlanIDs = { [PLANS.DRIVE]: 1 };
            const result = getSupportedAddons(planIDs);
            const expected: SupportedAddons = {
                [ADDON_NAMES.LUMO_DRIVE]: true,
                [ADDON_NAMES.MEET_DRIVE]: true,
            };
            expect(result).toEqual(expected);
        });

        it('should return correct addons for PLANS.DRIVE_1TB', () => {
            const planIDs: PlanIDs = { [PLANS.DRIVE_1TB]: 1 };
            const result = getSupportedAddons(planIDs);
            const expected: SupportedAddons = {
                [ADDON_NAMES.LUMO_DRIVE_1TB]: true,
                [ADDON_NAMES.MEET_DRIVE_1TB]: true,
            };
            expect(result).toEqual(expected);
        });

        it('should return correct addons for PLANS.PASS', () => {
            const planIDs: PlanIDs = { [PLANS.PASS]: 1 };
            const result = getSupportedAddons(planIDs);
            const expected: SupportedAddons = {
                [ADDON_NAMES.LUMO_PASS]: true,
                [ADDON_NAMES.MEET_PASS]: true,
            };
            expect(result).toEqual(expected);
        });

        it('should return correct addons for PLANS.VPN_PASS_BUNDLE', () => {
            const planIDs: PlanIDs = { [PLANS.VPN_PASS_BUNDLE]: 1 };
            const result = getSupportedAddons(planIDs);
            const expected: SupportedAddons = {
                [ADDON_NAMES.MEET_VPN_PASS_BUNDLE]: true,
            };
            expect(result).toEqual(expected);
        });

        it('should return correct addons for PLANS.PASS_FAMILY', () => {
            const planIDs: PlanIDs = { [PLANS.PASS_FAMILY]: 1 };
            const result = getSupportedAddons(planIDs);
            const expected: SupportedAddons = {
                [ADDON_NAMES.LUMO_PASS_FAMILY]: true,
                [ADDON_NAMES.MEET_PASS_FAMILY]: true,
            };
            expect(result).toEqual(expected);
        });

        it('should return correct addons for PLANS.VPN2024', () => {
            const planIDs: PlanIDs = { [PLANS.VPN2024]: 1 };
            const result = getSupportedAddons(planIDs);
            const expected: SupportedAddons = {
                [ADDON_NAMES.LUMO_VPN2024]: true,
                [ADDON_NAMES.MEET_VPN2024]: true,
            };
            expect(result).toEqual(expected);
        });

        it('should return correct addons for PLANS.BUNDLE', () => {
            const planIDs: PlanIDs = { [PLANS.BUNDLE]: 1 };
            const result = getSupportedAddons(planIDs);
            const expected: SupportedAddons = {
                [ADDON_NAMES.LUMO_BUNDLE]: true,
                [ADDON_NAMES.MEET_BUNDLE]: true,
            };
            expect(result).toEqual(expected);
        });

        it('should return correct addons for PLANS.FAMILY', () => {
            const planIDs: PlanIDs = { [PLANS.FAMILY]: 1 };
            const result = getSupportedAddons(planIDs);
            const expected: SupportedAddons = {
                [ADDON_NAMES.LUMO_FAMILY]: true,
                [ADDON_NAMES.MEET_FAMILY]: true,
            };
            expect(result).toEqual(expected);
        });

        it('should return correct addons for PLANS.DUO', () => {
            const planIDs: PlanIDs = { [PLANS.DUO]: 1 };
            const result = getSupportedAddons(planIDs);
            const expected: SupportedAddons = {
                [ADDON_NAMES.LUMO_DUO]: true,
                [ADDON_NAMES.MEET_DUO]: true,
            };
            expect(result).toEqual(expected);
        });
    });

    describe('B2B plans', () => {
        it('should return correct addons for PLANS.MAIL_PRO', () => {
            const planIDs: PlanIDs = { [PLANS.MAIL_PRO]: 1 };
            const result = getSupportedAddons(planIDs);
            const expected: SupportedAddons = {
                [ADDON_NAMES.MEMBER_MAIL_PRO]: true,
                [ADDON_NAMES.MEMBER_SCRIBE_MAIL_PRO]: true,
                [ADDON_NAMES.LUMO_MAIL_PRO]: true,
                [ADDON_NAMES.MEET_MAIL_PRO]: true,
            };
            expect(result).toEqual(expected);
        });

        it('should return correct addons for PLANS.MAIL_BUSINESS', () => {
            const planIDs: PlanIDs = { [PLANS.MAIL_BUSINESS]: 1 };
            const result = getSupportedAddons(planIDs);
            const expected: SupportedAddons = {
                [ADDON_NAMES.MEMBER_MAIL_BUSINESS]: true,
                [ADDON_NAMES.MEMBER_SCRIBE_MAIL_BUSINESS]: true,
                [ADDON_NAMES.LUMO_MAIL_BUSINESS]: true,
                [ADDON_NAMES.MEET_MAIL_BUSINESS]: true,
            };
            expect(result).toEqual(expected);
        });

        it('should return correct addons for PLANS.DRIVE_BUSINESS', () => {
            const planIDs: PlanIDs = { [PLANS.DRIVE_BUSINESS]: 1 };
            const result = getSupportedAddons(planIDs);
            const expected: SupportedAddons = {
                [ADDON_NAMES.MEMBER_DRIVE_BUSINESS]: true,
                [ADDON_NAMES.LUMO_DRIVE_BUSINESS]: true,
                [ADDON_NAMES.MEET_DRIVE_BUSINESS]: true,
            };
            expect(result).toEqual(expected);
        });

        it('should return correct addons for PLANS.BUNDLE_PRO', () => {
            const planIDs: PlanIDs = { [PLANS.BUNDLE_PRO]: 1 };
            const result = getSupportedAddons(planIDs);
            const expected: SupportedAddons = {
                [ADDON_NAMES.MEMBER_BUNDLE_PRO]: true,
                [ADDON_NAMES.DOMAIN_BUNDLE_PRO]: true,
                [ADDON_NAMES.IP_BUNDLE_PRO]: true,
                [ADDON_NAMES.MEMBER_SCRIBE_BUNDLE_PRO]: true,
                [ADDON_NAMES.LUMO_BUNDLE_PRO]: true,
                [ADDON_NAMES.MEET_BUNDLE_PRO]: true,
            };
            expect(result).toEqual(expected);
        });

        it('should return correct addons for PLANS.BUNDLE_PRO_2024', () => {
            const planIDs: PlanIDs = { [PLANS.BUNDLE_PRO_2024]: 1 };
            const result = getSupportedAddons(planIDs);
            const expected: SupportedAddons = {
                [ADDON_NAMES.MEMBER_BUNDLE_PRO_2024]: true,
                [ADDON_NAMES.DOMAIN_BUNDLE_PRO_2024]: true,
                [ADDON_NAMES.IP_BUNDLE_PRO_2024]: true,
                [ADDON_NAMES.MEMBER_SCRIBE_BUNDLE_PRO_2024]: true,
                [ADDON_NAMES.LUMO_BUNDLE_PRO_2024]: true,
            };
            expect(result).toEqual(expected);
        });

        it('should return correct addons for PLANS.BUNDLE_BIZ_2025', () => {
            const planIDs: PlanIDs = { [PLANS.BUNDLE_BIZ_2025]: 1 };
            const result = getSupportedAddons(planIDs);
            const expected: SupportedAddons = {
                [ADDON_NAMES.MEMBER_BUNDLE_BIZ_2025]: true,
                [ADDON_NAMES.DOMAIN_BUNDLE_BIZ_2025]: true,
                [ADDON_NAMES.IP_BUNDLE_BIZ_2025]: true,
            };
            expect(result).toEqual(expected);
        });

        it('should return correct addons for PLANS.VPN_PRO', () => {
            const planIDs: PlanIDs = { [PLANS.VPN_PRO]: 1 };
            const result = getSupportedAddons(planIDs);
            const expected: SupportedAddons = {
                [ADDON_NAMES.MEMBER_VPN_PRO]: true,
                [ADDON_NAMES.LUMO_VPN_PRO]: true,
                [ADDON_NAMES.MEET_VPN_PRO]: true,
            };
            expect(result).toEqual(expected);
        });

        it('should return correct addons for PLANS.VPN_BUSINESS', () => {
            const planIDs: PlanIDs = { [PLANS.VPN_BUSINESS]: 1 };
            const result = getSupportedAddons(planIDs);
            const expected: SupportedAddons = {
                [ADDON_NAMES.MEMBER_VPN_BUSINESS]: true,
                [ADDON_NAMES.IP_VPN_BUSINESS]: true,
                [ADDON_NAMES.LUMO_VPN_BUSINESS]: true,
                [ADDON_NAMES.MEET_VPN_BUSINESS]: true,
                [ADDON_NAMES.DOMAIN_VPN_BUSINESS]: true,
            };
            expect(result).toEqual(expected);
        });

        it('should return correct addons for PLANS.PASS_PRO', () => {
            const planIDs: PlanIDs = { [PLANS.PASS_PRO]: 1 };
            const result = getSupportedAddons(planIDs);
            const expected: SupportedAddons = {
                [ADDON_NAMES.MEMBER_PASS_PRO]: true,
                [ADDON_NAMES.LUMO_PASS_PRO]: true,
                [ADDON_NAMES.MEET_PASS_PRO]: true,
            };
            expect(result).toEqual(expected);
        });

        it('should return correct addons for PLANS.PASS_BUSINESS', () => {
            const planIDs: PlanIDs = { [PLANS.PASS_BUSINESS]: 1 };
            const result = getSupportedAddons(planIDs);
            const expected: SupportedAddons = {
                [ADDON_NAMES.MEMBER_PASS_BUSINESS]: true,
                [ADDON_NAMES.LUMO_PASS_BUSINESS]: true,
                [ADDON_NAMES.MEET_PASS_BUSINESS]: true,
                [ADDON_NAMES.MSP_PASS_BUSINESS]: true,
            };
            expect(result).toEqual(expected);
        });

        it('should return correct addons for PLANS.VPN_PASS_BUNDLE_BUSINESS', () => {
            const planIDs: PlanIDs = { [PLANS.VPN_PASS_BUNDLE_BUSINESS]: 1 };
            const result = getSupportedAddons(planIDs);
            const expected: SupportedAddons = {
                [ADDON_NAMES.MEMBER_VPN_PASS_BUNDLE_BUSINESS]: true,
                [ADDON_NAMES.LUMO_VPN_PASS_BUNDLE_BUSINESS]: true,
                [ADDON_NAMES.IP_VPN_PASS_BUNDLE_BUSINESS]: true,
                [ADDON_NAMES.MEET_VPN_PASS_BUNDLE_BUSINESS]: true,
            };
            expect(result).toEqual(expected);
        });

        it('should return correct addons for PLANS.LUMO', () => {
            const planIDs: PlanIDs = { [PLANS.LUMO]: 1 };
            const result = getSupportedAddons(planIDs);
            const expected: SupportedAddons = {
                [ADDON_NAMES.MEET_LUMO]: true,
            };
            expect(result).toEqual(expected);
        });

        it('should return correct addons for PLANS.LUMO_BUSINESS', () => {
            const planIDs: PlanIDs = { [PLANS.LUMO_BUSINESS]: 1 };
            const result = getSupportedAddons(planIDs);
            const expected: SupportedAddons = {
                [ADDON_NAMES.MEMBER_LUMO_BUSINESS]: true,
                [ADDON_NAMES.MEET_LUMO_BUSINESS]: true,
            };
            expect(result).toEqual(expected);
        });

        it('should return correct addons for PLANS.MEET_BUSINESS', () => {
            const planIDs: PlanIDs = { [PLANS.MEET_BUSINESS]: 1 };
            const result = getSupportedAddons(planIDs);
            const expected: SupportedAddons = {
                [ADDON_NAMES.MEMBER_MEET_BUSINESS]: true,
                [ADDON_NAMES.LUMO_MEET_BUSINESS]: true,
            };
            expect(result).toEqual(expected);
        });

        it('should return correct addons for PLANS.MEET', () => {
            const planIDs: PlanIDs = { [PLANS.MEET]: 1 };
            const result = getSupportedAddons(planIDs);
            const expected: SupportedAddons = {
                [ADDON_NAMES.MEMBER_MEET]: true,
                [ADDON_NAMES.LUMO_MEET]: true,
            };
            expect(result).toEqual(expected);
        });
    });

    describe('Plans without supported addons', () => {
        it.each([PLANS.FREE, PLANS.VPN, PLANS.DRIVE_LITE, PLANS.VISIONARY, PLANS.PASS_LIFETIME])(
            'should return empty object for %s',
            (plan) => {
                const planIDs: PlanIDs = { [plan]: 1 };
                const result = getSupportedAddons(planIDs);
                expect(result).toEqual({});
            }
        );
    });

    describe('Edge cases', () => {
        it('should return empty object for empty planIDs', () => {
            const planIDs: PlanIDs = {};
            const result = getSupportedAddons(planIDs);
            expect(result).toEqual({});
        });

        it('should handle plans with zero quantity', () => {
            const planIDs: PlanIDs = { [PLANS.MAIL]: 0 };
            const result = getSupportedAddons(planIDs);
            expect(result).toEqual({});
        });

        it('should handle mixed zero and non-zero quantities', () => {
            const planIDs: PlanIDs = {
                [PLANS.MAIL]: 0,
                [PLANS.DRIVE]: 1,
            };
            const result = getSupportedAddons(planIDs);
            const expected: SupportedAddons = {
                [ADDON_NAMES.LUMO_DRIVE]: true,
                [ADDON_NAMES.MEET_DRIVE]: true,
            };
            expect(result).toEqual(expected);
        });

        it('should handle undefined plan values', () => {
            const planIDs: PlanIDs = {
                [PLANS.MAIL]: undefined,
                [PLANS.DRIVE]: 1,
            };
            const result = getSupportedAddons(planIDs);
            const expected: SupportedAddons = {
                [ADDON_NAMES.LUMO_DRIVE]: true,
                [ADDON_NAMES.MEET_DRIVE]: true,
            };
            expect(result).toEqual(expected);
        });
    });

    describe('Completeness verification', () => {
        // This test ensures we haven't missed any plan mappings
        it('should have tests for all plans that return non-empty addons', () => {
            const allPlans = Object.values(PLANS);
            const plansWithAddons: PLANS[] = [];

            for (const plan of allPlans) {
                const planIDs: PlanIDs = { [plan]: 1 };
                const addons = getSupportedAddons(planIDs);
                if (Object.keys(addons).length > 0) {
                    plansWithAddons.push(plan);
                }
            }

            const expectedPlansWithAddons = [
                // B2C plans
                PLANS.MAIL,
                PLANS.DRIVE,
                PLANS.DRIVE_1TB,
                PLANS.PASS,
                PLANS.PASS_FAMILY,
                PLANS.VPN2024,
                PLANS.BUNDLE,
                PLANS.FAMILY,
                PLANS.LUMO,
                PLANS.DUO,
                PLANS.MEET,
                PLANS.VPN_PASS_BUNDLE,
                // B2B plans
                PLANS.MAIL_PRO,
                PLANS.MAIL_BUSINESS,
                PLANS.DRIVE_BUSINESS,
                PLANS.BUNDLE_PRO,
                PLANS.BUNDLE_PRO_2024,
                PLANS.BUNDLE_BIZ_2025,
                PLANS.VPN_PRO,
                PLANS.VPN_BUSINESS,
                PLANS.PASS_PRO,
                PLANS.PASS_BUSINESS,
                PLANS.PASS_BASIC,
                PLANS.LUMO_BUSINESS,
                PLANS.VPN_PASS_BUNDLE_BUSINESS,
                PLANS.MEET_BUSINESS,
            ];

            expect(plansWithAddons.sort()).toEqual(expectedPlansWithAddons.sort());
        });
    });
});

describe('supportsMemberAddon', () => {
    it('should return true if the plan supports member addon', () => {
        expect(supportsMemberAddon({ [PLANS.MAIL_PRO]: 1 })).toBe(true);
    });

    it('should return false if the plan does not support member addon', () => {
        expect(supportsMemberAddon({ [PLANS.MAIL]: 1 })).toBe(false);
    });
});

describe('supportsAddonType', () => {
    it.each([PLANS.VPN_BUSINESS, PLANS.BUNDLE_PRO_2024, PLANS.BUNDLE_BIZ_2025, PLANS.VPN_PASS_BUNDLE_BUSINESS])(
        'should return true for the IP addon on %s',
        (plan) => {
            expect(supportsAddonType({ [plan]: 1 }, ADDON_PREFIXES.IP)).toBe(true);
        }
    );

    it.each([PLANS.VPN_PRO, PLANS.PASS_BUSINESS, PLANS.MAIL_PRO, PLANS.VPN2024])(
        'should return false for the IP addon on %s',
        (plan) => {
            expect(supportsAddonType({ [plan]: 1 }, ADDON_PREFIXES.IP)).toBe(false);
        }
    );

    it('should return false for an empty selection', () => {
        expect(supportsAddonType({}, ADDON_PREFIXES.IP)).toBe(false);
    });
});

describe('getSubscriptionSupportingAddon', () => {
    it('returns the first subscription whose plan supports the addon', () => {
        const passPro = buildSubscription(PLANS.PASS_PRO);
        const mailPro = buildSubscription(PLANS.MAIL_PRO);
        const bundlePro = buildSubscription(PLANS.BUNDLE_PRO_2024);

        expect(getSubscriptionSupportingAddon([passPro, mailPro, bundlePro], ADDON_PREFIXES.SCRIBE)).toBe(mailPro);
    });

    it('skips subscriptions managed by a store, which cannot take addons on the web', () => {
        const iosMailPlus = buildSubscription(PLANS.MAIL, { External: SubscriptionPlatform.iOS });
        const passPlus = buildSubscription(PLANS.PASS);

        expect(getSubscriptionSupportingAddon([iosMailPlus, passPlus], ADDON_PREFIXES.LUMO)).toBe(passPlus);
        expect(getSubscriptionSupportingAddon([iosMailPlus], ADDON_PREFIXES.LUMO)).toBeUndefined();
    });

    it('returns undefined when no subscription supports the addon', () => {
        expect(
            getSubscriptionSupportingAddon([buildSubscription(PLANS.PASS_PRO)], ADDON_PREFIXES.SCRIBE)
        ).toBeUndefined();
    });

    it('returns undefined without subscriptions', () => {
        expect(getSubscriptionSupportingAddon([], ADDON_PREFIXES.SCRIBE)).toBeUndefined();
    });
});
