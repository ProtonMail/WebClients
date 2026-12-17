import { APPS, type APP_NAMES } from '@proton/shared/lib/constants';
import type { Api } from '@proton/shared/lib/interfaces/Api';
import { TrialType } from '@proton/shared/lib/payments/subscription/constants';

import { capturePaymentMessage } from '../../sentry/capture';
import { checkoutTelemetry } from '../../telemetry/telemetry';
import { PLANS } from '../constants';
import type { Cycle, PlanIDs } from '../interface';
import type { SubscribeData } from './createPaymentSubscription';
import {
    createPaymentSubscription,
    getBuyLumoCreditConfig,
    getCheckLumoCreditConfig,
} from './createPaymentSubscription';

vi.mock('../../sentry/capture', () => ({
    capturePaymentMessage: vi.fn(),
}));

vi.mock('../../telemetry/telemetry', () => ({
    checkoutTelemetry: {
        reportPayment: vi.fn(),
    },
}));

describe('createPaymentSubscription', () => {
    const buildData = (Plans: PlanIDs): SubscribeData =>
        ({
            Plans,
            Amount: 9999,
            Currency: 'USD',
            Cycle: 12 as Cycle,
            PaymentToken: 'token',
            v: 5,
            BillingAddress: { CountryCode: 'CH', State: null, ZipCode: '1234' },
        }) as unknown as SubscribeData;

    const subscribeWith = (Plans: PlanIDs) => {
        const api = vi.fn().mockResolvedValue({ Subscription: {} }) as unknown as Api;

        return createPaymentSubscription(api, buildData(Plans), {
            build: 'proton-account' as APP_NAMES,
            telemetryContext: undefined,
            userCurrency: 'USD',
            subscription: undefined,
            product: 'generic',
            paymentMethodType: undefined,
            paymentMethodValue: undefined,
        } as any);
    };

    const wrongPlanNameReports = () =>
        vi.mocked(capturePaymentMessage).mock.calls.filter(([message]) => message === 'Payments: wrong plan name');

    beforeEach(() => {
        vi.mocked(capturePaymentMessage).mockClear();
    });

    it('should report the deprecated VPN plan being sent to the backend', async () => {
        await subscribeWith({ [PLANS.VPN]: 1 });

        const reports = wrongPlanNameReports();
        expect(reports).toHaveLength(1);
        expect(reports[0][1]).toMatchObject({
            level: 'warning',
            extra: {
                planName: PLANS.VPN,
                source: 'subscribe',
                planIDs: { [PLANS.VPN]: 1 },
                cycle: 12,
                currency: 'USD',
            },
        });
    });

    it('should not report supported plans', async () => {
        await subscribeWith({ [PLANS.VPN2024]: 1 });

        expect(wrongPlanNameReports()).toHaveLength(0);
    });

    it('should normalize the transition guard fields on the response', async () => {
        const api = vi.fn().mockResolvedValue({
            Subscription: {},
            GuardResult: 'refusal',
            GuardResultCode: 801005005,
        }) as unknown as Api;

        const response = await createPaymentSubscription(api, buildData({ [PLANS.VPN2024]: 1 }), {
            build: 'proton-account' as APP_NAMES,
            telemetryContext: undefined,
            userCurrency: 'USD',
            subscription: undefined,
            product: 'generic',
            paymentMethodType: undefined,
            paymentMethodValue: undefined,
        } as any);

        expect(response?.GuardResult).toEqual([{ Code: 801005005, Message: 'refusal' }]);
        expect(response).not.toHaveProperty('GuardResultCode');
    });

    it('should report the offer of the subscription in the payment telemetry', async () => {
        const api = vi.fn().mockResolvedValue({ Subscription: {} });

        await createPaymentSubscription(
            api as unknown as Api,
            { ...buildData({ [PLANS.BUNDLE]: 1 }), Offer: 'OFFER_NAME' },
            {
                build: 'proton-account' as APP_NAMES,
                telemetryContext: undefined,
                userCurrency: 'USD',
                subscription: undefined,
                product: 'generic',
                paymentMethodType: undefined,
                paymentMethodValue: undefined,
            } as any
        );

        expect(vi.mocked(checkoutTelemetry.reportPayment)).toHaveBeenCalledWith(
            expect.objectContaining({ selectedOffer: 'OFFER_NAME', selectedCoupon: null })
        );
    });

    it('should pass the provisioning token through to the backend', async () => {
        const api = vi.fn().mockResolvedValue({ Subscription: {} });

        await createPaymentSubscription(
            api as unknown as Api,
            { ...buildData({ [PLANS.BUNDLE_PRO_2024]: 1 }), ProvisioningToken: 'prov-token' },
            {
                build: 'proton-account' as APP_NAMES,
                telemetryContext: undefined,
                userCurrency: 'USD',
                subscription: undefined,
                product: 'generic',
                paymentMethodType: undefined,
                paymentMethodValue: undefined,
            } as any
        );

        expect(api).toHaveBeenCalledWith(
            expect.objectContaining({
                url: 'payments/v5/subscription',
                data: expect.objectContaining({ ProvisioningToken: 'prov-token' }),
            })
        );
    });

    it('should pass the mail import trial type through to the backend', async () => {
        const api = vi.fn().mockResolvedValue({ Subscription: {} });

        await createPaymentSubscription(
            api as unknown as Api,
            { ...buildData({ [PLANS.MAIL]: 1 }), StartTrial: true, TrialType: TrialType.MailImport },
            {
                build: 'proton-account' as APP_NAMES,
                telemetryContext: undefined,
                userCurrency: 'USD',
                subscription: undefined,
                product: 'generic',
                paymentMethodType: undefined,
                paymentMethodValue: undefined,
            } as any
        );

        expect(api).toHaveBeenCalledWith(
            expect.objectContaining({
                url: 'payments/v5/subscription',
                data: expect.objectContaining({ StartTrial: true, TrialType: TrialType.MailImport }),
            })
        );
    });

    describe('offer', () => {
        const subscribeAndGetPayload = async (data: SubscribeData) => {
            const api = vi.fn().mockResolvedValue({ Subscription: {} });

            await createPaymentSubscription(api as unknown as Api, data, {
                build: 'proton-account' as APP_NAMES,
                telemetryContext: undefined,
                userCurrency: 'USD',
                subscription: undefined,
                product: 'generic',
                paymentMethodType: undefined,
                paymentMethodValue: undefined,
            } as any);

            return api.mock.calls[0][0].data;
        };

        it('should send the offer to the backend', async () => {
            const payload = await subscribeAndGetPayload({
                ...buildData({ [PLANS.BUNDLE]: 1 }),
                Offer: 'SPRING',
                Codes: [],
            });

            expect(payload.Offer).toBe('SPRING');
            expect(payload.Codes).toEqual([]);
        });

        it('should keep the coupon-only payload unchanged', async () => {
            const payload = await subscribeAndGetPayload({
                ...buildData({ [PLANS.BUNDLE]: 1 }),
                Codes: ['COUPON'],
            });

            expect(Object.keys(payload)).toEqual([
                'Plans',
                'Amount',
                'Currency',
                'Cycle',
                'PaymentToken',
                'BillingAddress',
                'Codes',
            ]);
            expect(payload.Codes).toEqual(['COUPON']);
        });
    });

    it('should keep the postal code of a provisioned address', async () => {
        const api = vi.fn().mockResolvedValue({ Subscription: {} });

        await createPaymentSubscription(
            api as unknown as Api,
            { ...buildData({ [PLANS.BUNDLE_PRO_2024]: 1 }), ProvisioningToken: 'prov-token' },
            {
                build: 'proton-account' as APP_NAMES,
                telemetryContext: undefined,
                userCurrency: 'USD',
                subscription: undefined,
                product: 'generic',
                paymentMethodType: undefined,
                paymentMethodValue: undefined,
            } as any
        );

        expect(api).toHaveBeenCalledWith(
            expect.objectContaining({
                data: expect.objectContaining({ BillingAddress: expect.objectContaining({ ZipCode: '1234' }) }),
            })
        );
    });

    it('should drop the postal code of a country where it is not required without a provisioning token', async () => {
        const api = vi.fn().mockResolvedValue({ Subscription: {} });

        await createPaymentSubscription(api as unknown as Api, buildData({ [PLANS.BUNDLE_PRO_2024]: 1 }), {
            build: 'proton-account' as APP_NAMES,
            telemetryContext: undefined,
            userCurrency: 'USD',
            subscription: undefined,
            product: 'generic',
            paymentMethodType: undefined,
            paymentMethodValue: undefined,
        } as any);

        expect(api).toHaveBeenCalledWith(
            expect.objectContaining({
                data: expect.objectContaining({ BillingAddress: expect.objectContaining({ ZipCode: null }) }),
            })
        );
    });
});

describe('Lumo credit configs', () => {
    const billingAddress = { CountryCode: 'DE', State: null };

    it('should check and buy whole credits only', () => {
        const check = getCheckLumoCreditConfig({ CreditAmount: 2050, Currency: 'USD', BillingAddress: billingAddress });
        const buy = getBuyLumoCreditConfig(APPS.PROTONLUMO, {
            CreditAmount: 2050,
            PaymentToken: 'token',
            Amount: 2050,
            Currency: 'USD',
            BillingAddress: billingAddress,
        });

        expect(check.data.Quantity).toBe(20);
        expect(buy.data.Quantity).toBe(20);
    });

    it('should count credits in the currency units', () => {
        expect(
            getCheckLumoCreditConfig({ CreditAmount: 2000, Currency: 'JPY', BillingAddress: billingAddress }).data
                .Quantity
        ).toBe(2000);
    });
});
