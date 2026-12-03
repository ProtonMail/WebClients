import { EntitlementName } from '@proton/payments/core/entitlements/entitlement-names';
import { type Entitlements, EntitlementScope, EntitlementType } from '@proton/payments/core/entitlements/interface';

import {
    FREE_PROJECT_LIMIT,
    UNLIMITED_ENTITLEMENT_QUANTITY,
    getLumoLimits,
    usesLumoEntitlementLimits,
} from './lumoLimits';

const lumoEntitlements = (quantities: Partial<Record<EntitlementName, number>>): Entitlements => {
    return {
        UserEntitlements: [],
        MemberEntitlements: [],
        // Member-scoped entitlements come at the organization level; MemberEntitlements only holds admin overrides.
        OrganizationEntitlements: Object.entries(quantities).map(([name, quantity]) => {
            return {
                Name: name as EntitlementName,
                Type: EntitlementType.Value,
                Quantity: quantity ?? 0,
                Scope: EntitlementScope.Member,
            };
        }),
    };
};

const free = { tier: 'free', hasLumoPlus: false, hasLumoB2B: false } as const;
const basic = { tier: 'basic', hasLumoPlus: true, hasLumoB2B: false } as const;
const plus = { tier: 'plus', hasLumoPlus: true, hasLumoB2B: false } as const;
const ultra = { tier: 'ultra', hasLumoPlus: true, hasLumoB2B: false } as const;
const visionary = { tier: 'visionary', hasLumoPlus: true, hasLumoB2B: false } as const;
const business = { tier: 'business', hasLumoPlus: true, hasLumoB2B: true } as const;

const preLimitsFree = { maxActiveSkills: 1, skillSets: false, maxSchedules: 1, maxProjects: FREE_PROJECT_LIMIT };
const prePlusLimits = {
    maxActiveSkills: 50,
    skillSets: true,
    maxSchedules: 10,
    maxProjects: UNLIMITED_ENTITLEMENT_QUANTITY,
};

const basicEntitlements = lumoEntitlements({
    [EntitlementName.LumoMaxSkills]: 5,
    [EntitlementName.LumoMaxProjects]: 5,
    [EntitlementName.LumoMaxSchedules]: 3,
});

const ultraEntitlements = lumoEntitlements({
    [EntitlementName.LumoMaxSkills]: UNLIMITED_ENTITLEMENT_QUANTITY,
    [EntitlementName.LumoMaxProjects]: UNLIMITED_ENTITLEMENT_QUANTITY,
    [EntitlementName.LumoMaxSchedules]: 50,
});

describe('getLumoLimits', () => {
    describe('with LumoPlans2026 off (as on main)', () => {
        const isLumoPlans2026 = false;

        it('gives free users the hard-coded limits', () => {
            expect(getLumoLimits({ entitlements: undefined, ...free, isLumoPlans2026 })).toEqual(preLimitsFree);
        });

        it('gives any Lumo seat the Lumo Plus limits, whatever the entitlements say', () => {
            expect(getLumoLimits({ entitlements: basicEntitlements, ...basic, isLumoPlans2026 })).toEqual(
                prePlusLimits
            );
            expect(getLumoLimits({ entitlements: ultraEntitlements, ...ultra, isLumoPlans2026 })).toEqual(
                prePlusLimits
            );
        });

        it('gives a business seat the business limits', () => {
            expect(getLumoLimits({ entitlements: basicEntitlements, ...business, isLumoPlans2026 })).toMatchObject({
                maxActiveSkills: 50,
                maxSchedules: 50,
            });
        });
    });

    describe('with LumoPlans2026 on', () => {
        const isLumoPlans2026 = true;

        it('gives free users the hard-coded limits: they have no lumo-* entitlements', () => {
            expect(getLumoLimits({ entitlements: lumoEntitlements({}), ...free, isLumoPlans2026 })).toEqual(
                preLimitsFree
            );
            expect(getLumoLimits({ entitlements: basicEntitlements, ...free, isLumoPlans2026 })).toEqual(preLimitsFree);
        });

        it('uses the Lumo Basic limits, without skill sets (§6: 5 / 5 / 3)', () => {
            expect(getLumoLimits({ entitlements: basicEntitlements, ...basic, isLumoPlans2026 })).toEqual({
                maxActiveSkills: 5,
                skillSets: false,
                maxSchedules: 3,
                maxProjects: 5,
            });
        });

        it('uses the Lumo Ultra limits rather than the Lumo Plus ones (§6: max / max / 50)', () => {
            expect(getLumoLimits({ entitlements: ultraEntitlements, ...ultra, isLumoPlans2026 })).toMatchObject({
                maxActiveSkills: UNLIMITED_ENTITLEMENT_QUANTITY,
                maxSchedules: 50,
                maxProjects: UNLIMITED_ENTITLEMENT_QUANTITY,
            });
        });

        it('keeps the Lumo Plus limits for a Lumo seat without lumo-* entitlements', () => {
            expect(getLumoLimits({ entitlements: lumoEntitlements({}), ...plus, isLumoPlans2026 })).toEqual(
                prePlusLimits
            );
        });

        it('keeps the business limits for a business seat without lumo-* entitlements', () => {
            expect(getLumoLimits({ entitlements: lumoEntitlements({}), ...business, isLumoPlans2026 })).toMatchObject({
                maxActiveSkills: 50,
                maxSchedules: 50,
            });
        });

        it('falls back to the limits of each tier when the entitlements failed to load', () => {
            expect(getLumoLimits({ entitlements: undefined, ...plus, isLumoPlans2026 })).toEqual(prePlusLimits);
            expect(getLumoLimits({ entitlements: undefined, ...free, isLumoPlans2026 })).toEqual(preLimitsFree);
            expect(getLumoLimits({ entitlements: undefined, ...basic, isLumoPlans2026 })).toEqual({
                maxActiveSkills: 5,
                skillSets: false,
                maxSchedules: 3,
                maxProjects: 5,
            });
            expect(getLumoLimits({ entitlements: undefined, ...ultra, isLumoPlans2026 })).toMatchObject({
                maxSchedules: 50,
            });
            expect(getLumoLimits({ entitlements: undefined, ...visionary, isLumoPlans2026 })).toMatchObject({
                maxSchedules: 50,
            });
        });

        it('falls back per limit when only some entitlements are granted', () => {
            const entitlements = lumoEntitlements({ [EntitlementName.LumoMaxSchedules]: 50 });

            expect(getLumoLimits({ entitlements, ...plus, isLumoPlans2026 })).toMatchObject({
                maxActiveSkills: 50,
                maxSchedules: 50,
            });
        });
    });
});

describe('usesLumoEntitlementLimits', () => {
    it('is true only with the flag on and a Lumo seat', () => {
        expect(usesLumoEntitlementLimits({ isLumoPlans2026: true, hasLumoPlus: true })).toBe(true);
        expect(usesLumoEntitlementLimits({ isLumoPlans2026: false, hasLumoPlus: true })).toBe(false);
        expect(usesLumoEntitlementLimits({ isLumoPlans2026: true, hasLumoPlus: false })).toBe(false);
    });
});
