import { PLANS } from '@proton/payments/core/constants';
import { EntitlementName } from '@proton/payments/core/entitlements/entitlement-names';
import {
    type EntitlementCatalog,
    EntitlementMergeStrategy,
    EntitlementScope,
    EntitlementType,
} from '@proton/payments/core/entitlements/interface';

import {
    getIncludedFeatureUpsellCopy,
    getLimitUpgradePath,
    getLimitUpsellCopy,
    getLimitUpsellFeatureIds,
    getLimitUpsellMove,
    getPlanLimit,
    isIncludedFeature,
} from './lumoLimitUpsell';

const UNLIMITED = 2147483647;

describe('getLimitUpsellMove', () => {
    it('sells Plus to users without a seat, Plus to Basic, Ultra to Plus', () => {
        expect(getLimitUpsellMove('free', PLANS.LUMO)).toBe('free-plus');
        expect(getLimitUpsellMove('basic', PLANS.LUMO)).toBe('basic-plus');
        expect(getLimitUpsellMove('plus', PLANS.LUMO_ULTRA)).toBe('plus-ultra');
    });
});

describe('getLimitUpgradePath', () => {
    it('maps the offer to the popup', () => {
        expect(getLimitUpgradePath({ kind: 'checkout', plan: PLANS.LUMO })).toBe('checkout');
        expect(getLimitUpgradePath({ kind: 'ask-admin' })).toBe('admin');
        expect(getLimitUpgradePath({ kind: 'none' })).toBe('none');
    });
});

// Spec §5: the Figma copy per move.
describe('getLimitUpsellCopy', () => {
    it('Free → Plus, schedules', () => {
        expect(getLimitUpsellCopy({ feature: 'schedules', move: 'free-plus', currentLimit: 1, nextLimit: 10 })).toEqual(
            {
                title: 'Add more Schedules with Lumo Plus',
                description: 'Upgrade to Lumo Plus for up to 10 Schedules, more usage and extended image generation.',
                limitRow: 'Up to 10 Schedules',
                upgradeAction: 'Upgrade to Plus',
            }
        );
    });

    it('Free → Plus, projects: "maximum Skills and Projects" when Plus has no limit', () => {
        expect(
            getLimitUpsellCopy({ feature: 'projects', move: 'free-plus', currentLimit: 1, nextLimit: UNLIMITED })
        ).toEqual({
            title: 'Add more Projects with Lumo Plus',
            description:
                'Upgrade to Lumo Plus for maximum Skills and Projects, more usage and extended image generation.',
            limitRow: 'Maximum Skills and Projects',
            upgradeAction: 'Upgrade to Plus',
        });
    });

    it('Basic → Plus, schedules', () => {
        expect(
            getLimitUpsellCopy({ feature: 'schedules', move: 'basic-plus', currentLimit: 3, nextLimit: 10 })
        ).toEqual({
            title: 'Add more Schedules with Lumo Plus',
            description:
                'Lumo Basic includes up to 3 Schedules. Upgrade to Lumo Plus for up to 10 Schedules, 2x Basic usage and extended image generation.',
            limitRow: 'Up to 10 Schedules',
            upgradeAction: 'Upgrade to Plus',
        });
    });

    it('Basic → Plus, skills', () => {
        expect(
            getLimitUpsellCopy({ feature: 'skills', move: 'basic-plus', currentLimit: 5, nextLimit: UNLIMITED })
        ).toMatchObject({
            title: 'Add more Skills with Lumo Plus',
            description:
                'Lumo Basic includes up to 5 Skills. Upgrade to Lumo Plus for maximum Skills and Projects, 2x Basic usage and extended image generation.',
            limitRow: 'Maximum Skills and Projects',
        });
    });

    it('Plus → Ultra, schedules', () => {
        expect(
            getLimitUpsellCopy({ feature: 'schedules', move: 'plus-ultra', currentLimit: 10, nextLimit: 50 })
        ).toEqual({
            title: 'Add more Schedules with Lumo Ultra',
            description:
                'Lumo Plus includes up to 10 Schedules. Upgrade to Lumo Ultra for up to 50 Schedules, 5x Plus usage, maximum image generation and API access.',
            limitRow: 'Up to 50 Schedules',
            upgradeAction: 'Upgrade to Ultra',
        });
    });

    it('names no number when the catalog failed, never the pre-2026 limits', () => {
        expect(
            getLimitUpsellCopy({ feature: 'schedules', move: 'basic-plus', currentLimit: 3, nextLimit: undefined })
        ).toMatchObject({
            description:
                'Lumo Basic includes up to 3 Schedules. Upgrade to Lumo Plus for more Schedules, 2x Basic usage and extended image generation.',
            limitRow: 'More Schedules',
        });
    });

    it('uses the singular for a limit of 1', () => {
        expect(
            getLimitUpsellCopy({ feature: 'projects', move: 'basic-plus', currentLimit: 1, nextLimit: 1 }).limitRow
        ).toBe('Up to 1 Project');
    });
});

describe('getLimitUpsellFeatureIds', () => {
    it('lists the Figma bullets after the limit row', () => {
        expect(getLimitUpsellFeatureIds('free-plus')).toEqual(['lumo-more-usage', 'lumo-extended-image-generation']);
        expect(getLimitUpsellFeatureIds('basic-plus')).toEqual([
            'lumo-twice-basic-usage',
            'lumo-extended-image-generation',
        ]);
        expect(getLimitUpsellFeatureIds('plus-ultra')).toEqual([
            'lumo-five-times-plus-usage',
            'lumo-maximum-image-generation',
            'lumo-api-access',
        ]);
    });
});

describe('getPlanLimit', () => {
    it('is undefined without a catalog', () => {
        expect(getPlanLimit(undefined, PLANS.LUMO, 'schedules')).toBeUndefined();
    });

    it('is undefined when the catalog has no lumo-* entitlement for the plan', () => {
        expect(getPlanLimit({ Plans: [], Addons: [] }, PLANS.LUMO, 'schedules')).toBeUndefined();
    });

    it('reads the plan limit from the catalog', () => {
        const catalog: EntitlementCatalog = {
            Plans: [
                {
                    Name: PLANS.LUMO,
                    Entitlements: [
                        {
                            Name: EntitlementName.LumoMaxSchedules,
                            Type: EntitlementType.Value,
                            Quantity: 10,
                            Scope: EntitlementScope.Member,
                            MergeStrategy: EntitlementMergeStrategy.Max,
                        },
                    ],
                },
            ],
            Addons: [],
        };
        expect(getPlanLimit(catalog, PLANS.LUMO, 'schedules')).toBe(10);
    });
});

describe('isIncludedFeature', () => {
    it('is true only for features a plan includes or not, rather than a number of', () => {
        expect(isIncludedFeature('skill-sets')).toBe(true);
        expect(isIncludedFeature('skills')).toBe(false);
        expect(isIncludedFeature('projects')).toBe(false);
        expect(isIncludedFeature('schedules')).toBe(false);
    });
});

describe('getIncludedFeatureUpsellCopy', () => {
    it('Free → Plus, skill sets', () => {
        expect(getIncludedFeatureUpsellCopy('skill-sets', 'free-plus')).toEqual({
            title: 'Add Skill sets with Lumo Plus',
            description:
                "Skill sets aren't included in your plan. Upgrade to Lumo Plus for Skill sets, more usage and extended image generation.",
            limitRow: 'Skill sets',
            upgradeAction: 'Upgrade to Plus',
        });
    });

    it('Basic → Plus, skill sets', () => {
        expect(getIncludedFeatureUpsellCopy('skill-sets', 'basic-plus')).toEqual({
            title: 'Add Skill sets with Lumo Plus',
            description:
                "Lumo Basic doesn't include Skill sets. Upgrade to Lumo Plus for Skill sets, 2x Basic usage and extended image generation.",
            limitRow: 'Skill sets',
            upgradeAction: 'Upgrade to Plus',
        });
    });

    it('Plus → Ultra, skill sets', () => {
        expect(getIncludedFeatureUpsellCopy('skill-sets', 'plus-ultra')).toMatchObject({
            title: 'Add Skill sets with Lumo Ultra',
            upgradeAction: 'Upgrade to Ultra',
        });
    });
});
