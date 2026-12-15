import { renderHook } from '@testing-library/react';

import type { CheckSubscriptionData } from '@proton/payments/core/api/api';
import { COUPON_CODES, CYCLE, PLANS } from '@proton/payments/core/constants';
import { getPlansMap } from '@proton/payments/core/subscription/plans-map-wrapper';
import {
    buildLumoSubscription,
    buildMultiSubscriptionContext,
} from '@proton/payments/testing/buildMultiSubscriptionContext';
import { buildSubscription } from '@proton/payments/testing/buildSubscription';
import { getLongTestPlans } from '@proton/payments/testing/data-plans';
import type { Api } from '@proton/shared/lib/interfaces/Api';
import { SubscriptionMode } from '@proton/shared/lib/payments/subscription/constants';

import { getStoreWrapper } from '../testing/renderWithProviders';
import { getForbiddenCheckFallback, usePaymentsApi } from './usePaymentsApi';

describe('getForbiddenCheckFallback', () => {
    const plansMap = getPlansMap(getLongTestPlans('CHF'), 'CHF', false);
    const webMailPlus = buildSubscription({ planName: PLANS.MAIL, cycle: CYCLE.YEARLY, currency: 'CHF' });
    const webLumoPlus = buildLumoSubscription(PLANS.LUMO, { ID: 'lumo-plus', Cycle: CYCLE.MONTHLY, Currency: 'CHF' });
    const multiSubscriptionContext = buildMultiSubscriptionContext([webMailPlus, webLumoPlus]);

    it('prices a refused check of Lumo Plus with the Lumo Plus price, not the Mail Plus one', () => {
        const lumoPlusMonthlyPrice = plansMap[PLANS.LUMO]?.Pricing[CYCLE.MONTHLY];

        const fallback = getForbiddenCheckFallback(
            { Plans: { [PLANS.LUMO]: 1 }, Cycle: CYCLE.MONTHLY, Currency: 'CHF' },
            multiSubscriptionContext,
            plansMap
        );

        expect(lumoPlusMonthlyPrice).not.toBe(plansMap[PLANS.MAIL]?.Pricing[CYCLE.MONTHLY]);
        expect(fallback?.Amount).toBe(lumoPlusMonthlyPrice);
        expect(fallback?.AmountDue).toBe(lumoPlusMonthlyPrice);
    });

    it('returns no fallback for an allowed check', () => {
        const fallback = getForbiddenCheckFallback(
            { Plans: { [PLANS.LUMO]: 1 }, Cycle: CYCLE.YEARLY, Currency: 'CHF' },
            multiSubscriptionContext,
            plansMap
        );

        expect(fallback).toBeNull();
    });
});

describe('usePaymentsApi checkSubscription with a refused coupon', () => {
    const introPricePLN = { Amount: 20988, AmountDue: 13548, CouponDiscount: -7440 };
    const fullPricePLN = { Amount: 20988, AmountDue: 20988, CouponDiscount: 0 };

    const buildCheckResponse = (couponCode: string | null, prices: typeof fullPricePLN) => ({
        Code: 1000,
        ...prices,
        Currency: 'PLN',
        Cycle: CYCLE.YEARLY,
        PeriodEnd: 0,
        SubscriptionMode: SubscriptionMode.Regular,
        BaseRenewAmount: null,
        RenewCycle: null,
        Coupon: couponCode ? { Code: couponCode, Description: couponCode, MaximumRedemptionsPerUser: 1 } : null,
    });

    const answerByCoupon = (responses: Record<string, () => unknown>) =>
        vi.fn(async ({ data }: { data: CheckSubscriptionData }) => {
            const respond = responses[data.Codes?.[0] ?? ''];
            if (!respond) {
                throw new Error(`Unexpected check with ${data.Codes}`);
            }
            return respond();
        });

    const checkVpnPlusInPLN = (api: Api, coupon: string) => {
        const { result } = renderHook(() => usePaymentsApi(api), { wrapper: getStoreWrapper().Wrapper });
        return result.current.paymentsApi.checkSubscription({
            Plans: { [PLANS.VPN2024]: 1 },
            Currency: 'PLN',
            Cycle: CYCLE.YEARLY,
            Codes: [coupon],
        });
    };

    it('checks again with VPNINTRO449349 and returns that check when the link coupon is refused', async () => {
        const api = answerByCoupon({
            [COUPON_CODES.VPN_INTRO_2025]: () => buildCheckResponse(null, fullPricePLN),
            [COUPON_CODES.VPNINTRO449349]: () => buildCheckResponse(COUPON_CODES.VPNINTRO449349, introPricePLN),
        });

        const result = await checkVpnPlusInPLN(api as unknown as Api, COUPON_CODES.VPN_INTRO_2025);

        expect(api).toHaveBeenCalledTimes(2);
        expect(api.mock.calls[1][0].data).toEqual(
            expect.objectContaining({ Codes: [COUPON_CODES.VPNINTRO449349], CouponCode: COUPON_CODES.VPNINTRO449349 })
        );
        expect(result.Coupon?.Code).toBe(COUPON_CODES.VPNINTRO449349);
        expect(result.AmountDue).toBe(13548);
        expect(result.requestData.Codes).toEqual([COUPON_CODES.VPNINTRO449349]);
    });

    it('checks once when the link coupon applies', async () => {
        const api = answerByCoupon({
            [COUPON_CODES.VPN_INTRO_2025]: () => buildCheckResponse(COUPON_CODES.VPN_INTRO_2025, introPricePLN),
        });

        const result = await checkVpnPlusInPLN(api as unknown as Api, COUPON_CODES.VPN_INTRO_2025);

        expect(api).toHaveBeenCalledTimes(1);
        expect(result.Coupon?.Code).toBe(COUPON_CODES.VPN_INTRO_2025);
        expect(result.requestData.Codes).toEqual([COUPON_CODES.VPN_INTRO_2025]);
    });

    it('keeps the first check when VPNINTRO449349 is refused too', async () => {
        const api = answerByCoupon({
            [COUPON_CODES.VPN_INTRO_2025]: () => buildCheckResponse(null, fullPricePLN),
            [COUPON_CODES.VPNINTRO449349]: () => buildCheckResponse(null, fullPricePLN),
        });

        const result = await checkVpnPlusInPLN(api as unknown as Api, COUPON_CODES.VPN_INTRO_2025);

        expect(api).toHaveBeenCalledTimes(2);
        expect(result.AmountDue).toBe(20988);
        expect(result.requestData.Codes).toEqual([COUPON_CODES.VPN_INTRO_2025]);
    });

    it('keeps the first check when the check with VPNINTRO449349 fails', async () => {
        const api = answerByCoupon({
            [COUPON_CODES.VPN_INTRO_2025]: () => buildCheckResponse(null, fullPricePLN),
            [COUPON_CODES.VPNINTRO449349]: () => {
                throw new Error('Network down');
            },
        });

        const result = await checkVpnPlusInPLN(api as unknown as Api, COUPON_CODES.VPN_INTRO_2025);

        expect(result.AmountDue).toBe(20988);
        expect(result.requestData.Codes).toEqual([COUPON_CODES.VPN_INTRO_2025]);
    });

    it('rethrows an aborted check with VPNINTRO449349', async () => {
        const abortError = Object.assign(new Error('Aborted'), { name: 'AbortError' });
        const api = answerByCoupon({
            [COUPON_CODES.VPN_INTRO_2025]: () => buildCheckResponse(null, fullPricePLN),
            [COUPON_CODES.VPNINTRO449349]: () => {
                throw abortError;
            },
        });

        await expect(checkVpnPlusInPLN(api as unknown as Api, COUPON_CODES.VPN_INTRO_2025)).rejects.toBe(abortError);
    });
});
