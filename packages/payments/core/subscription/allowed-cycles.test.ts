import { APPS } from '@proton/shared/lib/constants';
import type { Plan } from '@proton/shared/lib/payments/plan/interface';

import { buildSubscription } from '../../testing/buildSubscription';
import { PLANS_MAP, getLongTestPlans, getTestPlans, getTestPlansMap } from '../../testing/data-plans';
import { ADDON_NAMES, CYCLE, FREE_SUBSCRIPTION, PLANS } from '../constants';
import { getDefaultMainCurrency, isRegionalCurrency } from '../currencies';
import type { Currency, PlanIDs } from '../interface';
import { type PlanCapRule, getAllowedCycles, isSamePlanCheckout, planSupportsIrregularCycle } from './allowed-cycles';
import { getPlansMap } from './plans-map-wrapper';

const rulesWith24m: PlanCapRule[] = [
    { plan: ADDON_NAMES.MEMBER_MAIL_BUSINESS, cycle: CYCLE.YEARLY },

    { plan: ADDON_NAMES.MEMBER_SCRIBE_MAIL_BUSINESS, cycle: CYCLE.YEARLY },
    { plan: ADDON_NAMES.MEMBER_SCRIBE_MAIL_PRO, cycle: CYCLE.YEARLY },
    { plan: ADDON_NAMES.MEMBER_SCRIBE_BUNDLE_PRO, cycle: CYCLE.YEARLY },
    { plan: ADDON_NAMES.MEMBER_SCRIBE_BUNDLE_PRO_2024, cycle: CYCLE.YEARLY },

    { plan: PLANS.PASS, cycle: CYCLE.YEARLY },

    { plan: PLANS.PASS_PRO, cycle: CYCLE.YEARLY },
    { plan: PLANS.PASS_BUSINESS, cycle: CYCLE.YEARLY },
    // { plan: PLANS.MAIL_PRO, cycle: CYCLE.YEARLY },
    { plan: PLANS.MAIL_BUSINESS, cycle: CYCLE.YEARLY },
    { plan: PLANS.BUNDLE_PRO, cycle: CYCLE.YEARLY },
    { plan: PLANS.BUNDLE_PRO_2024, cycle: CYCLE.YEARLY },

    { plan: PLANS.MAIL, cycle: CYCLE.YEARLY, currencyPredicate: (currency) => isRegionalCurrency(currency) },
    { plan: PLANS.DRIVE, cycle: CYCLE.YEARLY, currencyPredicate: (currency) => isRegionalCurrency(currency) },
    { plan: PLANS.DUO, cycle: CYCLE.YEARLY, currencyPredicate: (currency) => isRegionalCurrency(currency) },
    { plan: PLANS.BUNDLE, cycle: CYCLE.YEARLY, currencyPredicate: (currency) => isRegionalCurrency(currency) },
];

describe('getAllowedCycles', () => {
    it('should return all cycles if there is no subscription: with 24m rules', () => {
        const subscription = undefined;
        const minimumCycle = CYCLE.MONTHLY;
        const maximumCycle = CYCLE.TWO_YEARS;
        const planIDs: PlanIDs = {
            [PLANS.MAIL]: 1,
        };

        const result = getAllowedCycles({
            subscription,
            minimumCycle,
            maximumCycle,
            planIDs,
            plansMap: PLANS_MAP,
            currency: getDefaultMainCurrency(),
            rules: rulesWith24m,
        });

        expect(result).toEqual([CYCLE.TWO_YEARS, CYCLE.YEARLY, CYCLE.MONTHLY]);
    });

    it('should return all cycles if there is no subscription: with default rules', () => {
        const subscription = undefined;
        const minimumCycle = CYCLE.MONTHLY;
        const maximumCycle = CYCLE.TWO_YEARS;
        const planIDs: PlanIDs = {
            [PLANS.MAIL]: 1,
        };

        const result = getAllowedCycles({
            subscription,
            minimumCycle,
            maximumCycle,
            planIDs,
            plansMap: PLANS_MAP,
            currency: getDefaultMainCurrency(),
        });

        expect(result).toEqual([CYCLE.TWO_YEARS, CYCLE.YEARLY, CYCLE.MONTHLY]);
    });

    it.each([
        { description: '1-month subscription', cycle: CYCLE.MONTHLY },
        { description: '12-month subscription', cycle: CYCLE.YEARLY },
        { description: '24-month subscription', cycle: CYCLE.TWO_YEARS },
    ])('should ignore the current subscription cycle ($description) when computing allowed cycles', ({ cycle }) => {
        const subscription = buildSubscription();
        subscription.Cycle = cycle;
        const planIDs: PlanIDs = {
            [PLANS.BUNDLE]: 1,
        };

        const result = getAllowedCycles({
            subscription,
            minimumCycle: CYCLE.MONTHLY,
            maximumCycle: CYCLE.TWO_YEARS,
            planIDs,
            plansMap: PLANS_MAP,
            currency: getDefaultMainCurrency(),
        });

        expect(result).toEqual([CYCLE.TWO_YEARS, CYCLE.YEARLY, CYCLE.MONTHLY]);
    });

    it('should ignore upcoming subscription cycle and trial status when computing allowed cycles', () => {
        const subscription = buildSubscription();
        subscription.Cycle = CYCLE.MONTHLY;
        subscription.IsTrial = true;
        const upcomingSubscription = buildSubscription();
        upcomingSubscription.Cycle = CYCLE.YEARLY;
        subscription.UpcomingSubscription = upcomingSubscription;
        const planIDs: PlanIDs = {
            [PLANS.BUNDLE]: 1,
        };

        const result = getAllowedCycles({
            subscription,
            minimumCycle: CYCLE.MONTHLY,
            maximumCycle: CYCLE.TWO_YEARS,
            planIDs,
            plansMap: PLANS_MAP,
            currency: getDefaultMainCurrency(),
        });

        expect(result).toEqual([CYCLE.TWO_YEARS, CYCLE.YEARLY, CYCLE.MONTHLY]);
    });

    it('should respect minimumCycle = 12 (12m floor, 24m max): with 24m rules', () => {
        const subscription = buildSubscription();
        subscription.Cycle = CYCLE.MONTHLY;
        subscription.IsTrial = true;
        const planIDs: PlanIDs = {
            [PLANS.BUNDLE]: 1,
        };

        const minimumCycle = CYCLE.YEARLY;
        const maximumCycle = CYCLE.TWO_YEARS;

        const result = getAllowedCycles({
            subscription,
            minimumCycle,
            maximumCycle,
            planIDs,
            plansMap: PLANS_MAP,
            currency: getDefaultMainCurrency(),
            rules: rulesWith24m,
        });

        expect(result).toEqual([CYCLE.TWO_YEARS, CYCLE.YEARLY]);
    });

    it('should respect minimumCycle = 24 (24m floor): with 24m rules', () => {
        const subscription = buildSubscription();
        subscription.Cycle = CYCLE.MONTHLY;
        subscription.IsTrial = true;
        const planIDs: PlanIDs = {
            [PLANS.BUNDLE]: 1,
        };

        const minimumCycle = CYCLE.TWO_YEARS;
        const maximumCycle = CYCLE.TWO_YEARS;

        const result = getAllowedCycles({
            subscription,
            minimumCycle,
            maximumCycle,
            planIDs,
            plansMap: PLANS_MAP,
            currency: getDefaultMainCurrency(),
            rules: rulesWith24m,
        });

        expect(result).toEqual([CYCLE.TWO_YEARS]);
    });

    it('should respect minimumCycle = maximumCycle = 12 (single cycle): with default rules', () => {
        const subscription = buildSubscription();
        subscription.Cycle = CYCLE.MONTHLY;
        subscription.IsTrial = true;
        const planIDs: PlanIDs = {
            [PLANS.BUNDLE]: 1,
        };

        const minimumCycle = CYCLE.YEARLY;
        const maximumCycle = CYCLE.YEARLY;

        const result = getAllowedCycles({
            subscription,
            minimumCycle,
            maximumCycle,
            planIDs,
            plansMap: PLANS_MAP,
            currency: getDefaultMainCurrency(),
        });

        expect(result).toEqual([CYCLE.YEARLY]);
    });

    it('should return 1m, 12m, 24m if plan is changed from bundle 24m to mail: with 24m rules', () => {
        const subscription = buildSubscription();
        subscription.Cycle = CYCLE.TWO_YEARS;
        const planIDs: PlanIDs = {
            [PLANS.MAIL]: 1,
        };

        const minimumCycle = CYCLE.MONTHLY;
        const maximumCycle = CYCLE.TWO_YEARS;
        const defaultCycles = [CYCLE.TWO_YEARS, CYCLE.YEARLY, CYCLE.MONTHLY];

        const result = getAllowedCycles({
            subscription,
            minimumCycle,
            maximumCycle,
            defaultCycles,
            planIDs,
            plansMap: PLANS_MAP,
            currency: getDefaultMainCurrency(),
        });
        expect(result).toEqual([CYCLE.TWO_YEARS, CYCLE.YEARLY, CYCLE.MONTHLY]);
    });

    it('should filter the plans if the addons changed', () => {
        const subscription = buildSubscription();
        subscription.Cycle = CYCLE.TWO_YEARS;
        subscription.Plans[0].Name = PLANS.BUNDLE_PRO;
        subscription.Plans.push({
            Name: ADDON_NAMES.MEMBER_BUNDLE_PRO,
            Quantity: 1,
        } as Plan);

        const planIDs: PlanIDs = {
            [PLANS.BUNDLE_PRO]: 1,
            [ADDON_NAMES.MEMBER_BUNDLE_PRO]: 2,
        };

        const minimumCycle = CYCLE.MONTHLY;
        const maximumCycle = CYCLE.TWO_YEARS;
        const defaultCycles = [CYCLE.TWO_YEARS, CYCLE.YEARLY, CYCLE.MONTHLY];

        const result = getAllowedCycles({
            subscription,
            minimumCycle,
            maximumCycle,
            defaultCycles,
            planIDs,
            plansMap: PLANS_MAP,
            currency: getDefaultMainCurrency(),
        });
        expect(result).toEqual([CYCLE.TWO_YEARS, CYCLE.YEARLY, CYCLE.MONTHLY]);
    });

    it('should return cycles respecting the minimumCycle = 12 if plan is changed', () => {
        const subscription = buildSubscription();
        subscription.Cycle = CYCLE.TWO_YEARS;
        const planIDs: PlanIDs = {
            [PLANS.MAIL]: 1,
        };

        const minimumCycle = CYCLE.YEARLY;
        const maximumCycle = CYCLE.TWO_YEARS;
        const defaultCycles = [CYCLE.TWO_YEARS, CYCLE.YEARLY, CYCLE.MONTHLY];

        const result = getAllowedCycles({
            subscription,
            minimumCycle,
            maximumCycle,
            defaultCycles,
            planIDs,
            plansMap: PLANS_MAP,
            currency: getDefaultMainCurrency(),
        });
        expect(result).toEqual([CYCLE.TWO_YEARS, CYCLE.YEARLY]);
    });

    it('should return cycles respecting the cycleParam if plan is changed', () => {
        const subscription = buildSubscription();
        subscription.Cycle = CYCLE.TWO_YEARS;
        const planIDs: PlanIDs = {
            [PLANS.MAIL]: 1,
        };

        const cycleParam = CYCLE.TWO_YEARS;

        const result = getAllowedCycles({
            subscription,
            cycleParam,
            planIDs,
            plansMap: PLANS_MAP,
            currency: getDefaultMainCurrency(),
        });
        expect(result).toEqual([CYCLE.TWO_YEARS, CYCLE.YEARLY, CYCLE.MONTHLY]);
    });

    it('should return cycles respecting the maximumCycle = 12', () => {
        const subscription = buildSubscription();
        const minimumCycle = CYCLE.MONTHLY;
        const maximumCycle = CYCLE.YEARLY;
        const planIDs: PlanIDs = {
            [PLANS.BUNDLE]: 1,
        };

        subscription.Cycle = CYCLE.MONTHLY;

        const result = getAllowedCycles({
            subscription,
            minimumCycle,
            maximumCycle,
            planIDs,
            plansMap: PLANS_MAP,
            currency: getDefaultMainCurrency(),
        });
        expect(result).toEqual([CYCLE.YEARLY, CYCLE.MONTHLY]);
    });

    it('should allow the current cycle even if it is higher than maximum', () => {
        const subscription = buildSubscription();
        const minimumCycle = CYCLE.MONTHLY;
        const maximumCycle = CYCLE.YEARLY;
        const planIDs: PlanIDs = {
            [PLANS.BUNDLE]: 1,
        };

        subscription.Cycle = CYCLE.TWO_YEARS;

        const result = getAllowedCycles({
            subscription,
            minimumCycle,
            maximumCycle,
            planIDs,
            plansMap: PLANS_MAP,
            currency: getDefaultMainCurrency(),
        });
        expect(result).toEqual([CYCLE.TWO_YEARS, CYCLE.YEARLY, CYCLE.MONTHLY]);
    });

    it('should allow upcoming cycle even if it is higher than maximum', () => {
        const subscription = buildSubscription();
        subscription.Cycle = CYCLE.YEARLY;
        const upcomingSubscription = buildSubscription();
        upcomingSubscription.Cycle = CYCLE.TWO_YEARS;
        subscription.UpcomingSubscription = upcomingSubscription;
        const minimumCycle = CYCLE.MONTHLY;
        const maximumCycle = CYCLE.YEARLY;
        const planIDs: PlanIDs = {
            [PLANS.BUNDLE]: 1,
        };

        const result = getAllowedCycles({
            subscription,
            minimumCycle,
            maximumCycle,
            planIDs,
            plansMap: PLANS_MAP,
            currency: getDefaultMainCurrency(),
        });
        expect(result).toEqual([CYCLE.TWO_YEARS, CYCLE.YEARLY, CYCLE.MONTHLY]);
    });

    it('should not return cycles that are not available for the plan', () => {
        const result = getAllowedCycles({
            subscription: FREE_SUBSCRIPTION,
            minimumCycle: CYCLE.MONTHLY,
            maximumCycle: CYCLE.TWO_YEARS,
            planIDs: {
                [PLANS.DRIVE_1TB]: 1,
            } as any,
            // this test assumes that drive1tb2025 does not have 24 cycle in PLANS_MAP
            plansMap: PLANS_MAP,
            currency: getDefaultMainCurrency(),
        });

        expect(result).toEqual([CYCLE.YEARLY, CYCLE.MONTHLY]);
    });

    it('should not return 1m cycle if it does not exist on the backend', () => {
        const customPlansMap = getTestPlansMap();
        customPlansMap[PLANS.MAIL] = {
            ...(customPlansMap[PLANS.MAIL] as Plan),
            Pricing: {
                [CYCLE.YEARLY]: customPlansMap[PLANS.MAIL]!.Pricing[CYCLE.YEARLY],
            },
            DefaultPricing: {
                [CYCLE.YEARLY]: customPlansMap[PLANS.MAIL]!.DefaultPricing?.[CYCLE.YEARLY],
            },
        };

        expect(Object.keys(customPlansMap[PLANS.MAIL]?.Pricing ?? {}).map((it) => +it)).toEqual([CYCLE.YEARLY]);
        expect(Object.keys(customPlansMap[PLANS.MAIL]?.DefaultPricing ?? {}).map((it) => +it)).toEqual([CYCLE.YEARLY]);

        const result = getAllowedCycles({
            subscription: FREE_SUBSCRIPTION,
            minimumCycle: CYCLE.MONTHLY,
            maximumCycle: CYCLE.TWO_YEARS,
            planIDs: { [PLANS.MAIL]: 1 },
            plansMap: customPlansMap,
            currency: getDefaultMainCurrency(),
        });

        expect(result).toEqual([CYCLE.YEARLY]);
    });

    it('should return empty list if plan does not exist', () => {
        const result = getAllowedCycles({
            subscription: FREE_SUBSCRIPTION,
            minimumCycle: CYCLE.MONTHLY,
            maximumCycle: CYCLE.TWO_YEARS,
            planIDs: { ['somerandomplan' as any]: 1 },
            plansMap: PLANS_MAP,
            currency: getDefaultMainCurrency(),
        });

        expect(result).toEqual([]);
    });

    it.each(
        // Generate all combinations of sourceCycles and targetPlans
        [CYCLE.MONTHLY, CYCLE.THREE, CYCLE.YEARLY, CYCLE.FIFTEEN, CYCLE.TWO_YEARS, CYCLE.THIRTY].flatMap((fromCycle) =>
            [PLANS.VPN2024, PLANS.BUNDLE, PLANS.DUO, PLANS.FAMILY, PLANS.VISIONARY].map((targetPlan) => ({
                fromCycle,
                targetPlan,
            }))
        )
        // In case if you need to debug a test, you can uncomment the following filter
        // .filter(({ fromCycle, targetPlan }) => {
        //     return fromCycle === CYCLE.YEARLY && targetPlan === PLANS.VISIONARY;
        // })
    )(
        'should return all cycles when user is on vpn2022 with $fromCycle cycle and selects $targetPlan',
        ({ fromCycle, targetPlan }) => {
            const subscription = buildSubscription();
            subscription.Cycle = fromCycle;
            subscription.Plans[0].Name = PLANS.VPN; // vpn2022 by design of this unit test

            const planIDs: PlanIDs = {
                [targetPlan]: 1,
            };

            const result = getAllowedCycles({
                subscription,
                planIDs,
                plansMap: PLANS_MAP,
                currency: getDefaultMainCurrency(),
            });

            const expectedCycles = [CYCLE.TWO_YEARS, CYCLE.YEARLY, CYCLE.MONTHLY];
            expect(result).toEqual(expectedCycles);
        }
    );

    it.each(
        // Generate all combinations of sourceCycles and targetPlans
        [CYCLE.MONTHLY, CYCLE.THREE, CYCLE.SIX, CYCLE.YEARLY, CYCLE.FIFTEEN, CYCLE.TWO_YEARS, CYCLE.THIRTY].flatMap(
            (fromCycle) =>
                [PLANS.BUNDLE, PLANS.DUO, PLANS.FAMILY, PLANS.VISIONARY].map((targetPlan) => ({
                    fromCycle,
                    targetPlan,
                }))
        )
        // In case if you need to debug a test, you can uncomment the following filter
        // .filter(({ fromCycle, targetPlan }) => {
        //     return fromCycle === CYCLE.YEARLY && targetPlan === PLANS.VISIONARY;
        // })
    )(
        'should return all cycles when user is on vpn2024 with $fromCycle cycle and selects $targetPlan',
        ({ fromCycle, targetPlan }) => {
            const subscription = buildSubscription();
            subscription.Cycle = fromCycle;
            subscription.Plans[0].Name = PLANS.VPN2024;

            const planIDs: PlanIDs = {
                [targetPlan]: 1,
            };

            const result = getAllowedCycles({
                subscription,
                planIDs,
                plansMap: PLANS_MAP,
                currency: getDefaultMainCurrency(),
            });

            const expectedCycles = [CYCLE.TWO_YEARS, CYCLE.YEARLY, CYCLE.MONTHLY];
            expect(result).toEqual(expectedCycles);
        }
    );

    it.each(
        [PLANS.BUNDLE, PLANS.FAMILY, PLANS.DUO, PLANS.VISIONARY].flatMap((sourcePlan) =>
            [PLANS.BUNDLE, PLANS.FAMILY, PLANS.DUO, PLANS.VISIONARY]
                .map((targetPlan) => ({
                    sourcePlan,
                    targetPlan,
                }))
                // If user selects the same plan then it's a different case, so we exclude it from this test
                .filter(({ sourcePlan, targetPlan }) => sourcePlan !== targetPlan)
        )
    )(
        'should show all cycles when user is on $sourcePlan with 24m cycle and selects $targetPlan',
        ({ sourcePlan, targetPlan }) => {
            const subscription = buildSubscription();
            subscription.Cycle = CYCLE.TWO_YEARS;
            subscription.Plans[0].Name = sourcePlan;

            const planIDs: PlanIDs = {
                [targetPlan]: 1,
            };

            const result = getAllowedCycles({
                subscription,
                planIDs,
                plansMap: PLANS_MAP,
                currency: getDefaultMainCurrency(),
            });

            expect(result).toEqual([CYCLE.TWO_YEARS, CYCLE.YEARLY, CYCLE.MONTHLY]);
        }
    );

    it.each(
        [CYCLE.MONTHLY, CYCLE.YEARLY].flatMap((fromCycle) =>
            [PLANS.MAIL, PLANS.DRIVE, PLANS.PASS, PLANS.LUMO].map((sourcePlan) => ({
                fromCycle,
                sourcePlan,
            }))
        )
    )(
        'should show all cycles when user is on $sourcePlan with $fromCycle cycle and selects VPN',
        ({ fromCycle, sourcePlan }) => {
            const subscription = buildSubscription();
            subscription.Cycle = fromCycle;
            subscription.Plans[0].Name = sourcePlan;

            const planIDs: PlanIDs = {
                [PLANS.VPN2024]: 1,
            };

            const result = getAllowedCycles({
                subscription,
                planIDs,
                plansMap: PLANS_MAP,
                currency: getDefaultMainCurrency(),
            });

            expect(result).toEqual([CYCLE.TWO_YEARS, CYCLE.YEARLY, CYCLE.MONTHLY]);
        }
    );

    const nonVpnPlusPlans = [PLANS.DRIVE, PLANS.PASS];
    it.each(
        nonVpnPlusPlans
            .flatMap((sourcePlan) =>
                nonVpnPlusPlans.flatMap((targetPlan) =>
                    [CYCLE.MONTHLY, CYCLE.YEARLY].map((cycle) => ({
                        sourcePlan,
                        targetPlan,
                        cycle,
                    }))
                )
            )
            .filter(({ sourcePlan, targetPlan }) => sourcePlan !== targetPlan && targetPlan !== PLANS.DRIVE)
    )(
        'should show 1m, 12m, 24m cycles when user is on $sourcePlan with $cycle cycle and selects $targetPlan',
        ({ sourcePlan, targetPlan, cycle }) => {
            const subscription = buildSubscription();
            subscription.Cycle = cycle;
            subscription.Plans[0].Name = sourcePlan;

            const planIDs: PlanIDs = {
                [targetPlan]: 1,
            };

            const result = getAllowedCycles({
                subscription,
                planIDs,
                plansMap: PLANS_MAP,
                currency: getDefaultMainCurrency(),
            });

            expect(result).toEqual([CYCLE.TWO_YEARS, CYCLE.YEARLY, CYCLE.MONTHLY]);
        }
    );

    const b2cBundlePlans = [PLANS.BUNDLE, PLANS.DUO, PLANS.FAMILY, PLANS.VISIONARY];

    // when user with 1m OR 12m cycle tries to switch from non-VPN plus plan to one of bundle plans then they should see 1m, 12m
    it.each(
        nonVpnPlusPlans.flatMap((sourcePlan) =>
            b2cBundlePlans.flatMap((targetPlan) =>
                [CYCLE.MONTHLY, CYCLE.YEARLY].map((cycle) => ({
                    sourcePlan,
                    targetPlan,
                    cycle,
                }))
            )
        )
    )(
        'should show 1m, 12m, 24m cycles when user is on $sourcePlan with $cycle cycle and selects $targetPlan',
        ({ sourcePlan, targetPlan, cycle }) => {
            const subscription = buildSubscription();
            subscription.Cycle = cycle;
            subscription.Plans[0].Name = sourcePlan;

            const planIDs: PlanIDs = {
                [targetPlan]: 1,
            };

            const result = getAllowedCycles({
                subscription,
                planIDs,
                plansMap: PLANS_MAP,
                currency: getDefaultMainCurrency(),
            });

            expect(result).toEqual([CYCLE.TWO_YEARS, CYCLE.YEARLY, CYCLE.MONTHLY]);
        }
    );

    // when user on 24m non-VPN plus plan tries to switch to VPN then they should see 1m, 12m, 24m
    it.each([PLANS.MAIL, PLANS.DRIVE, PLANS.PASS])(
        'should show 1m, 12m, 24m cycles when user is on $sourcePlan with 24m cycle and selects VPN',
        (sourcePlan) => {
            const subscription = buildSubscription();
            subscription.Cycle = CYCLE.TWO_YEARS;
            subscription.Plans[0].Name = sourcePlan;

            const planIDs: PlanIDs = {
                [PLANS.VPN2024]: 1,
            };

            const result = getAllowedCycles({
                subscription,
                planIDs,
                plansMap: PLANS_MAP,
                currency: getDefaultMainCurrency(),
            });

            expect(result).toEqual([CYCLE.TWO_YEARS, CYCLE.YEARLY, CYCLE.MONTHLY]);
        }
    );

    // when user on 24m non-VPN plus plan tries to switch to B2C bundle plans then they should see 1m, 12m, 24m
    it.each(
        [PLANS.MAIL, PLANS.DRIVE, PLANS.PASS].flatMap((sourcePlan) =>
            b2cBundlePlans.map((targetPlan) => ({
                sourcePlan,
                targetPlan,
            }))
        )
    )(
        'should show 1m, 12m, 24m cycles when user is on $sourcePlan with 24m cycle and selects $targetPlan',
        ({ sourcePlan, targetPlan }) => {
            const subscription = buildSubscription();
            subscription.Cycle = CYCLE.TWO_YEARS;
            subscription.Plans[0].Name = sourcePlan;

            const planIDs: PlanIDs = {
                [targetPlan]: 1,
            };

            const result = getAllowedCycles({
                subscription,
                planIDs,
                plansMap: PLANS_MAP,
                currency: getDefaultMainCurrency(),
            });

            expect(result).toEqual([CYCLE.TWO_YEARS, CYCLE.YEARLY, CYCLE.MONTHLY]);
        }
    );

    // when user on 24m plan tries to switch to non-VPN plus plan then they should see 1m, 12m

    const b2cPlusPlans = [PLANS.VPN2024, PLANS.MAIL, PLANS.DRIVE, PLANS.PASS];

    it.each(
        b2cPlusPlans
            .flatMap((sourcePlan) => b2cPlusPlans.map((targetPlan) => ({ sourcePlan, targetPlan })))
            .filter(
                ({ targetPlan }) =>
                    targetPlan !== PLANS.VPN2024 && targetPlan !== PLANS.MAIL && targetPlan !== PLANS.DRIVE
            )
            .filter(({ sourcePlan, targetPlan }) => sourcePlan !== targetPlan)
    )(
        'should show 1m, 12m, 24m cycles when user is on $sourcePlan with 24m cycle and selects $targetPlan',
        ({ sourcePlan, targetPlan }) => {
            const subscription = buildSubscription();
            subscription.Cycle = CYCLE.TWO_YEARS;
            subscription.Plans[0].Name = sourcePlan;

            const planIDs: PlanIDs = {
                [targetPlan]: 1,
            };

            const result = getAllowedCycles({
                subscription,
                planIDs,
                plansMap: PLANS_MAP,
                currency: getDefaultMainCurrency(),
            });

            expect(result).toEqual([CYCLE.TWO_YEARS, CYCLE.YEARLY, CYCLE.MONTHLY]);
        }
    );

    it('should show 24m option when user has a scheduled 24m subscription and selects the same plan', () => {
        const subscription = buildSubscription();
        subscription.Cycle = CYCLE.YEARLY;
        subscription.Plans[0].Name = PLANS.BUNDLE;

        const upcomingSubscription = buildSubscription();
        upcomingSubscription.Cycle = CYCLE.TWO_YEARS;
        upcomingSubscription.Plans[0].Name = PLANS.BUNDLE;

        subscription.UpcomingSubscription = upcomingSubscription;

        const planIDs: PlanIDs = {
            [PLANS.BUNDLE]: 1,
        };

        expect(
            getAllowedCycles({
                subscription,
                planIDs,
                plansMap: PLANS_MAP,
                currency: getDefaultMainCurrency(),
            })
        ).toEqual([CYCLE.TWO_YEARS, CYCLE.YEARLY, CYCLE.MONTHLY]);
    });

    // when user has any b2c plan with scheduled 24m subscription and selects VPN plan then they should see 1m, 12m, 24m
    it.each([...b2cPlusPlans, ...b2cBundlePlans])(
        'should show 1m, 12m, 24m cycles when user is on $sourcePlan with 24m cycle and selects VPN',
        (sourcePlan) => {
            const subscription = buildSubscription();
            subscription.Cycle = CYCLE.YEARLY;
            subscription.Plans[0].Name = sourcePlan;

            const upcomingSubscription = buildSubscription();
            upcomingSubscription.Cycle = CYCLE.TWO_YEARS;
            upcomingSubscription.Plans[0].Name = sourcePlan;

            subscription.UpcomingSubscription = upcomingSubscription;

            const planIDs: PlanIDs = {
                [PLANS.VPN2024]: 1,
            };

            const result = getAllowedCycles({
                subscription,
                planIDs,
                plansMap: PLANS_MAP,
                currency: getDefaultMainCurrency(),
            });

            expect(result).toEqual([CYCLE.TWO_YEARS, CYCLE.YEARLY, CYCLE.MONTHLY]);
        }
    );

    // when user has any B2C plan with 24m scheduled subscription and selects any other B2C Plus (except VPN) plan then they should see 1m, 12m
    it.each(
        [...b2cPlusPlans, ...b2cBundlePlans].flatMap((sourcePlan) =>
            b2cPlusPlans
                .filter(
                    (targetPlan) =>
                        targetPlan !== PLANS.VPN2024 && targetPlan !== PLANS.MAIL && targetPlan !== PLANS.DRIVE
                )
                .map((targetPlan) => ({
                    sourcePlan,
                    targetPlan,
                }))
                .filter(({ sourcePlan, targetPlan }) => sourcePlan !== targetPlan)
        )
    )(
        'should show 1m, 12m, 24m cycles when user is on $sourcePlan with 24m cycle and selects $targetPlan',
        ({ sourcePlan, targetPlan }) => {
            const subscription = buildSubscription();
            subscription.Cycle = CYCLE.YEARLY;
            subscription.Plans[0].Name = sourcePlan;

            const upcomingSubscription = buildSubscription();
            upcomingSubscription.Cycle = CYCLE.TWO_YEARS;
            upcomingSubscription.Plans[0].Name = sourcePlan;

            subscription.UpcomingSubscription = upcomingSubscription;

            const planIDs: PlanIDs = {
                [targetPlan]: 1,
            };

            const result = getAllowedCycles({
                subscription,
                planIDs,
                plansMap: PLANS_MAP,
                currency: getDefaultMainCurrency(),
            });

            expect(result).toEqual([CYCLE.TWO_YEARS, CYCLE.YEARLY, CYCLE.MONTHLY]);
        }
    );

    // when user has any B2C plan with 24m scheduled subscription and selects a bundle b2c plan then they should see 1m, 12m, 24m
    it.each(
        [...b2cPlusPlans, ...b2cBundlePlans].flatMap((sourcePlan) =>
            b2cBundlePlans
                .map((targetPlan) => ({
                    sourcePlan,
                    targetPlan,
                }))
                .filter(({ sourcePlan, targetPlan }) => sourcePlan !== targetPlan)
                .filter(({ sourcePlan, targetPlan }) => sourcePlan === PLANS.MAIL && targetPlan === PLANS.BUNDLE)
        )
    )(
        'should show 1m, 12m, 24m cycles when user is on $sourcePlan with 24m scheduled cycle and selects $targetPlan',
        ({ sourcePlan, targetPlan }) => {
            const subscription = buildSubscription();
            subscription.Cycle = CYCLE.YEARLY;
            subscription.Plans[0].Name = sourcePlan;

            const upcomingSubscription = buildSubscription();
            upcomingSubscription.Cycle = CYCLE.TWO_YEARS;
            upcomingSubscription.Plans[0].Name = sourcePlan;

            subscription.UpcomingSubscription = upcomingSubscription;

            const planIDs: PlanIDs = {
                [targetPlan]: 1,
            };

            const result = getAllowedCycles({
                subscription,
                planIDs,
                plansMap: PLANS_MAP,
                currency: getDefaultMainCurrency(),
            });

            expect(result).toEqual([CYCLE.TWO_YEARS, CYCLE.YEARLY, CYCLE.MONTHLY]);
        }
    );

    // when free user opens VPN dashboard then they should see 1m, 12m, 24m for VPN2024 and B2C bundle plans.
    it.each([PLANS.VPN2024, ...b2cBundlePlans])(
        'should show correct cycles for free users: user selects %s',
        (plan) => {
            const vpnApp = APPS.PROTONVPN_SETTINGS;

            const planIDs: PlanIDs = {
                [plan]: 1,
            };

            const result = getAllowedCycles({
                subscription: undefined,
                planIDs,
                plansMap: PLANS_MAP,
                currency: getDefaultMainCurrency(),
                app: vpnApp,
            });

            expect(result).toEqual([CYCLE.TWO_YEARS, CYCLE.YEARLY, CYCLE.MONTHLY]);
        }
    );

    // when free user opens any (non-VPN) app then they should see 1m, 12m, 24m for bundle b2c plans
    it.each([...b2cBundlePlans, ...b2cPlusPlans.filter((plan) => plan !== PLANS.DRIVE)])(
        'should show correct cycles for free users: user selects %s',
        (plan) => {
            const planIDs: PlanIDs = {
                [plan]: 1,
            };

            expect(
                getAllowedCycles({
                    subscription: undefined,
                    planIDs,
                    plansMap: PLANS_MAP,
                    currency: getDefaultMainCurrency(),
                    app: undefined,
                })
            ).toEqual([CYCLE.TWO_YEARS, CYCLE.YEARLY, CYCLE.MONTHLY]);
        }
    );

    // when user has 1m or 12m bundle plan and selects any other bundle plan then they should see 1m, 12m, 24m
    it.each(
        b2cBundlePlans
            .flatMap((targetPlan) =>
                b2cBundlePlans.flatMap((sourcePlan) =>
                    [CYCLE.MONTHLY, CYCLE.YEARLY].map((sourceCycle) => ({ sourcePlan, sourceCycle, targetPlan }))
                )
            )
            .filter(({ sourcePlan, targetPlan }) => sourcePlan !== targetPlan)
    )(
        'should show 1m, 12m, 24m cycles when user is on $sourcePlan with $sourceCycle cycle and selects $targetPlan',
        ({ sourcePlan, sourceCycle, targetPlan }) => {
            const subscription = buildSubscription();
            subscription.Cycle = sourceCycle;
            subscription.Plans[0].Name = sourcePlan;

            const planIDs: PlanIDs = {
                [targetPlan]: 1,
            };

            const result = getAllowedCycles({
                subscription,
                planIDs,
                plansMap: PLANS_MAP,
                currency: getDefaultMainCurrency(),
            });

            expect(result).toEqual([CYCLE.TWO_YEARS, CYCLE.YEARLY, CYCLE.MONTHLY]);
        }
    );

    // when user has 1m or 12m bundle plan and selects the same plan then they should see 24m option
    it.each(
        b2cBundlePlans.flatMap((plan) => [CYCLE.MONTHLY, CYCLE.YEARLY].map((sourceCycle) => ({ plan, sourceCycle })))
    )(
        'should show 24m option when user is on $plan with $sourceCycle cycle and selects the same plan',
        ({ plan, sourceCycle }) => {
            const subscription = buildSubscription();
            subscription.Cycle = sourceCycle;
            subscription.Plans[0].Name = plan;

            const planIDs: PlanIDs = {
                [plan]: 1,
            };

            const result = getAllowedCycles({
                subscription,
                planIDs,
                plansMap: PLANS_MAP,
                currency: getDefaultMainCurrency(),
            });

            expect(result).toEqual([CYCLE.TWO_YEARS, CYCLE.YEARLY, CYCLE.MONTHLY]);
        }
    );

    it.each([
        {
            targetPlan: PLANS.MAIL,
        },
        {
            targetPlan: PLANS.VPN2024,
        },
        {
            targetPlan: PLANS.BUNDLE,
        },
        {
            targetPlan: PLANS.DUO,
        },
        {
            targetPlan: PLANS.FAMILY,
        },
        {
            targetPlan: PLANS.VISIONARY,
        },
    ])('should show 24m offers to free users who select $targetPlan', ({ targetPlan }) => {
        const planIDs: PlanIDs = {
            [targetPlan]: 1,
        };

        const result = getAllowedCycles({
            subscription: FREE_SUBSCRIPTION,
            planIDs,
            plansMap: PLANS_MAP,
            currency: getDefaultMainCurrency(),
            app: undefined,
        });

        expect(result).toEqual([CYCLE.TWO_YEARS, CYCLE.YEARLY, CYCLE.MONTHLY]);
    });
});

describe('defaultCycles', () => {
    it('should sort defaultCycles to TWO_YEARS, YEARLY, MONTHLY: with 24m rules', () => {
        const subscription = undefined;
        const minimumCycle = CYCLE.MONTHLY;
        const maximumCycle = CYCLE.TWO_YEARS;
        const defaultCycles = [CYCLE.YEARLY, CYCLE.MONTHLY, CYCLE.TWO_YEARS];
        const planIDs: PlanIDs = {
            [PLANS.BUNDLE]: 1,
        };

        const result = getAllowedCycles({
            subscription,
            minimumCycle,
            maximumCycle,
            defaultCycles,
            planIDs,
            plansMap: PLANS_MAP,
            currency: getDefaultMainCurrency(),
            rules: rulesWith24m,
        });

        expect(result).toEqual([CYCLE.TWO_YEARS, CYCLE.YEARLY, CYCLE.MONTHLY]);
    });

    it('should sort defaultCycles to TWO_YEARS, YEARLY, MONTHLY: with default rules', () => {
        const subscription = undefined;
        const minimumCycle = CYCLE.MONTHLY;
        const maximumCycle = CYCLE.TWO_YEARS;
        const defaultCycles = [CYCLE.YEARLY, CYCLE.MONTHLY, CYCLE.TWO_YEARS];
        const planIDs: PlanIDs = {
            [PLANS.BUNDLE]: 1,
        };

        const result = getAllowedCycles({
            subscription,
            minimumCycle,
            maximumCycle,
            defaultCycles,
            planIDs,
            plansMap: PLANS_MAP,
            currency: getDefaultMainCurrency(),
        });

        expect(result).toEqual([CYCLE.TWO_YEARS, CYCLE.YEARLY, CYCLE.MONTHLY]);
    });

    it('should sort default cycles in descending order: with 24m rules', () => {
        const subscription = undefined;
        const minimumCycle = CYCLE.MONTHLY;
        const maximumCycle = CYCLE.TWO_YEARS;
        const defaultCycles = [CYCLE.YEARLY, CYCLE.MONTHLY, CYCLE.TWO_YEARS];
        const planIDs: PlanIDs = {
            [PLANS.BUNDLE]: 1,
        };

        const result = getAllowedCycles({
            subscription,
            minimumCycle,
            maximumCycle,
            defaultCycles,
            planIDs,
            plansMap: PLANS_MAP,
            currency: getDefaultMainCurrency(),
            rules: rulesWith24m,
        });

        expect(result).toEqual([CYCLE.TWO_YEARS, CYCLE.YEARLY, CYCLE.MONTHLY]);
    });

    it('should sort default cycles in descending order: with default rules', () => {
        const subscription = undefined;
        const minimumCycle = CYCLE.MONTHLY;
        const maximumCycle = CYCLE.TWO_YEARS;
        const defaultCycles = [CYCLE.YEARLY, CYCLE.MONTHLY, CYCLE.TWO_YEARS];
        const planIDs: PlanIDs = {
            [PLANS.BUNDLE]: 1,
        };

        const result = getAllowedCycles({
            subscription,
            minimumCycle,
            maximumCycle,
            defaultCycles,
            planIDs,
            plansMap: PLANS_MAP,
            currency: getDefaultMainCurrency(),
        });

        expect(result).toEqual([CYCLE.TWO_YEARS, CYCLE.YEARLY, CYCLE.MONTHLY]);
    });

    it('should sort defaultCycles to THIRTY, FIFTEEN, MONTHLY: with 24m rules', () => {
        const subscription = undefined;
        const minimumCycle = CYCLE.MONTHLY;
        const maximumCycle = CYCLE.THIRTY;
        const defaultCycles = [CYCLE.THIRTY, CYCLE.MONTHLY, CYCLE.FIFTEEN];
        const planIDs: PlanIDs = {
            [PLANS.VPN2024]: 1,
        };

        const result = getAllowedCycles({
            subscription,
            minimumCycle,
            maximumCycle,
            defaultCycles,
            planIDs,
            plansMap: PLANS_MAP,
            currency: getDefaultMainCurrency(),
            rules: rulesWith24m,
        });

        expect(result).toEqual([CYCLE.THIRTY, CYCLE.FIFTEEN, CYCLE.MONTHLY]);
    });
});

describe('cap and backend availability', () => {
    const dimensions = {
        plans: [PLANS.DUO, PLANS.MAIL],
        currencies: ['JPY', 'BRL'] as Currency[],
    };

    const allCombinations = dimensions.plans.reduce(
        (acc, plan) => {
            return acc.concat(dimensions.currencies.map((currency) => ({ plan, currency })));
        },
        [] as { plan: PLANS; currency: Currency }[]
    );

    it.each(allCombinations)(
        'should return 2 year cap for plans with regional currencies - $plan $currency',
        ({ plan, currency }) => {
            const subscription = undefined;
            const minimumCycle = CYCLE.MONTHLY;
            const maximumCycle = CYCLE.TWO_YEARS;
            const planIDs: PlanIDs = {
                [plan]: 1,
            };

            const customPlansMap = getPlansMap(getLongTestPlans(currency), currency, false);

            const result = getAllowedCycles({
                subscription,
                minimumCycle,
                maximumCycle,
                planIDs,
                plansMap: customPlansMap,
                currency,
            });

            const cycles = [CYCLE.TWO_YEARS, CYCLE.YEARLY, CYCLE.MONTHLY];

            expect(result).toEqual(cycles);
        }
    );

    it('should not return 24m cycle if it does not exist on the backend', () => {
        const customPlansMap = getTestPlansMap();
        customPlansMap[PLANS.MAIL] = {
            ...(customPlansMap[PLANS.MAIL] as Plan),
            Pricing: {
                [CYCLE.MONTHLY]: customPlansMap[PLANS.MAIL]!.Pricing[CYCLE.MONTHLY],
                [CYCLE.YEARLY]: customPlansMap[PLANS.MAIL]!.Pricing[CYCLE.YEARLY],
            },
            DefaultPricing: {
                [CYCLE.MONTHLY]: customPlansMap[PLANS.MAIL]!.DefaultPricing?.[CYCLE.MONTHLY],
                [CYCLE.YEARLY]: customPlansMap[PLANS.MAIL]!.DefaultPricing?.[CYCLE.YEARLY],
            },
        };

        expect(Object.keys(customPlansMap[PLANS.MAIL]?.Pricing ?? {}).map((it) => +it)).toEqual([
            CYCLE.MONTHLY,
            CYCLE.YEARLY,
        ]);
        expect(Object.keys(customPlansMap[PLANS.MAIL]?.DefaultPricing ?? {}).map((it) => +it)).toEqual([
            CYCLE.MONTHLY,
            CYCLE.YEARLY,
        ]);

        const result = getAllowedCycles({
            subscription: FREE_SUBSCRIPTION,
            minimumCycle: CYCLE.MONTHLY,
            maximumCycle: CYCLE.TWO_YEARS,
            planIDs: { [PLANS.MAIL]: 1 },
            plansMap: customPlansMap,
            currency: getDefaultMainCurrency(),
        });

        expect(result).toEqual([CYCLE.YEARLY, CYCLE.MONTHLY]);
    });
});

describe('Lumo Plus 12-month cap', () => {
    const getPlansMapWithLumoPlus24m = () => {
        const plansMap = getTestPlansMap();
        const lumoPlus = plansMap[PLANS.LUMO] as Plan;
        const twoYearsPrice = 2 * lumoPlus.Pricing[CYCLE.YEARLY]!;
        plansMap[PLANS.LUMO] = {
            ...lumoPlus,
            Pricing: { ...lumoPlus.Pricing, [CYCLE.TWO_YEARS]: twoYearsPrice },
            DefaultPricing: { ...lumoPlus.DefaultPricing, [CYCLE.TWO_YEARS]: twoYearsPrice },
        };
        return plansMap;
    };

    it('hides the 24-month Lumo Plus price from a new subscriber', () => {
        const result = getAllowedCycles({
            subscription: FREE_SUBSCRIPTION,
            planIDs: { [PLANS.LUMO]: 1 },
            plansMap: getPlansMapWithLumoPlus24m(),
            currency: getDefaultMainCurrency(),
        });

        expect(result).toEqual([CYCLE.YEARLY, CYCLE.MONTHLY]);
    });

    it('keeps the 24-month Lumo Plus price for a subscriber already on it', () => {
        const result = getAllowedCycles({
            subscription: buildSubscription(PLANS.LUMO, { Cycle: CYCLE.TWO_YEARS }),
            planIDs: { [PLANS.LUMO]: 1 },
            plansMap: getPlansMapWithLumoPlus24m(),
            currency: getDefaultMainCurrency(),
        });

        expect(result).toEqual([CYCLE.TWO_YEARS, CYCLE.YEARLY, CYCLE.MONTHLY]);
    });
});

describe('planSupportsIrregularCycle', () => {
    it.each([
        { plan: PLANS.VPN2024, cycle: CYCLE.SIX },
        { plan: PLANS.BUNDLE, cycle: CYCLE.SIX },
    ])('CAPE promotion: should return true for the default irregular cycle supported by $plan', ({ plan, cycle }) => {
        const planIDs: PlanIDs = {
            [plan]: 1,
        };

        expect(planSupportsIrregularCycle({ cycle, planIDs })).toBe(true);
    });

    it('should return true for VPN Plus at 15 months', () => {
        expect(planSupportsIrregularCycle({ cycle: CYCLE.FIFTEEN, planIDs: { [PLANS.VPN2024]: 1 } })).toBe(true);
    });

    it('should return true when the selected plan supports the requested irregular cycle', () => {
        const planIDs: PlanIDs = {
            [PLANS.MAIL]: 1,
        };

        expect(
            planSupportsIrregularCycle({ cycle: CYCLE.FIFTEEN, planIDs }, [
                {
                    planName: PLANS.MAIL,
                    cycle: CYCLE.FIFTEEN,
                },
            ])
        ).toBe(true);
    });

    it.each([
        {
            description: 'selected plan supports a different irregular cycle',
            cycle: CYCLE.FIFTEEN,
            planIDs: { [PLANS.MAIL]: 1 },
            plansWithIrregularCycles: [
                {
                    planName: PLANS.MAIL,
                    cycle: CYCLE.SIX,
                },
            ],
        },
        {
            description: 'selected plan is not configured for irregular cycles',
            cycle: CYCLE.SIX,
            planIDs: { [PLANS.BUNDLE]: 1 },
            plansWithIrregularCycles: [
                {
                    planName: PLANS.MAIL,
                    cycle: CYCLE.SIX,
                },
            ],
        },
        {
            description: 'default-supported plan with a regular cycle',
            cycle: CYCLE.YEARLY,
            planIDs: { [PLANS.VPN2024]: 1 },
            plansWithIrregularCycles: undefined,
        },
        {
            description: 'default-unsupported plan with the 6-month cycle',
            cycle: CYCLE.SIX,
            planIDs: { [PLANS.MAIL]: 1 },
            plansWithIrregularCycles: undefined,
        },
        {
            description: 'default-supported plan with zero quantity',
            cycle: CYCLE.SIX,
            planIDs: { [PLANS.BUNDLE]: 0 },
            plansWithIrregularCycles: undefined,
        },
    ])('should return false when $description', ({ cycle, planIDs, plansWithIrregularCycles }) => {
        expect(planSupportsIrregularCycle({ cycle, planIDs }, plansWithIrregularCycles)).toBe(false);
    });
});

describe('Drive Plus 200 GB', () => {
    const getCycles = ({
        planName,
        subscription,
        cycleParam,
    }: {
        planName: PLANS;
        subscription?: ReturnType<typeof buildSubscription>;
        cycleParam?: CYCLE;
    }) =>
        getAllowedCycles({
            subscription: subscription ?? FREE_SUBSCRIPTION,
            planIDs: { [planName]: 1 },
            plansMap: PLANS_MAP,
            currency: getDefaultMainCurrency(),
            cycleParam,
            app: APPS.PROTONDRIVE,
        });

    it('offers 12 and 1 months', () => {
        expect(getCycles({ planName: PLANS.DRIVE })).toEqual([CYCLE.YEARLY, CYCLE.MONTHLY]);
    });

    it.each([PLANS.BUNDLE, PLANS.DUO, PLANS.FAMILY])('keeps 24 months for %s in the Drive app', (planName) => {
        expect(getCycles({ planName })).toEqual([CYCLE.TWO_YEARS, CYCLE.YEARLY, CYCLE.MONTHLY]);
    });

    it('offers 24 months when the checkout is opened with cycle=24', () => {
        expect(getCycles({ planName: PLANS.DRIVE, cycleParam: CYCLE.TWO_YEARS })).toEqual([
            CYCLE.TWO_YEARS,
            CYCLE.YEARLY,
            CYCLE.MONTHLY,
        ]);
    });

    it.each([PLANS.PASS, PLANS.VPN2024, PLANS.MAIL, PLANS.BUNDLE, PLANS.DUO, PLANS.FAMILY, PLANS.VISIONARY])(
        'offers 12 and 1 months to a user switching from a 24-month %s subscription',
        (sourcePlan) => {
            const subscription = buildSubscription();
            subscription.Cycle = CYCLE.TWO_YEARS;
            subscription.Plans[0].Name = sourcePlan;

            expect(getCycles({ planName: PLANS.DRIVE, subscription })).toEqual([CYCLE.YEARLY, CYCLE.MONTHLY]);
        }
    );

    it.each(['JPY', 'BRL'] as Currency[])('offers 12 and 1 months in %s', (currency) => {
        expect(
            getAllowedCycles({
                subscription: undefined,
                planIDs: { [PLANS.DRIVE]: 1 },
                plansMap: getPlansMap(getLongTestPlans(currency), currency, false),
                currency,
            })
        ).toEqual([CYCLE.YEARLY, CYCLE.MONTHLY]);
    });

    it('keeps 24 months for a user already on a 24-month Drive Plus subscription', () => {
        const subscription = buildSubscription({
            planName: PLANS.DRIVE,
            cycle: CYCLE.TWO_YEARS,
            currency: getDefaultMainCurrency(),
        });

        expect(getCycles({ planName: PLANS.DRIVE, subscription })).toEqual([
            CYCLE.TWO_YEARS,
            CYCLE.YEARLY,
            CYCLE.MONTHLY,
        ]);
    });
});

describe('isSamePlanCheckout', () => {
    const testPlans = getTestPlans('USD');

    it('should return true for the same plan', () => {
        const mailPlan = testPlans.find((plan) => plan.Name === PLANS.MAIL) as Plan;
        expect(mailPlan).toBeDefined();

        const subscription = buildSubscription(PLANS.MAIL);
        const planIDs: PlanIDs = { [PLANS.MAIL]: 1 };

        expect(isSamePlanCheckout(subscription, planIDs)).toBe(true);
    });

    it('should return false for different plans', () => {
        const mailPlan = testPlans.find((plan) => plan.Name === PLANS.MAIL) as Plan;
        expect(mailPlan).toBeDefined();

        const subscription = buildSubscription(PLANS.MAIL);
        const planIDs: PlanIDs = { [PLANS.DRIVE]: 1 };

        expect(isSamePlanCheckout(subscription, planIDs)).toBe(false);
    });

    it('should return false when upgrading from free to paid plan', () => {
        const planIDs: PlanIDs = { [PLANS.MAIL]: 1 };

        expect(isSamePlanCheckout(FREE_SUBSCRIPTION, planIDs)).toBe(false);
    });

    it('should return true when staying on free plan', () => {
        const planIDs: PlanIDs = {};

        expect(isSamePlanCheckout(FREE_SUBSCRIPTION, planIDs)).toBe(true);
    });

    it('should handle undefined subscription', () => {
        const planIDs: PlanIDs = { [PLANS.MAIL]: 1 };

        expect(isSamePlanCheckout(undefined, planIDs)).toBe(false);
    });

    it('should handle addons in the new plans', () => {
        const bundlePlan = testPlans.find((plan) => plan.Name === PLANS.BUNDLE) as Plan;
        expect(bundlePlan).toBeDefined();

        const subscription = buildSubscription(PLANS.BUNDLE);
        const planIDs: PlanIDs = { [PLANS.MAIL_PRO]: 1, [ADDON_NAMES.MEMBER_MAIL_PRO]: 1 };

        expect(isSamePlanCheckout(subscription, planIDs)).toBe(false);
    });

    it('should handle addons in the old plans', () => {
        const mailProPlan = testPlans.find((plan) => plan.Name === PLANS.MAIL_PRO) as Plan;
        const memberMailProPlan = testPlans.find((plan) => plan.Name === ADDON_NAMES.MEMBER_MAIL_PRO) as Plan;
        expect(mailProPlan).toBeDefined();
        expect(memberMailProPlan).toBeDefined();

        const subscription = buildSubscription({
            [PLANS.MAIL_PRO]: 1,
            [ADDON_NAMES.MEMBER_MAIL_PRO]: 1,
        });

        const planIDs: PlanIDs = { [PLANS.MAIL_PRO]: 1 };
        expect(isSamePlanCheckout(subscription, planIDs)).toBe(true);

        const planIDs2: PlanIDs = { [PLANS.MAIL_PRO]: 1, [ADDON_NAMES.MEMBER_MAIL_PRO]: 1 };
        expect(isSamePlanCheckout(subscription, planIDs2)).toBe(true);

        const planIDs3: PlanIDs = { [PLANS.MAIL_BUSINESS]: 1 };
        expect(isSamePlanCheckout(subscription, planIDs3)).toBe(false);

        const planIDs4: PlanIDs = { [PLANS.MAIL_BUSINESS]: 1, [ADDON_NAMES.MEMBER_MAIL_BUSINESS]: 1 };
        expect(isSamePlanCheckout(subscription, planIDs4)).toBe(false);
    });
});
