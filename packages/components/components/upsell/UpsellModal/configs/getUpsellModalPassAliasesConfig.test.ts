import * as checkoutModule from '@proton/payments/core/checkout';
import { COUPON_CODES, CYCLE, PLANS, PLAN_NAMES, PLAN_TYPES } from '@proton/payments/core/constants';
import type { Currency, PaymentsApi } from '@proton/payments/core/interface';
import type { UserModel } from '@proton/shared/lib/interfaces/User';
import type { Plan } from '@proton/shared/lib/payments/plan/interface';
import { buildUser } from '@proton/shared/testing/buildUser';

import type { UpsellModalConfigParams } from '../interface';
import { getUpsellModalPassAliasesConfig } from './getUpsellModalPassAliasesConfig';

vi.mock('@proton/payments/core/checkout');
vi.mock('@proton/payments/core/subscription/selected-plan', () => ({
    SelectedPlan: { createFromSubscription: vi.fn() },
}));

// @ts-expect-error - mock of paymentApi call
const paymentsApiMock: PaymentsApi = {
    checkSubscription: vi.fn(),
};

const NON_MAIN_CURRENCY_MOCK_AMOUNT = 12;
const NON_MAIN_CURRENCY_MOCK_AMOUNT_WITHOUT_DISCOUNT = 20;
const MAIN_CURRENCY_MONTHLY_UNLIMITED_AMOUNT = 1299;

const freeUser = buildUser({ Subscribed: 0, isFree: true, isPaid: false, hasPaidMail: false });

const passLifetimeFreeUser = buildUser({
    Subscribed: 0,
    isFree: true,
    isPaid: false,
    hasPaidMail: false,
    Flags: { ...freeUser.Flags, 'pass-lifetime': true },
});

interface SetupTestOptions {
    currency: Currency;
    hasHadSubscription?: boolean;
    user?: UserModel;
}

async function setupTest({ currency, hasHadSubscription = false, user = freeUser }: SetupTestOptions) {
    // @ts-expect-error - mock of paymentApi call
    paymentsApiMock.checkSubscription.mockResolvedValue({
        AmountDue: NON_MAIN_CURRENCY_MOCK_AMOUNT,
    });

    // @ts-expect-error - mock of checkout call
    vi.spyOn(checkoutModule, 'getCheckoutUi').mockReturnValue({
        withDiscountPerCycle: NON_MAIN_CURRENCY_MOCK_AMOUNT,
        withoutDiscountPerCycle: NON_MAIN_CURRENCY_MOCK_AMOUNT_WITHOUT_DISCOUNT,
    });

    const config = await getUpsellModalPassAliasesConfig({
        currency,
        hasHadSubscription,
        user,
        paymentsApi: paymentsApiMock,
        plans: [
            {
                ID: PLANS.BUNDLE,
                Type: PLAN_TYPES.PLAN,
                Name: PLANS.BUNDLE,
                Currency: 'USD',
                Amount: MAIN_CURRENCY_MONTHLY_UNLIMITED_AMOUNT,
                Pricing: {
                    [CYCLE.MONTHLY]: MAIN_CURRENCY_MONTHLY_UNLIMITED_AMOUNT,
                    [CYCLE.YEARLY]: 11988,
                    [CYCLE.TWO_YEARS]: 19176,
                },
            } as unknown as Plan,
        ],
    } as UpsellModalConfigParams);

    return {
        config,
    };
}

const expectFullPriceWithoutCoupon = (config: Awaited<ReturnType<typeof setupTest>>['config']) => {
    expect(config).toHaveProperty('planIDs', { [PLANS.BUNDLE]: 1 });
    expect(config).toHaveProperty('cycle', CYCLE.MONTHLY);
    expect(config.coupon).toBeUndefined();

    const submitText = config.submitText as any;
    expect(submitText[1]).toBe(PLAN_NAMES[PLANS.BUNDLE]);
};

describe('getUpsellModalPassAliasesConfig', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('offers Proton Unlimited monthly for 1.00 with DEGOOGLE to a free user who never subscribed', async () => {
        const { config } = await setupTest({ currency: 'USD' });

        expect(config).toHaveProperty('planIDs', { [PLANS.BUNDLE]: 1 });
        expect(config).toHaveProperty('cycle', CYCLE.MONTHLY);
        expect(config).toHaveProperty('coupon', COUPON_CODES.DEGOOGLE);

        const submitText = config.submitText as any;
        expect(submitText[1]).toBe(PLAN_NAMES[PLANS.BUNDLE]);
    });

    it('asks the API for the coupon price in a regional currency', async () => {
        await setupTest({ currency: 'BRL' });

        expect(paymentsApiMock.checkSubscription).toHaveBeenCalledTimes(1);
        expect(paymentsApiMock.checkSubscription).toHaveBeenCalledWith({
            Plans: { [PLANS.BUNDLE]: 1 },
            Currency: 'BRL',
            Cycle: CYCLE.MONTHLY,
            CouponCode: COUPON_CODES.DEGOOGLE,
        });
    });

    it('offers full price with no note or coupon to a user who had a subscription', async () => {
        const { config } = await setupTest({ currency: 'USD', hasHadSubscription: true });

        expectFullPriceWithoutCoupon(config);
    });

    it('offers full price with no note or coupon to a Pass Lifetime user', async () => {
        const { config } = await setupTest({ currency: 'USD', user: passLifetimeFreeUser });

        expectFullPriceWithoutCoupon(config);
    });
});
