import type { Api } from '@proton/shared/lib/interfaces/Api';

import { PAYMENT_METHOD_TYPES, PAYMENT_TOKEN_STATUS } from './constants';
import { type ChargebeeCardParams, createPaymentTokenV5CreditCard } from './createPaymentToken';
import type { ChargebeeIframeEvents, ChargebeeIframeHandles } from './interface';

const consumedIntentFailure = {
    status: 'failure',
    type: 'chargebee-submit-response',
    correlationId: 'id-6',
    error: {
        code: 'ChargebeeClientError',
        name: 'invalid_request',
        type: 'ClientError',
        message: 'Payment intent is consumed',
        detail: {},
    },
};

const buildDependencies = (paymentIntentGateway: string | undefined) => {
    const api = vi.fn().mockResolvedValue({
        Token: 'payment-token',
        Status: PAYMENT_TOKEN_STATUS.PENDING,
        Data: { ID: 'intent-id', Gateway: paymentIntentGateway, Amount: 0, CurrencyCode: 'CHF' },
    }) as unknown as Api;
    const handles = {
        getBin: vi.fn().mockResolvedValue({ status: 'success', data: { bin: '424242' } }),
        submitCreditCard: vi.fn().mockRejectedValue(consumedIntentFailure),
    } as unknown as ChargebeeIframeHandles;
    const events = { onThreeDsChallenge: vi.fn().mockReturnValue(vi.fn()) } as unknown as ChargebeeIframeEvents;

    return { api, handles, events };
};

const cardParams: ChargebeeCardParams = {
    type: PAYMENT_METHOD_TYPES.CHARGEBEE_CARD,
    amountAndCurrency: { Amount: 0, Currency: 'CHF' },
    countryCode: 'CH',
    zip: '6280',
};

describe('createPaymentTokenV5CreditCard', () => {
    beforeEach(() => {
        vi.stubGlobal('window', { location: { host: 'account.proton.me' } });
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('should reject an iframe failure with the gateway of the payment intent', async () => {
        await expect(createPaymentTokenV5CreditCard(cardParams, buildDependencies('checkout_com'))).rejects.toEqual({
            ...consumedIntentFailure,
            paymentGateway: 'checkout_com',
        });
    });

    it('should reject the iframe failure unchanged when the payment intent has no gateway', async () => {
        await expect(createPaymentTokenV5CreditCard(cardParams, buildDependencies(undefined))).rejects.toBe(
            consumedIntentFailure
        );
    });
});
