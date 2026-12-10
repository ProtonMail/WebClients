import type { CheckSubscriptionData } from '@proton/payments/core/api/api';
import { ADDON_NAMES, CYCLE, FREE_SUBSCRIPTION, PLANS } from '@proton/payments/core/constants';
import { EntitlementName } from '@proton/payments/core/entitlements/entitlement-names';
import type { PaymentsApi } from '@proton/payments/core/interface';
import { buildEntitlementCatalog } from '@proton/payments/testing/buildEntitlementCatalog';
import { buildSubscription } from '@proton/payments/testing/buildSubscription';

import { getBusinessReferralRedirect, getSubscriptionPrices } from './helper';

const getPaymentsApiMock = () => {
    const checkSubscription = vi.fn(async (data: CheckSubscriptionData) => ({ requestData: data }) as any);
    return { paymentsApi: { checkSubscription } as unknown as PaymentsApi, checkSubscription };
};

describe('getSubscriptionPrices ValidateGuards', () => {
    const bundleSubscription = buildSubscription({ planName: PLANS.BUNDLE, cycle: CYCLE.YEARLY, currency: 'USD' });
    const baseParams = { currency: 'USD', VatId: undefined } as const;

    it('sends ValidateGuards when the selection modifies a paid subscription', async () => {
        const { paymentsApi, checkSubscription } = getPaymentsApiMock();

        await getSubscriptionPrices({
            ...baseParams,
            paymentsApi,
            planIDs: { [PLANS.VPN2024]: 1 },
            cycle: CYCLE.YEARLY,
            subscription: bundleSubscription,
        });

        expect(checkSubscription).toHaveBeenCalledTimes(1);
        const payload = checkSubscription.mock.calls[0][0];
        expect(payload.ValidateGuards).toBe(true);
    });

    it('does not send ValidateGuards for a free subscription', async () => {
        const { paymentsApi, checkSubscription } = getPaymentsApiMock();

        await getSubscriptionPrices({
            ...baseParams,
            paymentsApi,
            planIDs: { [PLANS.VPN2024]: 1 },
            cycle: CYCLE.YEARLY,
            subscription: FREE_SUBSCRIPTION,
        });

        const payload = checkSubscription.mock.calls[0][0];
        expect(payload).not.toHaveProperty('ValidateGuards');
    });

    it('does not send ValidateGuards when no subscription is provided', async () => {
        const { paymentsApi, checkSubscription } = getPaymentsApiMock();

        await getSubscriptionPrices({
            ...baseParams,
            paymentsApi,
            planIDs: { [PLANS.VPN2024]: 1 },
            cycle: CYCLE.YEARLY,
        });

        const payload = checkSubscription.mock.calls[0][0];
        expect(payload).not.toHaveProperty('ValidateGuards');
    });

    it('does not send ValidateGuards when the selection equals the current subscription', async () => {
        const { paymentsApi, checkSubscription } = getPaymentsApiMock();

        await getSubscriptionPrices({
            ...baseParams,
            paymentsApi,
            planIDs: { [PLANS.BUNDLE]: 1 },
            cycle: CYCLE.YEARLY,
            subscription: bundleSubscription,
        });

        const payload = checkSubscription.mock.calls[0][0];
        expect(payload).not.toHaveProperty('ValidateGuards');
    });
});

describe('getBusinessReferralRedirect', () => {
    it.each([
        ['/signup/business', 'bundlepro2024'],
        ['/signup/business', 'bundlebiz2025'],
        ['/drive/signup/business', 'drivebiz2024'],
        ['/meet/signup/business', 'meetbiz2025'],
        ['/pass/signup/business', 'passbiz2024'],
        ['/vpn/signup/business', 'vpnbiz2023'],
        ['/lumo/signup/business', 'lumobiz2025'],
        ['/mail/signup/business', 'bundlepro2024'],
        ['/mail/signup/business', 'bundlebiz2025'],
        ['/pass/signup/business', 'bundlepro2024'],
        ['/pass/signup/business', 'bundlebiz2025'],
        ['/vpn/signup/business', 'bundlepro2024'],
        ['/vpn/signup/business', 'bundlebiz2025'],
        ['/drive/signup/business', 'bundlepro2024'],
        ['/drive/signup/business', 'bundlebiz2025'],
    ])('redirects %s with a referrer to the business referral signup', (pathname, plan) => {
        const search = `?plan=${plan}&currency=EUR&referrer=ABC123&email=user%40example.com&billing=12&utm_source=newsletter`;

        expect(getBusinessReferralRedirect({ pathname, search })).toEqual({
            pathname: '/business-referral/signup',
            search: `plan=${plan}&currency=EUR&referrer=ABC123&email=user%40example.com`,
        });
    });

    it('does not redirect a Drive business link without a referrer', () => {
        const redirect = getBusinessReferralRedirect({
            pathname: '/drive/signup/business',
            search: '?plan=drivebiz2024&currency=EUR',
        });

        expect(redirect).toBeUndefined();
    });

    it('does not redirect the invalid-referrer fallback back into the referral signup', () => {
        expect(getBusinessReferralRedirect({ pathname: '/signup/business', search: '' })).toBeUndefined();
    });
});

describe('getSubscriptionPrices ProvisioningToken', () => {
    const baseParams = {
        currency: 'USD',
        VatId: undefined,
        planIDs: { [PLANS.BUNDLE_PRO_2024]: 5 },
        cycle: CYCLE.YEARLY,
        coupon: 'SALESDEAL',
    } as const;

    it('sends the provisioning token so the deal coupon is priced', async () => {
        const { paymentsApi, checkSubscription } = getPaymentsApiMock();

        await getSubscriptionPrices({ ...baseParams, paymentsApi, provisioningToken: 'token' });

        expect(checkSubscription.mock.calls[0][0].ProvisioningToken).toBe('token');
    });

    it('does not send a provisioning token outside a provisioned link', async () => {
        const { paymentsApi, checkSubscription } = getPaymentsApiMock();

        await getSubscriptionPrices({ ...baseParams, paymentsApi });

        expect(checkSubscription.mock.calls[0][0]).not.toHaveProperty('ProvisioningToken');
    });
});

describe('getSubscriptionPrices offer', () => {
    const params = { currency: 'USD', VatId: undefined, planIDs: { [PLANS.VPN2024]: 1 }, cycle: CYCLE.YEARLY } as const;

    it('checks with the offer and the coupon, the backend decides which applies', async () => {
        const { paymentsApi, checkSubscription } = getPaymentsApiMock();

        await getSubscriptionPrices({ ...params, paymentsApi, coupon: 'COUPON1', offer: 'SUMMITDEAL' });

        const payload = checkSubscription.mock.calls[0][0];
        expect(payload.Offer).toBe('SUMMITDEAL');
        expect(payload.CouponCode).toBe('COUPON1');
    });

    it('checks with the coupon without an offer', async () => {
        const { paymentsApi, checkSubscription } = getPaymentsApiMock();

        await getSubscriptionPrices({ ...params, paymentsApi, coupon: 'COUPON1' });

        const payload = checkSubscription.mock.calls[0][0];
        expect(payload).not.toHaveProperty('Offer');
        expect(payload.CouponCode).toBe('COUPON1');
    });
});

describe('getSubscriptionPrices trial refusal', () => {
    const params = {
        planIDs: { [PLANS.BUNDLE_PRO_2024]: 1 },
        currency: 'USD',
        cycle: CYCLE.YEARLY,
        coupon: 'COUPON1',
        VatId: undefined,
    } as const;
    const refusedTrialError = { status: 422, data: { Code: 800_007, Error: 'not eligible for trial' } };

    it('sends the trial and the coupon in one check, the backend decides which applies', async () => {
        const { paymentsApi, checkSubscription } = getPaymentsApiMock();

        await getSubscriptionPrices({ ...params, paymentsApi, trial: true });

        expect(checkSubscription).toHaveBeenCalledTimes(1);
        expect(checkSubscription.mock.calls[0][0]).toMatchObject({ IsTrial: true, CouponCode: 'COUPON1' });
    });

    it('checks again without the trial, keeping the coupon, when the backend refuses the trial', async () => {
        const { paymentsApi, checkSubscription } = getPaymentsApiMock();
        checkSubscription.mockRejectedValueOnce(refusedTrialError);

        const result = await getSubscriptionPrices({ ...params, paymentsApi, trial: true });

        expect(checkSubscription).toHaveBeenCalledTimes(2);
        const retryPayload = checkSubscription.mock.calls[1][0];
        expect(retryPayload.IsTrial).toBeUndefined();
        expect(retryPayload.CouponCode).toBe('COUPON1');
        expect(result.requestData).toBe(retryPayload);
    });

    it.each([
        { name: 'a server error', error: { status: 500, data: { Code: 2500 } } },
        {
            name: 'another unprocessable request',
            error: { status: 422, data: { Code: 2000, Error: 'Invalid requirements' } },
        },
    ])('does not retry $name', async ({ error }) => {
        const { paymentsApi, checkSubscription } = getPaymentsApiMock();
        checkSubscription.mockRejectedValueOnce(error);

        await expect(getSubscriptionPrices({ ...params, paymentsApi, trial: true })).rejects.toBe(error);
        expect(checkSubscription).toHaveBeenCalledTimes(1);
    });

    it('does not retry a check without the trial', async () => {
        const { paymentsApi, checkSubscription } = getPaymentsApiMock();
        checkSubscription.mockRejectedValueOnce(refusedTrialError);

        await expect(getSubscriptionPrices({ ...params, paymentsApi })).rejects.toBe(refusedTrialError);
        expect(checkSubscription).toHaveBeenCalledTimes(1);
    });
});

describe('getSubscriptionPrices trial', () => {
    const entitlementCatalog = buildEntitlementCatalog(
        {
            [PLANS.BUNDLE_PRO_2024]: [EntitlementName.Business],
            [PLANS.BUNDLE_BIZ_2025]: [EntitlementName.Business, EntitlementName.LumoCredits],
            [PLANS.LUMO_BUSINESS]: [EntitlementName.Business, EntitlementName.LumoCredits],
        },
        {
            [ADDON_NAMES.MEMBER_BUNDLE_PRO_2024]: [],
            [ADDON_NAMES.LUMO_BUNDLE_PRO_2024]: [EntitlementName.LumoCredits],
        }
    );
    const baseParams = {
        currency: 'EUR',
        cycle: CYCLE.MONTHLY,
        VatId: undefined,
        trial: true,
        entitlementCatalog,
    } as const;

    it.each([
        ['Workspace Standard', { [PLANS.BUNDLE_PRO_2024]: 1, [ADDON_NAMES.MEMBER_BUNDLE_PRO_2024]: 2 }, true],
        ['Workspace Premium', { [PLANS.BUNDLE_BIZ_2025]: 1 }, false],
        ['Lumo Pro', { [PLANS.LUMO_BUSINESS]: 1 }, false],
        [
            'Workspace Standard with the Lumo add-on',
            { [PLANS.BUNDLE_PRO_2024]: 1, [ADDON_NAMES.LUMO_BUNDLE_PRO_2024]: 1 },
            false,
        ],
    ])('asks for the trial on %s only when it grants no Lumo credits', async (_, planIDs, isTrial) => {
        const { paymentsApi, checkSubscription } = getPaymentsApiMock();

        await getSubscriptionPrices({ ...baseParams, paymentsApi, planIDs });

        expect(checkSubscription.mock.calls[0][0].IsTrial).toBe(isTrial ? true : undefined);
    });

    it('keeps the trial of a provisioned deal on Workspace Premium', async () => {
        const { paymentsApi, checkSubscription } = getPaymentsApiMock();

        await getSubscriptionPrices({
            ...baseParams,
            paymentsApi,
            planIDs: { [PLANS.BUNDLE_BIZ_2025]: 1 },
            provisioningToken: 'token',
        });

        expect(checkSubscription.mock.calls[0][0].IsTrial).toBe(true);
    });
});
