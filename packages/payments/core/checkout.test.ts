import { APPS } from '@proton/shared/lib/constants';
import { addMonths } from '@proton/shared/lib/date-fns-utc';
import type { Plan } from '@proton/shared/lib/payments/plan/interface';
import { SubscriptionMode, TaxMode } from '@proton/shared/lib/payments/subscription/constants';

import { PLANS_MAP, getTestPlansMap } from '../testing/data-plans';
import { getAddonDisplayOrder, getAddonTrialLimit } from './addon/addons';
import { LUMO_ADDON_CONFIG } from './addon/configs/lumoAddonConfig';
import { MEET_ADDON_CONFIG } from './addon/configs/meetAddonConfig';
import { MEMBER_ADDON_CONFIG } from './addon/configs/memberAddonConfig';
import { SCRIBE_ADDON_CONFIG } from './addon/configs/scribeAddonConfig';
import {
    getAddonTitleByType,
    getAddonTitleWithQuantity,
    getCheckoutUi,
    getCheckoutPath,
    getCouponDiscountBreakdownInfo,
    getInformedOptimisticSubscriptionEstimation,
    getOptimisticCheckResult,
    getUsersAndAddons,
} from './checkout';
import {
    ADDON_NAMES,
    ADDON_PREFIXES,
    CYCLE,
    PLANS,
    PLAN_TYPES,
    TRIAL_MAX_DEDICATED_IPS,
    TRIAL_MAX_EXTRA_CUSTOM_DOMAINS,
    TRIAL_MAX_LUMO_SEATS,
    TRIAL_MAX_MEET_SEATS,
    TRIAL_MAX_SCRIBE_SEATS,
    TRIAL_MAX_USERS,
} from './constants';
import { InvalidCouponError, WrongBillingAddressError } from './errors';
import type { PlanIDs } from './interface';
import type { CouponDiscountBreakdownBE, SubscriptionEstimation } from './subscription/interface';

const getPlan = (data: Partial<Plan>) => {
    return { ...data, Type: PLAN_TYPES.PLAN } as Plan;
};
const getAddon = (data: Partial<Plan>) => {
    return { ...data, Type: PLAN_TYPES.ADDON } as Plan;
};

// TODO add AI addon tests
const vpnPlan: Partial<Plan> = {
    Name: PLANS.VPN2024,
    Title: 'VPN',
    Pricing: {
        [CYCLE.MONTHLY]: 999,
        [CYCLE.YEARLY]: 7188,
        [CYCLE.FIFTEEN]: 14985,
        [CYCLE.TWO_YEARS]: 11976,
        [CYCLE.THIRTY]: 29970,
    },
    DefaultPricing: {
        [CYCLE.MONTHLY]: 999,
        [CYCLE.YEARLY]: 7188,
        [CYCLE.FIFTEEN]: 14985,
        [CYCLE.TWO_YEARS]: 11976,
        [CYCLE.THIRTY]: 29970,
    },
};

const visionaryPlan: Partial<Plan> = {
    Name: PLANS.VISIONARY,
    Title: 'VIS',
    MaxMembers: 6,
    Pricing: {
        [CYCLE.MONTHLY]: 2999,
        [CYCLE.YEARLY]: 28788,
        [CYCLE.TWO_YEARS]: 47976,
    },
    DefaultPricing: {
        [CYCLE.MONTHLY]: 2999,
        [CYCLE.YEARLY]: 28788,
        [CYCLE.TWO_YEARS]: 47976,
    },
};

const bundleProPlan: Partial<Plan> = {
    Name: PLANS.BUNDLE_PRO,
    Title: 'BUS',
    MaxMembers: 1,
    Pricing: {
        [CYCLE.MONTHLY]: 1299,
        [CYCLE.YEARLY]: 13188,
        [CYCLE.TWO_YEARS]: 23976,
    },
    DefaultPricing: {
        [CYCLE.MONTHLY]: 1299,
        [CYCLE.YEARLY]: 13188,
        [CYCLE.TWO_YEARS]: 23976,
    },
};

const bundleProMember: Partial<Plan> = {
    Name: ADDON_NAMES.MEMBER_BUNDLE_PRO,
    MaxMembers: 1,
    Pricing: {
        [CYCLE.MONTHLY]: 1299,
        [CYCLE.YEARLY]: 13188,
        [CYCLE.TWO_YEARS]: 23976,
    },
    DefaultPricing: {
        [CYCLE.MONTHLY]: 1299,
        [CYCLE.YEARLY]: 13188,
        [CYCLE.TWO_YEARS]: 23976,
    },
};

const bundleProDomain: Partial<Plan> = {
    Name: ADDON_NAMES.DOMAIN_BUNDLE_PRO,
    MaxDomains: 1,
    Pricing: {
        [CYCLE.MONTHLY]: 150,
        [CYCLE.YEARLY]: 1680,
        [CYCLE.TWO_YEARS]: 3120,
    },
    DefaultPricing: {
        [CYCLE.MONTHLY]: 150,
        [CYCLE.YEARLY]: 1680,
        [CYCLE.TWO_YEARS]: 3120,
    },
};

const vpnProPlan = PLANS_MAP[PLANS.VPN_PRO] as Plan;

const vpnProMember = PLANS_MAP[ADDON_NAMES.MEMBER_VPN_PRO] as Plan;

const vpnBusinessPlan = PLANS_MAP[PLANS.VPN_BUSINESS] as Plan;

const vpnBusinessMember = PLANS_MAP[ADDON_NAMES.MEMBER_VPN_BUSINESS] as Plan;

describe('should get checkout result', () => {
    it('should calculate vpn2024', () => {
        const checkResult: SubscriptionEstimation = {
            Amount: 999,
            AmountDue: 999,
            Cycle: CYCLE.MONTHLY,
            Coupon: null,
            Currency: 'USD',
            SubscriptionMode: SubscriptionMode.Regular,
            BaseRenewAmount: null,
            RenewCycle: null,
            PeriodEnd: +addMonths(new Date(), CYCLE.MONTHLY) / 1000,
            requestData: {
                Plans: { [PLANS.VPN2024]: 1 },
                Currency: 'USD',
                Cycle: CYCLE.MONTHLY,
            },
        };

        expect(
            getCheckoutUi({
                planIDs: {
                    [PLANS.VPN2024]: 1,
                },
                checkResult,
                plansMap: {
                    [PLANS.VPN2024]: getPlan(vpnPlan),
                },
            })
        ).toEqual({
            regularAmountPerCycle: 999,
            regularAmountPerCycleOptimistic: 999,
            couponDiscount: undefined,
            planTitle: 'VPN',
            planIDs: { [PLANS.VPN2024]: 1 },
            planName: PLANS.VPN2024,
            usersTitle: '1 user',
            viewUsers: 1,
            addons: [],
            withDiscountPerCycle: 999,
            withDiscountPerMonth: 999,
            withoutDiscountPerCycle: 999,
            withoutDiscountPerMonth: 999,
            discountPerCycle: 0,
            discountPercent: 0,
            membersPerMonth: 999,
            currency: 'USD',
            withDiscountMembersPerMonth: 999,
            withDiscountOneMemberPerMonth: 999,
            cycle: CYCLE.MONTHLY,
            renewCycle: CYCLE.MONTHLY,
            renewPrice: 999,
            renewCycleOverriden: false,
            renewPriceOverriden: false,
            amountDue: 999,
            viewPricePerMonth: 999,
            monthlySuffix: '/month',
            checkResult,
            oneMemberPerMonth: 999,
        });
    });

    it('should correctly handle the price increases', () => {
        const checkResult: SubscriptionEstimation = {
            Amount: 1199,
            AmountDue: 1199,
            Cycle: CYCLE.MONTHLY,
            Coupon: null,
            Currency: 'USD',
            SubscriptionMode: SubscriptionMode.Regular,
            BaseRenewAmount: null,
            RenewCycle: null,
            PeriodEnd: +addMonths(new Date(), CYCLE.MONTHLY) / 1000,
            requestData: {
                Plans: { [PLANS.VPN2024]: 1 },
                Currency: 'USD',
                Cycle: CYCLE.MONTHLY,
            },
        };

        expect(
            getCheckoutUi({
                planIDs: {
                    [PLANS.VPN2024]: 1,
                },
                checkResult,
                plansMap: {
                    [PLANS.VPN2024]: {
                        ...getPlan(vpnPlan),
                        Pricing: {
                            // It's possible to create an offer that would INCREASE the price
                            [CYCLE.MONTHLY]: 1199,
                            [CYCLE.YEARLY]: 7188,
                            [CYCLE.FIFTEEN]: 14985,
                            [CYCLE.TWO_YEARS]: 11976,
                            [CYCLE.THIRTY]: 29970,
                        },
                        DefaultPricing: {
                            // And then the default price would be lower than the current price
                            [CYCLE.MONTHLY]: 999,
                            [CYCLE.YEARLY]: 7188,
                            [CYCLE.FIFTEEN]: 14985,
                            [CYCLE.TWO_YEARS]: 11976,
                            [CYCLE.THIRTY]: 29970,
                        },
                    },
                },
            })
        ).toEqual({
            regularAmountPerCycle: 1199,
            regularAmountPerCycleOptimistic: 1199,
            couponDiscount: undefined,
            planTitle: 'VPN',
            planName: PLANS.VPN2024,
            planIDs: { [PLANS.VPN2024]: 1 },
            usersTitle: '1 user',
            viewUsers: 1,
            oneMemberPerMonth: 1199,
            addons: [],
            // We don't want to show the price increase to the user, so we use the maximum of Pricing and
            // DefaultPricing as basis for the calculation. We go with Pricing in this case.
            withDiscountPerCycle: 1199,
            withDiscountPerMonth: 1199,
            withoutDiscountPerCycle: 1199,
            withoutDiscountPerMonth: 1199,
            discountPerCycle: 0,
            discountPercent: 0,
            membersPerMonth: 1199,
            currency: 'USD',
            withDiscountMembersPerMonth: 1199,
            withDiscountOneMemberPerMonth: 1199,
            cycle: CYCLE.MONTHLY,
            renewCycle: CYCLE.MONTHLY,
            renewPrice: 1199,
            renewCycleOverriden: false,
            renewPriceOverriden: false,
            amountDue: 1199,
            viewPricePerMonth: 1199,
            monthlySuffix: '/month',
            checkResult,
        });
    });

    it('should calculate BF 24 month visionary', () => {
        const checkResult: SubscriptionEstimation = {
            Amount: 47976,
            AmountDue: 47976,
            CouponDiscount: -4776,
            Cycle: CYCLE.TWO_YEARS,
            Coupon: {
                Code: 'TEST',
                Description: '',
                MaximumRedemptionsPerUser: null,
            },
            Currency: 'USD',
            SubscriptionMode: SubscriptionMode.Regular,
            BaseRenewAmount: null,
            RenewCycle: null,
            PeriodEnd: +addMonths(new Date(), CYCLE.TWO_YEARS) / 1000,
            requestData: {
                Plans: { [PLANS.VISIONARY]: 1 },
                Currency: 'USD',
                Cycle: CYCLE.TWO_YEARS,
            },
        };

        expect(
            getCheckoutUi({
                planIDs: {
                    [PLANS.VISIONARY]: 1,
                },
                checkResult,
                plansMap: {
                    [PLANS.VISIONARY]: getPlan(visionaryPlan),
                },
            })
        ).toEqual({
            regularAmountPerCycle: 47976,
            regularAmountPerCycleOptimistic: 47976,
            couponDiscount: -4776,
            planIDs: { [PLANS.VISIONARY]: 1 },
            planTitle: 'VIS',
            planName: PLANS.VISIONARY,
            usersTitle: '6 users',
            viewUsers: 6,
            oneMemberPerMonth: 1999,
            addons: [],
            withDiscountPerCycle: 43200,
            withDiscountPerMonth: 1800,
            viewPricePerMonth: 1800,
            withoutDiscountPerCycle: 71976,
            withoutDiscountPerMonth: 2999,
            discountPerCycle: 28776,
            discountPercent: 40,
            membersPerMonth: 1999,
            currency: 'USD',
            withDiscountMembersPerMonth: 1800,
            withDiscountOneMemberPerMonth: 1800,
            cycle: CYCLE.TWO_YEARS,
            renewCycle: CYCLE.TWO_YEARS,
            renewPrice: 47976,
            renewCycleOverriden: false,
            renewPriceOverriden: false,
            amountDue: 47976,
            monthlySuffix: '/month',
            checkResult,
        });
    });

    it('should calculate BF 30 month vpn2024', () => {
        const checkResult: SubscriptionEstimation = {
            Amount: 29970,
            AmountDue: 29970,
            CouponDiscount: -17994,
            Cycle: CYCLE.THIRTY,
            Coupon: {
                Code: 'TEST',
                Description: '',
                MaximumRedemptionsPerUser: null,
            },
            Currency: 'USD',
            SubscriptionMode: SubscriptionMode.Regular,
            BaseRenewAmount: null,
            RenewCycle: null,
            PeriodEnd: +addMonths(new Date(), CYCLE.THIRTY) / 1000,
            requestData: {
                Plans: { [PLANS.VPN2024]: 1 },
                Currency: 'USD',
                Cycle: CYCLE.THIRTY,
            },
        };

        const result = getCheckoutUi({
            planIDs: {
                [PLANS.VPN2024]: 1,
            },
            checkResult,
            plansMap: {
                [PLANS.VPN2024]: getPlan(vpnPlan),
            },
        });

        // Create a copy of the expected result with the approximate value
        const expected = {
            regularAmountPerCycle: 29970,
            regularAmountPerCycleOptimistic: 29970,
            couponDiscount: -17994,
            planTitle: 'VPN',
            planName: PLANS.VPN2024,
            planIDs: { [PLANS.VPN2024]: 1 },
            usersTitle: '1 user',
            viewUsers: 1,
            oneMemberPerMonth: 999,
            addons: [],
            withDiscountPerCycle: 11976,
            withDiscountPerMonth: 399.2,
            viewPricePerMonth: 399.2,
            withoutDiscountPerCycle: 29970,
            withoutDiscountPerMonth: 999,
            discountPerCycle: 17994,
            discountPercent: 60,
            membersPerMonth: 999,
            currency: 'USD',
            withDiscountMembersPerMonth: 399.2,
            withDiscountOneMemberPerMonth: 399.2,
            cycle: CYCLE.THIRTY,
            renewCycle: CYCLE.THIRTY,
            renewPrice: 29970,
            renewCycleOverriden: false,
            renewPriceOverriden: false,
            amountDue: 29970,
            monthlySuffix: '/month',
            checkResult,
        };

        // Use toBeCloseTo for the floating point value
        expect(result.withDiscountMembersPerMonth).toBeCloseTo(expected.withDiscountMembersPerMonth, 1);
        expect(result.withDiscountOneMemberPerMonth).toBeCloseTo(expected.withDiscountOneMemberPerMonth, 1);

        // For the rest of the object, we can delete the problematic property and compare the rest
        // Create copies with optional properties that can be deleted
        const resultCopy: Record<string, any> = { ...result };
        const expectedCopy: Record<string, any> = { ...expected };

        resultCopy.withDiscountMembersPerMonth = undefined;
        resultCopy.withDiscountOneMemberPerMonth = undefined;
        expectedCopy.withDiscountMembersPerMonth = undefined;
        expectedCopy.withDiscountOneMemberPerMonth = undefined;
        expect(resultCopy).toEqual(expectedCopy);
    });

    it('should calculate business with addons', () => {
        const checkResult: SubscriptionEstimation = {
            Amount: 81288,
            AmountDue: 81288,
            CouponDiscount: 0,
            Cycle: CYCLE.TWO_YEARS,
            Coupon: null,
            Currency: 'USD',
            SubscriptionMode: SubscriptionMode.Regular,
            BaseRenewAmount: null,
            RenewCycle: null,
            PeriodEnd: +addMonths(new Date(), CYCLE.TWO_YEARS) / 1000,
            requestData: {
                Plans: {
                    [PLANS.BUNDLE_PRO]: 1,
                    [ADDON_NAMES.MEMBER_BUNDLE_PRO]: 2,
                    [ADDON_NAMES.DOMAIN_BUNDLE_PRO]: 3,
                },
                Currency: 'USD',
                Cycle: CYCLE.TWO_YEARS,
            },
        };

        expect(
            getCheckoutUi({
                planIDs: {
                    [PLANS.BUNDLE_PRO]: 1,
                    [ADDON_NAMES.MEMBER_BUNDLE_PRO]: 2,
                    [ADDON_NAMES.DOMAIN_BUNDLE_PRO]: 3,
                },
                checkResult,
                plansMap: {
                    [PLANS.BUNDLE_PRO]: getPlan(bundleProPlan),
                    [ADDON_NAMES.MEMBER_BUNDLE_PRO]: getAddon(bundleProMember),
                    [ADDON_NAMES.DOMAIN_BUNDLE_PRO]: getAddon(bundleProDomain),
                },
            })
        ).toEqual({
            regularAmountPerCycle: 81288,
            regularAmountPerCycleOptimistic: 81288,
            couponDiscount: 0,
            planTitle: 'BUS',
            planName: PLANS.BUNDLE_PRO,
            planIDs: {
                [PLANS.BUNDLE_PRO]: 1,
                [ADDON_NAMES.MEMBER_BUNDLE_PRO]: 2,
                [ADDON_NAMES.DOMAIN_BUNDLE_PRO]: 3,
            },
            usersTitle: '3 users',
            viewUsers: 3,
            oneMemberPerMonth: 999,
            addons: [
                {
                    name: ADDON_NAMES.DOMAIN_BUNDLE_PRO,
                    quantity: 3,
                    title: '3 additional custom domains',
                    pricing: {
                        [CYCLE.MONTHLY]: 150,
                        [CYCLE.YEARLY]: 1680,
                        [CYCLE.TWO_YEARS]: 3120,
                    },
                },
            ],
            withDiscountPerCycle: 81288,
            withDiscountPerMonth: 3387,
            withoutDiscountPerCycle: 104328,
            withoutDiscountPerMonth: 4347,
            discountPerCycle: 23040,
            discountPercent: 22,
            membersPerMonth: 2997,
            currency: 'USD',
            withDiscountMembersPerMonth: 2997,
            withDiscountOneMemberPerMonth: 999,
            viewPricePerMonth: 999,
            cycle: CYCLE.TWO_YEARS,
            renewCycle: CYCLE.TWO_YEARS,
            renewPrice: 81288,
            renewCycleOverriden: false,
            renewPriceOverriden: false,
            amountDue: 81288,
            monthlySuffix: '/user per month',
            checkResult,
        });
    });

    it('should calculate VPN PRO with addons', () => {
        const twoYearPrice3Members =
            (vpnProPlan.Pricing?.[CYCLE.TWO_YEARS] || 0) + (vpnProMember.Pricing?.[CYCLE.TWO_YEARS] || 0) * 2;

        const cost24MonthlyCycles3Members =
            (vpnProPlan.Pricing?.[CYCLE.MONTHLY] || 0) * 24 + (vpnProMember.Pricing?.[CYCLE.MONTHLY] || 0) * 24 * 2;

        const checkResult: SubscriptionEstimation = {
            Amount: twoYearPrice3Members,
            AmountDue: twoYearPrice3Members,
            CouponDiscount: 0,
            Cycle: CYCLE.TWO_YEARS,
            Coupon: null,
            Currency: 'USD',
            SubscriptionMode: SubscriptionMode.Regular,
            BaseRenewAmount: null,
            RenewCycle: null,
            PeriodEnd: +addMonths(new Date(), CYCLE.TWO_YEARS) / 1000,
            requestData: {
                Plans: { [PLANS.VPN_PRO]: 1, [ADDON_NAMES.MEMBER_VPN_PRO]: 2 },
                Currency: 'USD',
                Cycle: CYCLE.TWO_YEARS,
            },
        };

        expect(
            getCheckoutUi({
                planIDs: {
                    [PLANS.VPN_PRO]: 1,
                    [ADDON_NAMES.MEMBER_VPN_PRO]: 2,
                },
                checkResult,
                plansMap: {
                    [PLANS.VPN_PRO]: getPlan(vpnProPlan),
                    [ADDON_NAMES.MEMBER_VPN_PRO]: getAddon(vpnProMember),
                },
            })
        ).toEqual({
            regularAmountPerCycle: twoYearPrice3Members,
            regularAmountPerCycleOptimistic: twoYearPrice3Members,
            couponDiscount: 0,
            planTitle: 'VPN Essentials',
            planName: PLANS.VPN_PRO,
            planIDs: {
                [PLANS.VPN_PRO]: 1,
                [ADDON_NAMES.MEMBER_VPN_PRO]: 2,
            },
            usersTitle: '4 users',
            viewUsers: 4,
            addons: [],
            withDiscountPerCycle: twoYearPrice3Members,
            withDiscountPerMonth: twoYearPrice3Members / 24,
            withoutDiscountPerCycle: cost24MonthlyCycles3Members,
            withoutDiscountPerMonth: 3596,
            discountPerCycle: cost24MonthlyCycles3Members - twoYearPrice3Members,
            discountPercent: 33,
            membersPerMonth: twoYearPrice3Members / 24,
            currency: 'USD',
            withDiscountMembersPerMonth: twoYearPrice3Members / 24,
            withDiscountOneMemberPerMonth: 599,
            viewPricePerMonth: 599,
            cycle: CYCLE.TWO_YEARS,
            renewCycle: CYCLE.TWO_YEARS,
            renewPrice: twoYearPrice3Members,
            renewCycleOverriden: false,
            renewPriceOverriden: false,
            amountDue: twoYearPrice3Members,
            monthlySuffix: '/user per month',
            checkResult,
            oneMemberPerMonth: 599,
        });
    });

    it('should calculate VPN Business with addons', () => {
        const twoYearPrice3Members =
            (vpnBusinessPlan.Pricing?.[CYCLE.TWO_YEARS] || 0) + (vpnBusinessMember.Pricing?.[CYCLE.TWO_YEARS] || 0) * 2;

        const cost24MonthlyCycles3Members =
            (vpnBusinessPlan.Pricing?.[CYCLE.MONTHLY] || 0) * 24 +
            (vpnBusinessMember.Pricing?.[CYCLE.MONTHLY] || 0) * 24 * 2;

        const checkResult: SubscriptionEstimation = {
            Amount: twoYearPrice3Members,
            AmountDue: twoYearPrice3Members,
            CouponDiscount: 0,
            Cycle: CYCLE.TWO_YEARS,
            Coupon: null,
            Currency: 'USD',
            SubscriptionMode: SubscriptionMode.Regular,
            BaseRenewAmount: null,
            RenewCycle: null,
            PeriodEnd: +addMonths(new Date(), CYCLE.TWO_YEARS) / 1000,
            requestData: {
                Plans: { [PLANS.VPN_BUSINESS]: 1, [ADDON_NAMES.MEMBER_VPN_BUSINESS]: 2 },
                Currency: 'USD',
                Cycle: CYCLE.TWO_YEARS,
            },
        };

        expect(
            getCheckoutUi({
                planIDs: {
                    [PLANS.VPN_BUSINESS]: 1,
                    [ADDON_NAMES.MEMBER_VPN_BUSINESS]: 2,
                },
                checkResult,

                plansMap: {
                    [PLANS.VPN_BUSINESS]: getPlan(vpnBusinessPlan),
                    [ADDON_NAMES.MEMBER_VPN_BUSINESS]: getAddon(vpnBusinessMember),
                },
            })
        ).toEqual({
            regularAmountPerCycle: twoYearPrice3Members,
            regularAmountPerCycleOptimistic: twoYearPrice3Members,
            couponDiscount: 0,
            planIDs: {
                [PLANS.VPN_BUSINESS]: 1,
                [ADDON_NAMES.MEMBER_VPN_BUSINESS]: 2,
            },
            planTitle: 'VPN Professional',
            planName: PLANS.VPN_BUSINESS,
            usersTitle: '4 users',
            viewUsers: 4,
            addons: [
                {
                    name: ADDON_NAMES.IP_VPN_BUSINESS,
                    quantity: 1,
                    pricing: { 1: 4999, 12: 47988, 24: 86376 },
                    title: '1 dedicated VPN server',
                },
            ],
            withDiscountPerCycle: twoYearPrice3Members,
            withDiscountPerMonth: twoYearPrice3Members / 24,
            withoutDiscountPerCycle: cost24MonthlyCycles3Members,
            withoutDiscountPerMonth: 9795,
            discountPerCycle: cost24MonthlyCycles3Members - twoYearPrice3Members,
            discountPercent: 27,
            membersPerMonth: 3596,
            currency: 'USD',
            withDiscountMembersPerMonth: 3596,
            withDiscountOneMemberPerMonth: 899,
            viewPricePerMonth: 899,
            cycle: CYCLE.TWO_YEARS,
            renewCycle: CYCLE.TWO_YEARS,
            renewPrice: twoYearPrice3Members,
            renewCycleOverriden: false,
            renewPriceOverriden: false,
            amountDue: twoYearPrice3Members,
            monthlySuffix: '/user per month',
            checkResult,
            oneMemberPerMonth: 899,
        });
    });

    it('should calculate 100% discount', () => {
        const checkResult: SubscriptionEstimation = {
            Amount: 47976,
            AmountDue: 0,
            CouponDiscount: -47976,
            Cycle: CYCLE.TWO_YEARS,
            Coupon: {
                Code: 'TEST',
                Description: '',
                MaximumRedemptionsPerUser: null,
            },
            Currency: 'USD',
            SubscriptionMode: SubscriptionMode.Regular,
            BaseRenewAmount: null,
            RenewCycle: null,
            PeriodEnd: +addMonths(new Date(), CYCLE.TWO_YEARS) / 1000,
            requestData: {
                Plans: { [PLANS.VISIONARY]: 1 },
                Currency: 'USD',
                Cycle: CYCLE.TWO_YEARS,
            },
        };

        expect(
            getCheckoutUi({
                planIDs: {
                    [PLANS.VISIONARY]: 1,
                },
                checkResult,
                plansMap: {
                    [PLANS.VISIONARY]: getPlan(visionaryPlan),
                },
            })
        ).toEqual({
            regularAmountPerCycle: 47976,
            regularAmountPerCycleOptimistic: 47976,
            couponDiscount: -47976,
            planTitle: 'VIS',
            planIDs: {
                [PLANS.VISIONARY]: 1,
            },
            planName: PLANS.VISIONARY,
            usersTitle: '6 users',
            viewUsers: 6,
            addons: [],
            withDiscountPerCycle: 0,
            withDiscountPerMonth: 0,
            withoutDiscountPerCycle: 71976,
            withoutDiscountPerMonth: 2999,
            discountPerCycle: 71976,
            discountPercent: 100,
            membersPerMonth: 1999,
            currency: 'USD',
            withDiscountMembersPerMonth: 0,
            withDiscountOneMemberPerMonth: 0,
            cycle: CYCLE.TWO_YEARS,
            renewCycle: CYCLE.TWO_YEARS,
            renewPrice: 47976,
            renewCycleOverriden: false,
            renewPriceOverriden: false,
            amountDue: 0,
            viewPricePerMonth: 0,
            monthlySuffix: '/month',
            checkResult,
            oneMemberPerMonth: 1999,
        });
    });

    it('should compute discount percent correctly for custom billing mode with addon (Pass + Lumo)', () => {
        const result = getCheckoutUi({
            planIDs: {
                [PLANS.PASS]: 1,
                [ADDON_NAMES.LUMO_PASS]: 1,
            },
            checkResult: {
                Amount: 11988,
                AmountDue: 11988,
                Cycle: CYCLE.YEARLY,
                Coupon: null,
                Currency: 'USD',
                SubscriptionMode: SubscriptionMode.CustomBillings,
                BaseRenewAmount: null,
                RenewCycle: null,
                PeriodEnd: +addMonths(new Date(), CYCLE.YEARLY) / 1000,
                requestData: {
                    Plans: { [PLANS.PASS]: 1, [ADDON_NAMES.LUMO_PASS]: 1 },
                    Currency: 'USD',
                    Cycle: CYCLE.YEARLY,
                },
            },
            plansMap: {
                [PLANS.PASS]: PLANS_MAP[PLANS.PASS],
                [ADDON_NAMES.LUMO_PASS]: PLANS_MAP[ADDON_NAMES.LUMO_PASS],
            },
        });

        expect(result.discountPercent).toBe(28);
    });

    describe('viewPricePerMonth', () => {
        it('should show price per member without discounts: plan with member addons', () => {
            const checkResult: SubscriptionEstimation = {
                Amount: 129528,
                Currency: 'EUR',
                AmountDue: 97146,
                Proration: 0,
                CouponDiscount: -32382,
                Gift: 0,
                Credit: 0,
                UnusedCredit: 0,
                Coupon: {
                    Code: 'TEST25',
                    Description: '25% discount',
                    MaximumRedemptionsPerUser: null,
                },
                Cycle: 24,
                SubscriptionMode: 0,
                TaxMode: TaxMode.INCLUSIVE,
                Taxes: [
                    {
                        Name: 'VAT - Export from Switzerland',
                        Rate: 0,
                        Amount: 0,
                    },
                ],
                BaseRenewAmount: null,
                RenewCycle: null,
                PeriodEnd: +addMonths(new Date(), 24) / 1000,
                requestData: {
                    Plans: { [PLANS.VPN_BUSINESS]: 1 },
                    Currency: 'EUR',
                    Cycle: 24,
                },
            };

            expect(
                getCheckoutUi({
                    planIDs: {
                        [PLANS.VPN_BUSINESS]: 1,
                    },
                    checkResult,
                    plansMap: PLANS_MAP,
                })
            ).toEqual({
                regularAmountPerCycle: 129528,
                regularAmountPerCycleOptimistic: 129528,
                viewPricePerMonth: 899,
                amountDue: 97146,
                couponDiscount: -32382,
                cycle: 24,
                currency: 'EUR',
                discountPercent: 45,
                discountPerCycle: 80382,
                membersPerMonth: 1798,
                planIDs: {
                    [PLANS.VPN_BUSINESS]: 1,
                },
                planName: PLANS.VPN_BUSINESS,
                planTitle: 'VPN Professional',
                usersTitle: '2 users',
                viewUsers: 2,
                renewCycle: 24,
                renewPrice: 129528,
                renewCycleOverriden: false,
                renewPriceOverriden: false,
                withDiscountPerCycle: 97146,

                withDiscountMembersPerMonth: 448.75,
                withDiscountOneMemberPerMonth: 224.375,
                withDiscountPerMonth: 4047.75,
                withoutDiscountPerCycle: 177528,
                withoutDiscountPerMonth: 7397,
                addons: [
                    {
                        name: ADDON_NAMES.IP_VPN_BUSINESS,
                        pricing: { 1: 4999, 12: 47988, 24: 86376 },
                        quantity: 1,
                        title: '1 dedicated VPN server',
                    },
                ],
                monthlySuffix: '/user per month',
                checkResult,
                oneMemberPerMonth: 899,
            });
        });

        // it('should show price per member with discounts: plan without member addons');
    });
});

describe('getUsersAndAddons()', () => {
    it('has no users pricing when the selected plan is not in the plans map', () => {
        expect(getUsersAndAddons({ [PLANS.VPN2024]: 1 }, {})).toMatchObject({
            planName: null,
            usersPricing: null,
            addons: [],
        });
    });

    it('should return plan name and number of users', () => {
        expect(
            getUsersAndAddons(
                {
                    [PLANS.VPN2024]: 1,
                },
                {
                    [PLANS.VPN2024]: getPlan(vpnPlan),
                }
            )
        ).toEqual({
            planName: PLANS.VPN2024,
            planTitle: 'VPN',
            users: 1,
            viewUsers: 1,
            usersPricing: {
                [CYCLE.MONTHLY]: 999,
                [CYCLE.YEARLY]: 7188,
                [CYCLE.FIFTEEN]: 14985,
                [CYCLE.TWO_YEARS]: 11976,
                [CYCLE.THIRTY]: 29970,
            },
            addons: [],
        });
    });

    it('should return plan name and number of users - family plan', () => {
        expect(
            getUsersAndAddons(
                {
                    [PLANS.FAMILY]: 1,
                },
                {
                    [PLANS.FAMILY]: PLANS_MAP[PLANS.FAMILY],
                }
            )
        ).toEqual({
            planName: PLANS.FAMILY,
            planTitle: 'Proton Family',
            // we have 1 user for price calculation purpos
            users: 1,
            // and we display 6 users in the checkout modal
            viewUsers: 6,
            // even though there are 6 users, we don't divide the price by 6 for family plan. That's intentional.
            usersPricing: {
                [CYCLE.MONTHLY]: 2999,
                [CYCLE.YEARLY]: 28788,
                [CYCLE.TWO_YEARS]: 47976,
            },
            addons: [],
        });
    });

    it('should return plan name and number of users - VPN Essentials', () => {
        expect(
            getUsersAndAddons(
                {
                    [PLANS.VPN_PRO]: 1,
                },
                {
                    [PLANS.VPN_PRO]: PLANS_MAP[PLANS.VPN_PRO],
                    [ADDON_NAMES.MEMBER_VPN_PRO]: PLANS_MAP[ADDON_NAMES.MEMBER_VPN_PRO],
                }
            )
        ).toEqual({
            planName: PLANS.VPN_PRO,
            planTitle: 'VPN Essentials',
            // VPN Essentials has 2 users by default
            users: 2,
            viewUsers: 2,
            usersPricing: {
                [CYCLE.MONTHLY]: 899,
                [CYCLE.YEARLY]: 8388,
                [CYCLE.TWO_YEARS]: 14376,
            },
            addons: [],
        });
    });

    it('should return plan name and number of users - VPN Essentials with addons', () => {
        expect(
            getUsersAndAddons(
                {
                    [PLANS.VPN_PRO]: 1,
                    [ADDON_NAMES.MEMBER_VPN_PRO]: 4,
                },
                {
                    [PLANS.VPN_PRO]: PLANS_MAP[PLANS.VPN_PRO],
                    [ADDON_NAMES.MEMBER_VPN_PRO]: PLANS_MAP[ADDON_NAMES.MEMBER_VPN_PRO],
                }
            )
        ).toEqual({
            planName: PLANS.VPN_PRO,
            planTitle: 'VPN Essentials',
            // VPN Essentials has 2 users by default + 4 addons selected by user
            users: 6,
            viewUsers: 6,
            usersPricing: {
                [CYCLE.MONTHLY]: 899,
                [CYCLE.YEARLY]: 8388,
                [CYCLE.TWO_YEARS]: 14376,
            },
            addons: [],
        });
    });

    it('should return plan name and number of users - VPN Professional', () => {
        expect(
            getUsersAndAddons(
                {
                    [PLANS.VPN_BUSINESS]: 1,
                },
                {
                    [PLANS.VPN_BUSINESS]: PLANS_MAP[PLANS.VPN_BUSINESS],
                    [ADDON_NAMES.MEMBER_VPN_BUSINESS]: PLANS_MAP[ADDON_NAMES.MEMBER_VPN_BUSINESS],
                    [ADDON_NAMES.IP_VPN_BUSINESS]: PLANS_MAP[ADDON_NAMES.IP_VPN_BUSINESS],
                }
            )
        ).toEqual({
            planName: PLANS.VPN_BUSINESS,
            planTitle: 'VPN Professional',
            // VPN Professional has 2 users by default
            users: 2,
            viewUsers: 2,
            usersPricing: {
                [CYCLE.MONTHLY]: 1199,
                [CYCLE.YEARLY]: 11988,
                [CYCLE.TWO_YEARS]: 21576,
            },
            addons: [
                // Yes, there must be addon even though the user didn't specify them. Because for price calculation
                // purposes we must take into account the fact that VPN Professional has 2 members + 1 server by default
                {
                    name: ADDON_NAMES.IP_VPN_BUSINESS,
                    title: '1 dedicated VPN server',
                    quantity: 1,
                    pricing: { 1: 4999, 12: 47988, 24: 86376 },
                },
            ],
        });
    });

    it('should return plan name and number of users - VPN Professional with users', () => {
        expect(
            getUsersAndAddons(
                {
                    [PLANS.VPN_BUSINESS]: 1,
                    [ADDON_NAMES.MEMBER_VPN_BUSINESS]: 4,
                },
                {
                    [PLANS.VPN_BUSINESS]: PLANS_MAP[PLANS.VPN_BUSINESS],
                    [ADDON_NAMES.MEMBER_VPN_BUSINESS]: PLANS_MAP[ADDON_NAMES.MEMBER_VPN_BUSINESS],
                    [ADDON_NAMES.IP_VPN_BUSINESS]: PLANS_MAP[ADDON_NAMES.IP_VPN_BUSINESS],
                }
            )
        ).toEqual({
            planName: PLANS.VPN_BUSINESS,
            planTitle: 'VPN Professional',
            // VPN Professional has 2 users by default + 4 addons selected by user
            users: 6,
            viewUsers: 6,
            usersPricing: {
                [CYCLE.MONTHLY]: 1199,
                [CYCLE.YEARLY]: 11988,
                [CYCLE.TWO_YEARS]: 21576,
            },
            addons: [
                // Yes, there must be addon even though the user didn't specify them. Because for price calculation
                // purposes we must take into account the fact that VPN Professional has 2 members + 1 server by default
                {
                    name: ADDON_NAMES.IP_VPN_BUSINESS,
                    title: '1 dedicated VPN server',
                    quantity: 1,
                    pricing: { 1: 4999, 12: 47988, 24: 86376 },
                },
            ],
        });
    });

    it('should return plan name and number of users - VPN Professional with IPs', () => {
        expect(
            getUsersAndAddons(
                {
                    [PLANS.VPN_BUSINESS]: 1,
                    [ADDON_NAMES.IP_VPN_BUSINESS]: 4,
                },
                {
                    [PLANS.VPN_BUSINESS]: PLANS_MAP[PLANS.VPN_BUSINESS],
                    [ADDON_NAMES.MEMBER_VPN_BUSINESS]: PLANS_MAP[ADDON_NAMES.MEMBER_VPN_BUSINESS],
                    [ADDON_NAMES.IP_VPN_BUSINESS]: PLANS_MAP[ADDON_NAMES.IP_VPN_BUSINESS],
                }
            )
        ).toEqual({
            planName: PLANS.VPN_BUSINESS,
            planTitle: 'VPN Professional',
            // VPN Professional has 2 users by default
            users: 2,
            viewUsers: 2,
            usersPricing: {
                [CYCLE.MONTHLY]: 1199,
                [CYCLE.YEARLY]: 11988,
                [CYCLE.TWO_YEARS]: 21576,
            },
            addons: [
                {
                    // Yes, there must be 5 addons instead of 4 that were specified by user.
                    // See the comments in the other tests.
                    name: ADDON_NAMES.IP_VPN_BUSINESS,
                    quantity: 5,
                    pricing: { 1: 4999, 12: 47988, 24: 86376 },
                    title: '5 dedicated VPN servers',
                },
            ],
        });
    });

    it('should return plan name and number of users - VPN Professional with users and IPs', () => {
        expect(
            getUsersAndAddons(
                {
                    [PLANS.VPN_BUSINESS]: 1,
                    [ADDON_NAMES.MEMBER_VPN_BUSINESS]: 4,
                    [ADDON_NAMES.IP_VPN_BUSINESS]: 4,
                },
                {
                    [PLANS.VPN_BUSINESS]: PLANS_MAP[PLANS.VPN_BUSINESS],
                    [ADDON_NAMES.MEMBER_VPN_BUSINESS]: PLANS_MAP[ADDON_NAMES.MEMBER_VPN_BUSINESS],
                    [ADDON_NAMES.IP_VPN_BUSINESS]: PLANS_MAP[ADDON_NAMES.IP_VPN_BUSINESS],
                }
            )
        ).toEqual({
            planName: PLANS.VPN_BUSINESS,
            planTitle: 'VPN Professional',
            // VPN Professional has 2 users by default + 4 addons selected by user
            users: 6,
            viewUsers: 6,
            usersPricing: {
                [CYCLE.MONTHLY]: 1199,
                [CYCLE.YEARLY]: 11988,
                [CYCLE.TWO_YEARS]: 21576,
            },
            addons: [
                {
                    // Yes, there must be 5 addons instead of 4 that were specified by user.
                    // See the comments in the other tests.
                    name: ADDON_NAMES.IP_VPN_BUSINESS,
                    quantity: 5,
                    pricing: { 1: 4999, 12: 47988, 24: 86376 },
                    title: '5 dedicated VPN servers',
                },
            ],
        });
    });

    it('should return plan name and number of users - VPN and Pass Professional with users', () => {
        expect(
            getUsersAndAddons(
                {
                    [PLANS.VPN_PASS_BUNDLE_BUSINESS]: 1,
                    [ADDON_NAMES.MEMBER_VPN_PASS_BUNDLE_BUSINESS]: 4,
                },
                {
                    [PLANS.VPN_PASS_BUNDLE_BUSINESS]: PLANS_MAP[PLANS.VPN_PASS_BUNDLE_BUSINESS],
                    [ADDON_NAMES.MEMBER_VPN_PASS_BUNDLE_BUSINESS]:
                        PLANS_MAP[ADDON_NAMES.MEMBER_VPN_PASS_BUNDLE_BUSINESS],
                    [ADDON_NAMES.IP_VPN_PASS_BUNDLE_BUSINESS]: PLANS_MAP[ADDON_NAMES.IP_VPN_PASS_BUNDLE_BUSINESS],
                }
            )
        ).toEqual({
            planName: PLANS.VPN_PASS_BUNDLE_BUSINESS,
            planTitle: 'VPN and Pass Professional',
            // VPN and Pass Professional has 1 user by default + 4 addons selected by user
            users: 5,
            viewUsers: 5,
            usersPricing: {
                [CYCLE.MONTHLY]: 1299,
                [CYCLE.YEARLY]: 13188,
                [CYCLE.TWO_YEARS]: 0,
            },
            addons: [],
        });
    });
});

describe('getInformedOptimisticSubscriptionEstimation', () => {
    const baseRequestData = {
        Plans: { [PLANS.VPN2024]: 1 },
        Currency: 'USD' as const,
        Cycle: CYCLE.YEARLY,
    };

    const goodEstimation: SubscriptionEstimation = {
        Amount: 7188,
        AmountDue: 7188,
        CouponDiscount: 0,
        Cycle: CYCLE.YEARLY,
        Coupon: null,
        Currency: 'USD',
        SubscriptionMode: SubscriptionMode.Regular,
        BaseRenewAmount: null,
        RenewCycle: null,
        PeriodEnd: +addMonths(new Date(), CYCLE.YEARLY) / 1000,
        Taxes: [{ Name: 'VAT', Rate: 20, Amount: 1198 }],
        requestData: {
            ...baseRequestData,
            BillingAddress: {
                CountryCode: 'US',
                State: 'CA',
                ZipCode: '94105',
            },
        },
    };

    const erroredEstimation: SubscriptionEstimation = {
        Amount: 0,
        AmountDue: 0,
        CouponDiscount: 0,
        Cycle: CYCLE.YEARLY,
        Coupon: null,
        Currency: 'USD',
        SubscriptionMode: SubscriptionMode.Regular,
        BaseRenewAmount: null,
        RenewCycle: null,
        PeriodEnd: +addMonths(new Date(), CYCLE.YEARLY) / 1000,
        error: new WrongBillingAddressError({ ZipCode: 'invalid' }),
        requestData: {
            ...baseRequestData,
            BillingAddress: {
                CountryCode: 'US',
                State: 'CA',
                ZipCode: '00000',
            },
        },
    };

    it('should merge good pricing with error when core params match', () => {
        const result = getInformedOptimisticSubscriptionEstimation(erroredEstimation, goodEstimation);

        expect(result.Amount).toBe(7188);
        expect(result.AmountDue).toBe(7188);
        expect(result.optimistic).toBe(true);
        expect(result.error).toBeInstanceOf(WrongBillingAddressError);
        expect(result.requestData).toBe(erroredEstimation.requestData);
        expect(result.Taxes).toEqual([]);
    });

    it('should preserve coupon data from the good estimation', () => {
        const goodWithCoupon: SubscriptionEstimation = {
            ...goodEstimation,
            CouponDiscount: -1000,
            Coupon: { Code: 'SAVE10', Description: '', MaximumRedemptionsPerUser: null },
        };

        const result = getInformedOptimisticSubscriptionEstimation(erroredEstimation, goodWithCoupon);

        expect(result.CouponDiscount).toBe(-1000);
        expect(result.Coupon?.Code).toBe('SAVE10');
        expect(result.optimistic).toBe(true);
        expect(result.error).toBeInstanceOf(WrongBillingAddressError);
    });

    it('should return errored estimation as-is when plans differ', () => {
        const erroredWithDifferentPlan: SubscriptionEstimation = {
            ...erroredEstimation,
            requestData: {
                ...erroredEstimation.requestData,
                Plans: { [PLANS.VISIONARY]: 1 },
            },
        };

        const result = getInformedOptimisticSubscriptionEstimation(erroredWithDifferentPlan, goodEstimation);

        expect(result).toBe(erroredWithDifferentPlan);
    });

    it('should return errored estimation as-is when cycle differs', () => {
        const erroredWithDifferentCycle: SubscriptionEstimation = {
            ...erroredEstimation,
            requestData: {
                ...erroredEstimation.requestData,
                Cycle: CYCLE.MONTHLY,
            },
        };

        const result = getInformedOptimisticSubscriptionEstimation(erroredWithDifferentCycle, goodEstimation);

        expect(result).toBe(erroredWithDifferentCycle);
    });

    it('should return errored estimation as-is when currency differs', () => {
        const erroredWithDifferentCurrency: SubscriptionEstimation = {
            ...erroredEstimation,
            requestData: {
                ...erroredEstimation.requestData,
                Currency: 'EUR',
            },
        };

        const result = getInformedOptimisticSubscriptionEstimation(erroredWithDifferentCurrency, goodEstimation);

        expect(result).toBe(erroredWithDifferentCurrency);
    });

    it('should merge when only billing address differs', () => {
        const erroredWithDifferentAddress: SubscriptionEstimation = {
            ...erroredEstimation,
            error: new WrongBillingAddressError({ ZipCode: 'invalid' }),
            requestData: {
                ...baseRequestData,
                BillingAddress: {
                    CountryCode: 'DE',
                    State: 'Berlin',
                    ZipCode: 'XXXXX',
                },
            },
        };

        const result = getInformedOptimisticSubscriptionEstimation(erroredWithDifferentAddress, goodEstimation);

        expect(result.Amount).toBe(7188);
        expect(result.optimistic).toBe(true);
        expect(result.error).toBeInstanceOf(WrongBillingAddressError);
        expect(result.requestData.BillingAddress?.CountryCode).toBe('DE');
    });

    it('should merge when coupon codes match between both estimations', () => {
        const couponRequestData = {
            ...baseRequestData,
            CouponCode: 'SAVE10',
        };

        const goodWithCoupon: SubscriptionEstimation = {
            ...goodEstimation,
            CouponDiscount: -1000,
            requestData: {
                ...couponRequestData,
                BillingAddress: { CountryCode: 'US', State: 'CA', ZipCode: '94105' },
            },
        };

        const erroredWithCoupon: SubscriptionEstimation = {
            ...erroredEstimation,
            requestData: {
                ...couponRequestData,
                BillingAddress: { CountryCode: 'US', State: 'CA', ZipCode: '00000' },
            },
        };

        const result = getInformedOptimisticSubscriptionEstimation(erroredWithCoupon, goodWithCoupon);

        expect(result.CouponDiscount).toBe(-1000);
        expect(result.optimistic).toBe(true);
    });

    it('should return errored estimation when coupon codes differ', () => {
        const goodWithCoupon: SubscriptionEstimation = {
            ...goodEstimation,
            requestData: {
                ...baseRequestData,
                CouponCode: 'SAVE10',
            },
        };

        const erroredNoCoupon: SubscriptionEstimation = {
            ...erroredEstimation,
            requestData: {
                ...baseRequestData,
            },
        };

        const result = getInformedOptimisticSubscriptionEstimation(erroredNoCoupon, goodWithCoupon);

        expect(result).toBe(erroredNoCoupon);
    });

    it('should preserve good pricing when errored estimation adds an invalid coupon to an already-subscribed plan', () => {
        const goodEstimationNoCoupon: SubscriptionEstimation = {
            ...goodEstimation,
            AmountDue: 0, // already-subscribed, nothing to pay
            requestData: {
                ...baseRequestData,
                // No CouponCode, no Codes — this is the "forbidden" check result
            },
        };

        const erroredWithCoupon: SubscriptionEstimation = {
            ...erroredEstimation,
            AmountDue: 7188, // optimistic fallback computed full plan price (wrong)
            error: new InvalidCouponError(),
            requestData: {
                ...baseRequestData,
                CouponCode: 'INVALID_COUPON',
                Codes: ['INVALID_COUPON'],
            },
        };

        const result = getInformedOptimisticSubscriptionEstimation(erroredWithCoupon, goodEstimationNoCoupon);

        // Should preserve the good estimation's pricing (AmountDue: 0), not the optimistic full price
        expect(result.AmountDue).toBe(0);
        expect(result.optimistic).toBe(true);
        expect(result.error).toBeDefined();
    });

    it('should clear Taxes from the good estimation in the merged result', () => {
        const goodWithTaxes: SubscriptionEstimation = {
            ...goodEstimation,
            Taxes: [
                { Name: 'VAT', Rate: 20, Amount: 1198 },
                { Name: 'State Tax', Rate: 8.5, Amount: 510 },
            ],
        };

        const result = getInformedOptimisticSubscriptionEstimation(erroredEstimation, goodWithTaxes);

        expect(result.Taxes).toEqual([]);
    });
});

describe('getCheckoutUi couponDiscountBreakdown', () => {
    const baseCheckResult: SubscriptionEstimation = {
        Amount: 23976,
        AmountDue: 17376,
        Cycle: CYCLE.YEARLY,
        CouponDiscount: -6600,
        Coupon: { Code: 'TEST_BUNDLE_DISCOUNT', Description: '', MaximumRedemptionsPerUser: null },
        Currency: 'EUR',
        SubscriptionMode: SubscriptionMode.Regular,
        BaseRenewAmount: null,
        RenewCycle: null,
        PeriodEnd: +addMonths(new Date(), CYCLE.YEARLY) / 1000,
        requestData: {
            Plans: { [PLANS.BUNDLE]: 1, [ADDON_NAMES.LUMO_BUNDLE]: 1 },
            Currency: 'EUR',
            Cycle: CYCLE.YEARLY,
        },
    };

    const withBreakdown = (CouponDiscountBreakdown: CouponDiscountBreakdownBE) =>
        getCheckoutUi({
            planIDs: { [PLANS.BUNDLE]: 1, [ADDON_NAMES.LUMO_BUNDLE]: 1 },
            plansMap: getTestPlansMap('EUR'),
            checkResult: { ...baseCheckResult, CouponDiscountBreakdown },
        });

    it('is undefined when no breakdown is present', () => {
        expect(
            getCheckoutUi({
                planIDs: { [PLANS.BUNDLE]: 1, [ADDON_NAMES.LUMO_BUNDLE]: 1 },
                plansMap: getTestPlansMap('EUR'),
                checkResult: baseCheckResult,
            }).couponDiscountBreakdown
        ).toBeUndefined();
    });

    it('is undefined for an empty breakdown', () => {
        expect(withBreakdown([]).couponDiscountBreakdown).toBeUndefined();
    });

    it('does not alter any other field when a breakdown is present', () => {
        // `checkResult` differs (one carries the breakdown), so compare every other field.
        const omitBreakdownAndCheckResult = ({
            couponDiscountBreakdown,
            checkResult,
            ...rest
        }: ReturnType<typeof getCheckoutUi>) => rest;

        const withoutBreakdown = getCheckoutUi({
            planIDs: { [PLANS.BUNDLE]: 1, [ADDON_NAMES.LUMO_BUNDLE]: 1 },
            plansMap: getTestPlansMap('EUR'),
            checkResult: baseCheckResult,
        });
        const withBreakdownPresent = withBreakdown([
            { Name: PLANS.BUNDLE, Amount: -4200 },
            { Name: ADDON_NAMES.LUMO_BUNDLE, Amount: -2400 },
        ]);

        expect(omitBreakdownAndCheckResult(withBreakdownPresent)).toEqual(
            omitBreakdownAndCheckResult(withoutBreakdown)
        );
    });
});

describe('getCouponDiscountBreakdownInfo', () => {
    const planIDs: PlanIDs = { [PLANS.BUNDLE]: 1, [ADDON_NAMES.LUMO_BUNDLE]: 1 };

    const baseCheckResult: SubscriptionEstimation = {
        Amount: 23976,
        AmountDue: 17376,
        Cycle: CYCLE.YEARLY,
        CouponDiscount: -6600,
        Coupon: { Code: 'TEST_BUNDLE_DISCOUNT', Description: '', MaximumRedemptionsPerUser: null },
        Currency: 'EUR',
        SubscriptionMode: SubscriptionMode.Regular,
        BaseRenewAmount: null,
        RenewCycle: null,
        PeriodEnd: +addMonths(new Date(), CYCLE.YEARLY) / 1000,
        requestData: {
            Plans: planIDs,
            Currency: 'EUR',
            Cycle: CYCLE.YEARLY,
        },
    };

    const callWith = ({
        CouponDiscountBreakdown,
        CouponDiscount = baseCheckResult.CouponDiscount,
        cycle = CYCLE.YEARLY,
        planName = PLANS.BUNDLE,
    }: {
        CouponDiscountBreakdown: CouponDiscountBreakdownBE;
        CouponDiscount?: number;
        cycle?: CYCLE;
        planName?: PLANS | null;
    }) =>
        getCouponDiscountBreakdownInfo({
            checkResult: {
                ...baseCheckResult,
                CouponDiscount,
                CouponDiscountBreakdown,
            },
            planName,
            cycle,
        });

    it('returns undefined when no breakdown is present', () => {
        expect(
            getCouponDiscountBreakdownInfo({
                checkResult: baseCheckResult,
                planName: PLANS.BUNDLE,
                cycle: CYCLE.YEARLY,
            })
        ).toBeUndefined();
    });

    it('returns undefined for an empty breakdown', () => {
        expect(callWith({ CouponDiscountBreakdown: [] })).toBeUndefined();
    });

    it('computes per-cycle and per-month discounts for the base plan and addons', () => {
        const result = callWith({
            CouponDiscountBreakdown: [
                { Name: PLANS.BUNDLE, Amount: -4200 },
                { Name: ADDON_NAMES.LUMO_BUNDLE, Amount: -2400 },
            ],
        });

        expect(result).toEqual({
            basePlanPerCycleDiscount: -4200,
            basePlanPerMonthDiscount: -350,
            perAddonPerCycleDiscount: { [ADDON_NAMES.LUMO_BUNDLE]: -2400 },
            perAddonPerMonthDiscount: { [ADDON_NAMES.LUMO_BUNDLE]: -200 },
        });
    });

    it('accumulates multiple breakdown entries that share the same name', () => {
        const result = callWith({
            CouponDiscountBreakdown: [
                { Name: PLANS.BUNDLE, Amount: -3000 },
                { Name: PLANS.BUNDLE, Amount: -1200 },
                { Name: ADDON_NAMES.LUMO_BUNDLE, Amount: -1500 },
                { Name: ADDON_NAMES.LUMO_BUNDLE, Amount: -900 },
            ],
        });

        expect(result).toEqual({
            basePlanPerCycleDiscount: -4200,
            basePlanPerMonthDiscount: -350,
            perAddonPerCycleDiscount: { [ADDON_NAMES.LUMO_BUNDLE]: -2400 },
            perAddonPerMonthDiscount: { [ADDON_NAMES.LUMO_BUNDLE]: -200 },
        });
    });

    it('treats every line as an addon when none matches the base plan name', () => {
        const result = callWith({
            planName: null,
            CouponDiscountBreakdown: [
                { Name: PLANS.BUNDLE, Amount: -4200 },
                { Name: ADDON_NAMES.LUMO_BUNDLE, Amount: -2400 },
            ],
        });

        expect(result).toEqual({
            basePlanPerCycleDiscount: 0,
            basePlanPerMonthDiscount: 0,
            perAddonPerCycleDiscount: { [PLANS.BUNDLE]: -4200, [ADDON_NAMES.LUMO_BUNDLE]: -2400 },
            perAddonPerMonthDiscount: { [PLANS.BUNDLE]: -350, [ADDON_NAMES.LUMO_BUNDLE]: -200 },
        });
    });
});

describe('getAddonTitleWithQuantity()', () => {
    const b2bPlanIDs = { [PLANS.BUNDLE_PRO]: 1 };
    const b2cPlanIDs = { [PLANS.BUNDLE]: 1 };

    describe('B2B titles', () => {
        it('member', () => {
            expect(getAddonTitleWithQuantity(ADDON_NAMES.MEMBER_BUNDLE_PRO, 3, b2bPlanIDs)).toBe('3 users');
        });
        it('domain', () => {
            expect(getAddonTitleWithQuantity(ADDON_NAMES.DOMAIN_BUNDLE_PRO, 2, b2bPlanIDs)).toBe(
                '2 additional custom domains'
            );
        });
        it('IP', () => {
            expect(getAddonTitleWithQuantity(ADDON_NAMES.IP_BUNDLE_PRO, 1, b2bPlanIDs)).toBe('1 dedicated VPN server');
        });
        it('scribe', () => {
            expect(getAddonTitleWithQuantity(ADDON_NAMES.MEMBER_SCRIBE_BUNDLE_PRO, 5, b2bPlanIDs)).toBe(
                '5 writing assistant seats'
            );
        });
        it('scribe with ScribeToLumo on', () => {
            expect(
                getAddonTitleWithQuantity(ADDON_NAMES.MEMBER_SCRIBE_BUNDLE_PRO, 5, b2bPlanIDs, { scribeToLumo: true })
            ).toBe('5 Lumo writing assistant seats');
        });
        it('scribe with ScribeToLumo on (singular)', () => {
            expect(
                getAddonTitleWithQuantity(ADDON_NAMES.MEMBER_SCRIBE_BUNDLE_PRO, 1, b2bPlanIDs, { scribeToLumo: true })
            ).toBe('1 Lumo writing assistant seat');
        });
    });

    describe('B2C titles', () => {
        it('member (singular)', () => {
            expect(getAddonTitleWithQuantity(ADDON_NAMES.MEMBER_BUNDLE_PRO, 1, b2cPlanIDs)).toBe('1 user');
        });
        it('member (plural)', () => {
            expect(getAddonTitleWithQuantity(ADDON_NAMES.MEMBER_BUNDLE_PRO, 3, b2cPlanIDs)).toBe('3 users');
        });
        it('domain', () => {
            expect(getAddonTitleWithQuantity(ADDON_NAMES.DOMAIN_BUNDLE_PRO, 2, b2cPlanIDs)).toBe(
                '2 additional custom domains'
            );
        });
        it('IP', () => {
            expect(getAddonTitleWithQuantity(ADDON_NAMES.IP_BUNDLE_PRO, 1, b2cPlanIDs)).toBe('1 dedicated VPN server');
        });
        it('scribe', () => {
            // B2C scribe checkout title intentionally ignores quantity
            expect(getAddonTitleWithQuantity(ADDON_NAMES.MEMBER_SCRIBE_BUNDLE_PRO, 5, b2cPlanIDs)).toBe(
                'Writing assistant'
            );
        });
        it('scribe with ScribeToLumo on', () => {
            expect(
                getAddonTitleWithQuantity(ADDON_NAMES.MEMBER_SCRIBE_BUNDLE_PRO, 5, b2cPlanIDs, { scribeToLumo: true })
            ).toBe('Lumo writing assistant');
        });
    });
});

describe('getAddonTitleByType()', () => {
    it('member B2C', () => {
        expect(getAddonTitleByType(ADDON_PREFIXES.MEMBER, true)).toBe('Users');
    });
    it('member B2B', () => {
        expect(getAddonTitleByType(ADDON_PREFIXES.MEMBER, false)).toBe('Users');
    });
    it('domain B2C', () => {
        expect(getAddonTitleByType(ADDON_PREFIXES.DOMAIN, true)).toBe('Domains');
    });
    it('IP long form (default)', () => {
        expect(getAddonTitleByType(ADDON_PREFIXES.IP, true)).toBe('Dedicated VPN servers');
    });
    it('IP short form', () => {
        expect(getAddonTitleByType(ADDON_PREFIXES.IP, true, { short: true })).toBe('Servers');
    });
    it('scribe B2C', () => {
        expect(getAddonTitleByType(ADDON_PREFIXES.SCRIBE, true)).toBe('Writing assistant');
    });
    it('scribe B2B', () => {
        expect(getAddonTitleByType(ADDON_PREFIXES.SCRIBE, false)).toBe('Writing assistant seats');
    });
    it('scribe B2C with ScribeToLumo on', () => {
        expect(getAddonTitleByType(ADDON_PREFIXES.SCRIBE, true, { scribeToLumo: true })).toBe('Lumo writing assistant');
    });
    it('scribe B2B with ScribeToLumo on', () => {
        expect(getAddonTitleByType(ADDON_PREFIXES.SCRIBE, false, { scribeToLumo: true })).toBe(
            'Lumo writing assistant seats'
        );
    });
});

describe('getAddonDisplayOrder()', () => {
    it('renders member before domain before IP before meet before scribe before lumo', () => {
        const order = [
            ADDON_PREFIXES.MEMBER,
            ADDON_PREFIXES.DOMAIN,
            ADDON_PREFIXES.IP,
            ADDON_PREFIXES.MEET,
            ADDON_PREFIXES.SCRIBE,
            ADDON_PREFIXES.LUMO,
        ];
        for (let i = 0; i < order.length - 1; i++) {
            expect(getAddonDisplayOrder(order[i])).toBeLessThan(getAddonDisplayOrder(order[i + 1]));
        }
    });

    it('returns Infinity for null', () => {
        expect(getAddonDisplayOrder(null)).toBe(Infinity);
    });

    it('returns Infinity for undefined', () => {
        expect(getAddonDisplayOrder(undefined)).toBe(Infinity);
    });
});

describe('getAddonTrialLimit()', () => {
    it('returns TRIAL_MAX_USERS for member', () => {
        expect(getAddonTrialLimit(ADDON_PREFIXES.MEMBER)).toBe(TRIAL_MAX_USERS);
    });
    it('returns TRIAL_MAX_EXTRA_CUSTOM_DOMAINS for domain', () => {
        expect(getAddonTrialLimit(ADDON_PREFIXES.DOMAIN)).toBe(TRIAL_MAX_EXTRA_CUSTOM_DOMAINS);
    });
    it('returns TRIAL_MAX_DEDICATED_IPS for IP', () => {
        expect(getAddonTrialLimit(ADDON_PREFIXES.IP)).toBe(TRIAL_MAX_DEDICATED_IPS);
    });
    it('returns TRIAL_MAX_SCRIBE_SEATS for scribe', () => {
        expect(getAddonTrialLimit(ADDON_PREFIXES.SCRIBE)).toBe(TRIAL_MAX_SCRIBE_SEATS);
    });
    it('returns TRIAL_MAX_LUMO_SEATS for lumo', () => {
        expect(getAddonTrialLimit(ADDON_PREFIXES.LUMO)).toBe(TRIAL_MAX_LUMO_SEATS);
    });
    it('returns TRIAL_MAX_MEET_SEATS for meet', () => {
        expect(getAddonTrialLimit(ADDON_PREFIXES.MEET)).toBe(TRIAL_MAX_MEET_SEATS);
    });
    it('returns 0 for null', () => {
        expect(getAddonTrialLimit(null)).toBe(0);
    });
    it('returns 0 for undefined', () => {
        expect(getAddonTrialLimit(undefined)).toBe(0);
    });
});

const getPool = (config: { featureLimit: unknown }) =>
    (config.featureLimit as { pool?: { group: string; preferred?: boolean } }).pool;

describe('addon config seat-pool preference', () => {
    it('lumo is the preferred type in the ai pool', () => {
        expect(getPool(LUMO_ADDON_CONFIG)).toEqual({ group: 'ai', preferred: true });
    });
    it('scribe shares the ai pool but is not preferred', () => {
        expect(getPool(SCRIBE_ADDON_CONFIG)?.group).toBe('ai');
        expect(getPool(SCRIBE_ADDON_CONFIG)?.preferred).toBeFalsy();
    });
    it('member config has no seat pool', () => {
        expect(getPool(MEMBER_ADDON_CONFIG)).toBeUndefined();
    });
    it('meet config has no seat pool', () => {
        expect(getPool(MEET_ADDON_CONFIG)).toBeUndefined();
    });
});

describe('getCheckoutUi offer', () => {
    const demoOffer = { Name: 'demo', Description: 'Demo offer' };
    const regularPricing = { [CYCLE.MONTHLY]: 2079, [CYCLE.YEARLY]: 19188 };
    const offerPricing = { [CYCLE.MONTHLY]: 819, [CYCLE.YEARLY]: 10000 };

    const planLoadedWithOffer = getPlan({
        Name: PLANS.BUNDLE,
        Title: 'Proton Unlimited',
        MaxMembers: 1,
        Pricing: offerPricing as Plan['Pricing'],
        DefaultPricing: regularPricing as Plan['Pricing'],
        Offers: { [CYCLE.MONTHLY]: demoOffer, [CYCLE.YEARLY]: demoOffer },
    });
    const planLoadedWithoutOffer = getPlan({
        ...planLoadedWithOffer,
        Pricing: regularPricing as Plan['Pricing'],
        Offers: {},
    });

    const checkResult: SubscriptionEstimation = {
        Amount: 2079,
        AmountDue: 819,
        Cycle: CYCLE.MONTHLY,
        Coupon: null,
        OfferName: 'demo',
        OfferDescription: 'Demo offer',
        OfferDiscount: [{ Name: PLANS.BUNDLE, Amount: -1260 }],
        Currency: 'AUD',
        SubscriptionMode: SubscriptionMode.Regular,
        BaseRenewAmount: null,
        RenewCycle: null,
        PeriodEnd: +addMonths(new Date(), CYCLE.MONTHLY) / 1000,
        requestData: { Plans: { [PLANS.BUNDLE]: 1 }, Currency: 'AUD', Cycle: CYCLE.MONTHLY },
    };

    const getOfferCheckoutUi = (plan: Plan, overrides: Partial<SubscriptionEstimation> = {}) =>
        getCheckoutUi({
            planIDs: { [PLANS.BUNDLE]: 1 },
            plansMap: { [PLANS.BUNDLE]: plan },
            checkResult: { ...checkResult, ...overrides },
        });

    it.each([
        ['plans loaded with the offer', planLoadedWithOffer],
        ['plans loaded without the offer', planLoadedWithoutOffer],
    ])('takes the offer off the regular price, with %s', (_, plan) => {
        const result = getOfferCheckoutUi(plan);

        expect(result.regularAmountPerCycle).toBe(2079);
        expect(result.membersPerMonth).toBe(2079);
        expect(result.withoutDiscountPerCycle).toBe(2079);
        expect(result.withDiscountPerCycle).toBe(819);
        expect(result.withDiscountMembersPerMonth).toBe(819);
        expect(result.withDiscountOneMemberPerMonth).toBe(819);
        expect(result.discountPercent).toBe(61);
    });

    it('keeps the offer apart from the coupon', () => {
        const result = getOfferCheckoutUi(planLoadedWithoutOffer);

        expect(result.offerDiscount).toBe(-1260);
        expect(result.offerDiscountBreakdown?.basePlanPerCycleDiscount).toBe(-1260);
        expect(result.couponDiscount).toBeUndefined();
        expect(result.couponDiscountBreakdown).toBeUndefined();
    });

    it('charges the regular price when the plans carry an offer that the check did not apply', () => {
        const result = getOfferCheckoutUi(planLoadedWithOffer, {
            AmountDue: 2079,
            OfferName: null,
            OfferDescription: null,
            OfferDiscount: [{ Name: PLANS.BUNDLE, Amount: 0 }],
        });

        expect(result.offerDiscount).toBeUndefined();
        expect(result.membersPerMonth).toBe(2079);
        expect(result.withDiscountPerCycle).toBe(2079);
        expect(result.withDiscountMembersPerMonth).toBe(2079);
        expect(result.discountPercent).toBe(0);
    });

    it.each([
        ['the regular price', 19188],
        ['the offer price', 10000],
    ])('takes the renewal price from the backend, here %s', (_, BaseRenewAmount) => {
        const result = getOfferCheckoutUi(planLoadedWithOffer, {
            Cycle: CYCLE.TWO_YEARS,
            Amount: 30696,
            AmountDue: 20000,
            OfferDiscount: [{ Name: PLANS.BUNDLE, Amount: -10696 }],
            RenewCycle: CYCLE.YEARLY,
            BaseRenewAmount,
        });

        expect(result.renewPrice).toBe(BaseRenewAmount);
        expect(result.renewPriceOverriden).toBe(true);
        expect(result.renewCycle).toBe(CYCLE.YEARLY);
    });

    it('falls back to the regular price for the renewal when the backend sends no renewal amount', () => {
        const result = getOfferCheckoutUi(planLoadedWithOffer, {
            Cycle: CYCLE.YEARLY,
            Amount: 19188,
            AmountDue: 10000,
            OfferDiscount: [{ Name: PLANS.BUNDLE, Amount: -9188 }],
        });

        expect(result.withDiscountPerCycle).toBe(10000);
        expect(result.renewPrice).toBe(19188);
    });

    describe('estimate built on the frontend', () => {
        const getEstimate = (plan: Plan, cycle: CYCLE = CYCLE.MONTHLY) =>
            getOptimisticCheckResult({
                planIDs: { [PLANS.BUNDLE]: 1 },
                plansMap: { [PLANS.BUNDLE]: plan },
                cycle,
                currency: 'AUD',
            });

        it.each([
            [CYCLE.MONTHLY, 2079, -1260, 819],
            [CYCLE.YEARLY, 19188, -9188, 10000],
        ])('prices plans loaded with an offer like the check, %i months', (cycle, amount, discount, amountDue) => {
            expect(getEstimate(planLoadedWithOffer, cycle)).toMatchObject({
                Amount: amount,
                AmountDue: amountDue,
                OfferName: 'demo',
                OfferDescription: 'Demo offer',
                OfferDiscount: [{ Name: PLANS.BUNDLE, Amount: discount }],
                optimistic: true,
            });
        });

        it('gives the same checkout as the check it estimates', () => {
            const fromEstimate = getOfferCheckoutUi(planLoadedWithOffer, getEstimate(planLoadedWithOffer));
            const fromCheck = getOfferCheckoutUi(planLoadedWithOffer);

            expect(fromEstimate.withDiscountPerCycle).toBe(fromCheck.withDiscountPerCycle);
            expect(fromEstimate.withDiscountMembersPerMonth).toBe(fromCheck.withDiscountMembersPerMonth);
            expect(fromEstimate.discountPercent).toBe(fromCheck.discountPercent);
        });

        it('lists a zero discount for an addon outside the offer', () => {
            const lumo = getAddon({
                Name: ADDON_NAMES.LUMO_BUNDLE,
                Pricing: { [CYCLE.MONTHLY]: 3999, [CYCLE.YEARLY]: 38388 } as Plan['Pricing'],
                Offers: {},
            });

            expect(
                getOptimisticCheckResult({
                    planIDs: { [PLANS.BUNDLE]: 1, [ADDON_NAMES.LUMO_BUNDLE]: 1 },
                    plansMap: { [PLANS.BUNDLE]: planLoadedWithOffer, [ADDON_NAMES.LUMO_BUNDLE]: lumo },
                    cycle: CYCLE.YEARLY,
                    currency: 'AUD',
                })
            ).toMatchObject({
                Amount: 57576,
                AmountDue: 48388,
                OfferDiscount: [
                    { Name: PLANS.BUNDLE, Amount: -9188 },
                    { Name: ADDON_NAMES.LUMO_BUNDLE, Amount: 0 },
                ],
            });
        });

        it('adds no offer for a cycle the offer does not cover', () => {
            const yearlyOfferOnly = getPlan({
                ...planLoadedWithOffer,
                Pricing: { [CYCLE.MONTHLY]: 2079, [CYCLE.YEARLY]: 10000 } as Plan['Pricing'],
                Offers: { [CYCLE.YEARLY]: demoOffer },
            });
            const estimate = getEstimate(yearlyOfferOnly);

            expect(estimate).toMatchObject({ Amount: 2079, AmountDue: 2079 });
            expect(estimate).not.toHaveProperty('OfferDiscount');
            expect(estimate).not.toHaveProperty('OfferName');
        });

        it('stays unchanged for plans loaded without the offer', () => {
            const estimate = getEstimate(planLoadedWithoutOffer);

            expect(estimate).toMatchObject({ Amount: 2079, AmountDue: 2079 });
            expect(estimate).not.toHaveProperty('OfferDiscount');
            expect(estimate).not.toHaveProperty('OfferName');
        });
    });

    it('splits the offer between the users and the other addons', () => {
        const yearly = (amount: number) => ({ [CYCLE.YEARLY]: amount }) as Plan['Pricing'];
        const result = getCheckoutUi({
            planIDs: {
                [PLANS.BUNDLE_PRO_2024]: 1,
                [ADDON_NAMES.MEMBER_BUNDLE_PRO_2024]: 2,
                [ADDON_NAMES.DOMAIN_BUNDLE_PRO_2024]: 1,
            },
            plansMap: {
                [PLANS.BUNDLE_PRO_2024]: getPlan({
                    Name: PLANS.BUNDLE_PRO_2024,
                    MaxMembers: 1,
                    Pricing: yearly(13200),
                }),
                [ADDON_NAMES.MEMBER_BUNDLE_PRO_2024]: getAddon({
                    Name: ADDON_NAMES.MEMBER_BUNDLE_PRO_2024,
                    MaxMembers: 1,
                    Pricing: yearly(13200),
                }),
                [ADDON_NAMES.DOMAIN_BUNDLE_PRO_2024]: getAddon({
                    Name: ADDON_NAMES.DOMAIN_BUNDLE_PRO_2024,
                    MaxDomains: 1,
                    Pricing: yearly(1680),
                }),
            },
            checkResult: {
                ...checkResult,
                Cycle: CYCLE.YEARLY,
                Amount: 41280,
                AmountDue: 20640,
                OfferDiscount: [
                    { Name: PLANS.BUNDLE_PRO_2024, Amount: -6600 },
                    { Name: ADDON_NAMES.MEMBER_BUNDLE_PRO_2024, Amount: -13200 },
                    { Name: ADDON_NAMES.DOMAIN_BUNDLE_PRO_2024, Amount: -840 },
                ],
            },
        });

        expect(result.withDiscountPerCycle).toBe(20640);
        expect(result.withDiscountMembersPerMonth).toBe(1650);
        expect(result.withDiscountOneMemberPerMonth).toBe(550);
        expect(result.offerDiscountBreakdown?.perAddonPerCycleDiscount[ADDON_NAMES.DOMAIN_BUNDLE_PRO_2024]).toBe(-840);
    });
});

describe('getCheckoutPath', () => {
    it('moves the plan into the checkout path', () => {
        expect(getCheckoutPath({ plan: PLANS.MAIL, cycle: CYCLE.YEARLY, fixedPlan: true })).toBe(
            '/checkout/mail2022?fixedPlan=true&cycle=12'
        );
    });

    it('returns the checkout path without a plan', () => {
        expect(getCheckoutPath({ totalLumo: 1 })).toBe('/checkout?totalLumo=1');
    });

    it('returns the checkout path alone without params', () => {
        expect(getCheckoutPath({})).toBe('/checkout');
    });

    it('prefixes the app slug when an app is given', () => {
        expect(getCheckoutPath({ plan: PLANS.VPN2024 }, APPS.PROTONVPN_SETTINGS)).toBe('/vpn/checkout/vpn2024');
    });

    it('normalizes the params like getSubscriptionSearchParamsString', () => {
        expect(getCheckoutPath({ plan: PLANS.MAIL, billing: CYCLE.TWO_YEARS, type: 'offer' })).toBe(
            '/checkout/mail2022?fixedPlan=true&fixedCycle=true&cycle=24'
        );
    });
});
