import type { BackendPaymentIntent } from '@proton/payments/core/api/api';
import { PAYMENT_TOKEN_STATUS } from '@proton/payments/core/constants';
import { addApiMock } from '@proton/test-api/vitest/api';

import { getMockedWalletHandles } from '../../payment-processors/__mocks__/wallet-test-helpers';

export function mockPostV5Token({
    token = 'token',
    status = PAYMENT_TOKEN_STATUS.CHARGEABLE,
    data = {
        ID: 'id',
        Status: 'inited',
        Amount: 1000,
        GatewayAccountID: 'gatewayAccountID',
        ExpiresAt: 1000,
        PaymentMethodType: 'card',
        CreatedAt: 1000,
        ModifiedAt: 1000,
        UpdatedAt: 1000,
        ResourceVersion: 1,
        Object: 'payment_intent',
        CustomerID: 'customerID',
        CurrencyCode: 'EUR',
        Gateway: 'gateway',
        ReferenceID: 'referenceID',
        Email: 'test@proton.me',
    },
}: {
    token?: string;
    status?: PAYMENT_TOKEN_STATUS;
    data?: BackendPaymentIntent;
}) {
    addApiMock('payments/v5/tokens', () => {
        return {
            Token: token,
            Status: status,
            Data: data,
        };
    });
}

export const getMockedIframeHandles = getMockedWalletHandles;
