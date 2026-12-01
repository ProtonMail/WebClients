import { addWeeks, subDays } from 'date-fns';

import { ADDON_NAMES, CYCLE, PLANS } from '@proton/shared/lib/payments/constants';
import type { Plan, SubscriptionPlan } from '@proton/shared/lib/payments/plan/interface';
import { SubscriptionPlatform } from '@proton/shared/lib/payments/subscription/constants';
import type { Subscription } from '@proton/shared/lib/payments/subscription/interface';

import {
    allCycles,
    customCycles,
    getNormalCycleFromCustomCycle,
    getPlanIDs,
    hasSomeAddonOrPlan,
    hasTrialExpiredLessThan4Weeks,
    isCancellableOnlyViaSupport,
    isManagedExternally,
    isTrial,
    isTrialExpired,
    regularCycles,
    willTrialExpireInLessThan1Week,
} from '../core/subscription/helpers';
import { buildSubscription } from '../testing/buildSubscription';

let subscription: Subscription;
let defaultPlan: SubscriptionPlan;

beforeEach(() => {
    subscription = buildSubscription();

    defaultPlan = subscription.Plans[0];
});

describe('getPlanIDs', () => {
    it('should extract plans properly', () => {
        expect(
            getPlanIDs({
                ...subscription,
                Plans: [
                    { ...defaultPlan, Name: PLANS.BUNDLE_PRO, Quantity: 1 },
                    { ...defaultPlan, Name: PLANS.BUNDLE_PRO, Quantity: 1 },
                    { ...defaultPlan, Name: ADDON_NAMES.MEMBER_BUNDLE_PRO, Quantity: 3 },
                ],
            })
        ).toEqual({
            [PLANS.BUNDLE_PRO]: 2,
            [ADDON_NAMES.MEMBER_BUNDLE_PRO]: 3,
        });
    });
});

describe('isTrial', () => {
    it('should NOT be a trial - V4 (old way of checking trials)', () => {
        expect(isTrial({ ...subscription, CouponCode: 'REFERRAL' })).toBe(false);
    });

    it('should not be a trial - V4', () => {
        expect(isTrial({ ...subscription, CouponCode: 'PANDA' })).toBe(false);
    });

    it('should be a trial - V5', () => {
        expect(isTrial({ ...subscription, IsTrial: true })).toBe(true);
        expect(isTrial({ ...subscription, IsTrial: 1 as any })).toBe(true);
    });

    it('should not be a trial - V5', () => {
        expect(isTrial({ ...subscription, IsTrial: false })).toBe(false);
        expect(isTrial({ ...subscription, IsTrial: 0 as any })).toBe(false);
    });
});

describe('isTrialExpired', () => {
    it('should detect if subscription is no trial', () => {
        const ts = Math.round((new Date().getTime() - 1000) / 1000);
        expect(isTrialExpired({ ...subscription, IsTrial: false, PeriodEnd: ts })).toBe(false);
    });

    it('should detect expired subscription', () => {
        const ts = Math.round((new Date().getTime() - 1000) / 1000);
        expect(isTrialExpired({ ...subscription, IsTrial: true, PeriodEnd: ts })).toBe(true);
    });

    it('should detect non-expired subscription', () => {
        const ts = Math.round((new Date().getTime() + 1000) / 1000);
        expect(isTrialExpired({ ...subscription, IsTrial: true, PeriodEnd: ts })).toBe(false);
    });
});

describe('hasTrialExpiredLessThan4Weeks', () => {
    it('returns true if trial expired less than 4 weeks ago', () => {
        const ts = Math.round((subDays(new Date(), 27).getTime() - 1000) / 1000);
        expect(hasTrialExpiredLessThan4Weeks({ ...subscription, PeriodEnd: ts })).toBe(true);
    });

    it('should detect non-expired subscription', () => {
        // Add 2 weeks from now and convert Date to unix timestamp
        const ts = Math.round((subDays(new Date(), 28).getTime() - 1000) / 1000);
        expect(hasTrialExpiredLessThan4Weeks({ ...subscription, PeriodEnd: ts })).toBe(false);
    });
});

describe('willTrialExpireInLessThan1Week', () => {
    it('should detect close expiration', () => {
        const ts = Math.round((addWeeks(new Date(), 1).getTime() - 1000) / 1000);
        expect(willTrialExpireInLessThan1Week({ ...subscription, PeriodEnd: ts })).toBe(true);
    });

    it('should detect far expiration', () => {
        const ts = Math.round(addWeeks(new Date(), 2).getTime() / 1000);
        expect(willTrialExpireInLessThan1Week({ ...subscription, PeriodEnd: ts })).toBe(false);
    });
});

describe('isManagedExternally', () => {
    it('should return true if managed by Android', () => {
        const result = isManagedExternally({
            ID: 'id-123',
            InvoiceID: 'invoice-id-123',
            Cycle: CYCLE.MONTHLY,
            PeriodStart: 123,
            PeriodEnd: 777,
            CreateTime: 123,
            CouponCode: null,
            Currency: 'CHF',
            Amount: 1199,
            RenewAmount: 1199,
            Discount: 0,
            Plans: [],
            External: SubscriptionPlatform.Android,
        });

        expect(result).toEqual(true);
    });

    it('should return true if managed by Apple', () => {
        const result = isManagedExternally({
            ID: 'id-123',
            InvoiceID: 'invoice-id-123',
            Cycle: CYCLE.MONTHLY,
            PeriodStart: 123,
            PeriodEnd: 777,
            CreateTime: 123,
            CouponCode: null,
            Currency: 'CHF',
            Amount: 1199,
            RenewAmount: 1199,
            Discount: 0,
            Plans: [],
            External: SubscriptionPlatform.iOS,
        });

        expect(result).toEqual(true);
    });

    it('should return false if managed by us', () => {
        const result = isManagedExternally({
            ID: 'id-123',
            InvoiceID: 'invoice-id-123',
            Cycle: CYCLE.MONTHLY,
            PeriodStart: 123,
            PeriodEnd: 777,
            CreateTime: 123,
            CouponCode: null,
            Currency: 'CHF',
            Amount: 1199,
            RenewAmount: 1199,
            Discount: 0,
            Plans: [],
            External: SubscriptionPlatform.Default,
        });

        expect(result).toEqual(false);
    });
});

describe('hasSomeAddOn', () => {
    it('Should test a single add-on Name', () => {
        subscription = {
            ...subscription,
            Plans: [...subscription.Plans, { ...defaultPlan, Name: ADDON_NAMES.MEMBER_SCRIBE_BUNDLE_PRO, Quantity: 1 }],
        };

        const result = hasSomeAddonOrPlan(subscription, ADDON_NAMES.MEMBER_SCRIBE_BUNDLE_PRO);
        expect(result).toEqual(true);
    });

    it('Should test a list of add-on Name', () => {
        subscription = {
            ...subscription,
            Plans: [...subscription.Plans, { ...defaultPlan, Name: ADDON_NAMES.MEMBER_SCRIBE_BUNDLE_PRO, Quantity: 1 }],
        };

        const result = hasSomeAddonOrPlan(subscription, [
            ADDON_NAMES.MEMBER_SCRIBE_BUNDLE_PRO,
            ADDON_NAMES.MEMBER_DRIVE_BUSINESS,
        ]);
        expect(result).toEqual(true);
    });

    it('Should test a list of add-on Name with no match', () => {
        subscription = {
            ...subscription,
            Plans: [...subscription.Plans, { ...defaultPlan, Name: ADDON_NAMES.MEMBER_SCRIBE_BUNDLE_PRO, Quantity: 1 }],
        };

        const result = hasSomeAddonOrPlan(subscription, [
            ADDON_NAMES.MEMBER_DRIVE_BUSINESS,
            ADDON_NAMES.MEMBER_VPN_PRO,
        ]);
        expect(result).toEqual(false);
    });
});

describe('cycles', () => {
    it('should have all cycles', () => {
        expect(allCycles).toEqual([
            CYCLE.MONTHLY,
            CYCLE.THREE,
            CYCLE.SIX,
            CYCLE.YEARLY,
            CYCLE.FIFTEEN,
            CYCLE.EIGHTEEN,
            CYCLE.TWO_YEARS,
            CYCLE.THIRTY,
        ]);
    });

    it('should have regular cycles', () => {
        expect(regularCycles).toEqual([CYCLE.MONTHLY, CYCLE.YEARLY, CYCLE.TWO_YEARS]);
    });

    it('should have custom cycles', () => {
        expect(customCycles).toEqual([CYCLE.THREE, CYCLE.SIX, CYCLE.FIFTEEN, CYCLE.EIGHTEEN, CYCLE.THIRTY]);
    });

    it('should return normal cycle from custom cycle - undefined', () => {
        expect(getNormalCycleFromCustomCycle(undefined)).toEqual(undefined);
    });

    it('should return normal cycle from custom cycle - monthly', () => {
        expect(getNormalCycleFromCustomCycle(CYCLE.THREE)).toEqual(CYCLE.MONTHLY);
    });

    it('should return normal cycle from custom cycle - three', () => {
        expect(getNormalCycleFromCustomCycle(CYCLE.THREE)).toEqual(CYCLE.MONTHLY);
    });

    it('should return normal cycle from custom cycle - yearly', () => {
        expect(getNormalCycleFromCustomCycle(CYCLE.YEARLY)).toEqual(CYCLE.YEARLY);
    });

    it('should return normal cycle from custom cycle - fifteen', () => {
        expect(getNormalCycleFromCustomCycle(CYCLE.FIFTEEN)).toEqual(CYCLE.YEARLY);
    });

    it('should return normal cycle from custom cycle - eighteen', () => {
        expect(getNormalCycleFromCustomCycle(CYCLE.EIGHTEEN)).toEqual(CYCLE.YEARLY);
    });

    it('should return normal cycle from custom cycle - two years', () => {
        expect(getNormalCycleFromCustomCycle(CYCLE.TWO_YEARS)).toEqual(CYCLE.TWO_YEARS);
    });

    it('should return normal cycle from custom cycle - thirty', () => {
        expect(getNormalCycleFromCustomCycle(CYCLE.THIRTY)).toEqual(CYCLE.TWO_YEARS);
    });
});

describe('isCancellableOnlyViaSupport', () => {
    it('lets the user cancel every other plan', () => {
        const testCases = [
            PLANS.PASS,
            PLANS.VPN2024,
            PLANS.VPN_PASS_BUNDLE,
            PLANS.BUNDLE,
            PLANS.BUNDLE_PRO,
            PLANS.BUNDLE_PRO_2024,
            PLANS.BUNDLE_BIZ_2025,
            PLANS.DRIVE,
            PLANS.DUO,
            PLANS.FAMILY,
            PLANS.FREE,
            PLANS.MAIL,
            PLANS.MAIL_BUSINESS,
            PLANS.MAIL_PRO,
            PLANS.PASS_BUSINESS,
            PLANS.PASS_PRO,
            PLANS.VISIONARY,
            PLANS.DRIVE_1TB,
        ];

        const subscription = buildSubscription();

        testCases.forEach((plan) => {
            subscription.Plans[0].Name = plan;
            expect({ plan, viaSupport: isCancellableOnlyViaSupport(subscription) }).toEqual({
                plan,
                viaSupport: false,
            });
        });
    });

    it('sends VPN business plans and Pass Basic to support', () => {
        const testCases = [PLANS.VPN_BUSINESS, PLANS.VPN_PRO, PLANS.VPN_PASS_BUNDLE_BUSINESS, PLANS.PASS_BASIC];

        const subscription = buildSubscription();

        testCases.forEach((plan) => {
            subscription.Plans[0].Name = plan;
            expect({ plan, viaSupport: isCancellableOnlyViaSupport(subscription) }).toEqual({
                plan,
                viaSupport: true,
            });
        });
    });

    it('sends Business plans with a dedicated IP to support', () => {
        const testCases = [
            {
                plan: PLANS.BUNDLE_PRO,
                addon: ADDON_NAMES.IP_BUNDLE_PRO,
            },
            {
                plan: PLANS.BUNDLE_PRO_2024,
                addon: ADDON_NAMES.IP_BUNDLE_PRO_2024,
            },
        ];

        testCases.forEach((testCase) => {
            const subscription = buildSubscription();
            subscription.Plans[0].Name = testCase.plan;
            subscription.Plans.push({ Name: testCase.addon, Quantity: 1 } as Plan);
            expect({ ...testCase, viaSupport: isCancellableOnlyViaSupport(subscription) }).toEqual({
                ...testCase,
                viaSupport: true,
            });
        });
    });

    it('lets the user cancel a VPN business trial', () => {
        const subscription = buildSubscription();
        subscription.Plans[0].Name = PLANS.VPN_BUSINESS;

        expect(isCancellableOnlyViaSupport({ ...subscription, IsTrial: true })).toBe(false);
    });
});
