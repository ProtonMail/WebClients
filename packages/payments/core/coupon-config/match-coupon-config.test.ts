import { CYCLE, PLANS } from '../constants';
import type { SubscriptionEstimation } from '../subscription/interface';
import type { CouponConfigMetadata, CouponConfigProps } from './interface';
import { matchCouponConfig } from './match-coupon-config';

const testMonthlyNudgeConfig: CouponConfigMetadata = {
    coupons: ['ANNUALOFFER25'],
    hidden: true,
};

const testHiddenPromoConfig: CouponConfigMetadata = {
    coupons: [
        'TESTPROMO',
        'TESTPROMO1M',
        'TESTBUNDLEPROMO',
        'TESTLIGHTNING',
        'TESTLUMOADDON',
        'TESTLUMOADDONPROMO',
        'TESTDEALPD',
        'TESTDEALVM',
        'TESTPROMO24',
    ],
    specialCases: [
        {
            planName: PLANS.VPN2024,
            cycle: CYCLE.FIFTEEN,
        },
    ],
    hidden: true,
    cyclePriceComparePosition: 'before',
    showMigrationDiscountLossWarning: true,
    hideLumoAddonBanner: true,
};

const testCouponConfigs: CouponConfigMetadata[] = [testMonthlyNudgeConfig, testHiddenPromoConfig];

describe('matchCouponConfig', () => {
    it('returns undefined when required props are missing', () => {
        const config: CouponConfigProps = {
            checkResult: undefined,
            planIDs: {},
            plansMap: {},
        };

        expect(matchCouponConfig(config, testCouponConfigs)).toBeUndefined();
    });

    it('matches config by coupon code (monthlyNudgeConfig)', () => {
        const checkResult: SubscriptionEstimation = {
            Amount: 9999,
            AmountDue: 7499,
            Coupon: {
                Code: 'ANNUALOFFER25',
                Description: 'Annual offer 25% discount',
                MaximumRedemptionsPerUser: 1,
            },
            CouponDiscount: 2500,
            Currency: 'USD',
            Cycle: CYCLE.YEARLY,
            PeriodEnd: 1735689600,
            SubscriptionMode: 0,
            BaseRenewAmount: 9999,
            RenewCycle: CYCLE.YEARLY,
            requestData: {
                Plans: { [PLANS.MAIL]: 1 },
                Currency: 'USD',
                Cycle: CYCLE.YEARLY,
            },
        };

        const config: CouponConfigProps = {
            checkResult,
            planIDs: { [PLANS.MAIL]: 1 },
            plansMap: {},
        };

        const result = matchCouponConfig(config, testCouponConfigs);
        expect(result).toBeDefined();
        expect(result?.coupons).toEqual(testMonthlyNudgeConfig.coupons);
        expect(result?.hidden).toBe(testMonthlyNudgeConfig.hidden);
    });

    it('matches config by special case when coupon code is missing (testHiddenPromoConfig)', () => {
        const checkResult: SubscriptionEstimation = {
            Amount: 14999,
            AmountDue: 11999,
            Coupon: null,
            Currency: 'USD',
            Cycle: CYCLE.FIFTEEN,
            PeriodEnd: 1767225600,
            SubscriptionMode: 0,
            BaseRenewAmount: 14999,
            RenewCycle: CYCLE.FIFTEEN,
            requestData: {
                Plans: { [PLANS.VPN2024]: 1 },
                Currency: 'USD',
                Cycle: CYCLE.FIFTEEN,
            },
        };

        const config: CouponConfigProps = {
            checkResult,
            planIDs: { [PLANS.VPN2024]: 1 },
            plansMap: {},
        };

        const result = matchCouponConfig(config, testCouponConfigs);
        expect(result).toBeDefined();
        expect(result?.coupons).toEqual(testHiddenPromoConfig.coupons);
        expect(result?.hidden).toBe(testHiddenPromoConfig.hidden);
        expect(result?.specialCases).toEqual(testHiddenPromoConfig.specialCases);
    });

    it('matches a promo coupon', () => {
        const checkResult: SubscriptionEstimation = {
            Amount: 29999,
            AmountDue: 17999,
            Coupon: {
                Code: 'TESTPROMO',
                Description: 'Test promo',
                MaximumRedemptionsPerUser: 1,
            },
            CouponDiscount: 12000,
            Currency: 'USD',
            Cycle: CYCLE.YEARLY,
            PeriodEnd: 1735689600,
            SubscriptionMode: 0,
            BaseRenewAmount: 29999,
            RenewCycle: CYCLE.YEARLY,
            requestData: {
                Plans: { [PLANS.BUNDLE]: 1 },
                Currency: 'USD',
                Cycle: CYCLE.YEARLY,
            },
        };

        const config: CouponConfigProps = {
            checkResult,
            planIDs: { [PLANS.BUNDLE]: 1 },
            plansMap: {},
        };

        const result = matchCouponConfig(config, testCouponConfigs);
        expect(result).toBeDefined();
        expect(result?.coupons).toContain('TESTPROMO');
        expect(result?.hidden).toBe(true);
        expect(result?.showMigrationDiscountLossWarning).toBe(true);
    });

    it('matches a bundle promo coupon', () => {
        const checkResult: SubscriptionEstimation = {
            Amount: 47976,
            AmountDue: 23988,
            Coupon: {
                Code: 'TESTBUNDLEPROMO',
                Description: 'Test bundle promo',
                MaximumRedemptionsPerUser: 1,
            },
            CouponDiscount: 23988,
            Currency: 'USD',
            Cycle: CYCLE.TWO_YEARS,
            PeriodEnd: 1798761600,
            SubscriptionMode: 0,
            BaseRenewAmount: 47976,
            RenewCycle: CYCLE.TWO_YEARS,
            requestData: {
                Plans: { [PLANS.BUNDLE]: 1 },
                Currency: 'USD',
                Cycle: CYCLE.TWO_YEARS,
            },
        };

        const config: CouponConfigProps = {
            checkResult,
            planIDs: { [PLANS.BUNDLE]: 1 },
            plansMap: {},
        };

        const result = matchCouponConfig(config, testCouponConfigs);
        expect(result).toBeDefined();
        expect(result?.coupons).toContain('TESTBUNDLEPROMO');
        expect(result?.hidden).toBe(true);
        expect(result?.hideLumoAddonBanner).toBe(true);
    });

    it('returns undefined when no config matches', () => {
        const checkResult: SubscriptionEstimation = {
            Amount: 9999,
            AmountDue: 9999,
            Coupon: {
                Code: 'NONEXISTENT_COUPON',
                Description: 'Unknown coupon',
                MaximumRedemptionsPerUser: 1,
            },
            Currency: 'USD',
            Cycle: CYCLE.MONTHLY,
            PeriodEnd: 1735689600,
            SubscriptionMode: 0,
            BaseRenewAmount: 9999,
            RenewCycle: CYCLE.MONTHLY,
            requestData: {
                Plans: { [PLANS.MAIL]: 1 },
                Currency: 'USD',
                Cycle: CYCLE.MONTHLY,
            },
        };

        const config: CouponConfigProps = {
            checkResult,
            planIDs: { [PLANS.MAIL]: 1 },
            plansMap: {},
        };

        expect(matchCouponConfig(config, testCouponConfigs)).toBeUndefined();
    });
});
