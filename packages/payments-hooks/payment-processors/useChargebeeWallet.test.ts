import { act, renderHook, waitFor } from '@testing-library/react';

import { PAYMENT_METHOD_TYPES } from '@proton/payments/core/constants';
import type { AmountAndCurrency } from '@proton/payments/core/interface';
import type { ButtonMethodType } from '@proton/payments/core/payment-methods/registry';
import { apiMock } from '@proton/test-api/vitest/api';

import { getMockedEvents, getMockedWalletHandles, mockPaymentIntent } from './__mocks__/wallet-test-helpers';
import { useChargebeeWallet } from './useChargebeeWallet';

const amountAndCurrency: AmountAndCurrency = { Amount: 1000, Currency: 'USD' };

describe('useChargebeeWallet', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockPaymentIntent();
    });

    it.each<{ type: ButtonMethodType; iframeType: string; paymentType: string }>([
        { type: PAYMENT_METHOD_TYPES.CHARGEBEE_PAYPAL, iframeType: 'paypal', paymentType: 'paypal' },
        { type: PAYMENT_METHOD_TYPES.APPLE_PAY, iframeType: 'apple-pay', paymentType: 'apple-pay' },
        { type: PAYMENT_METHOD_TYPES.GOOGLE_PAY, iframeType: 'google-pay', paymentType: 'google-pay' },
    ])(
        '$iframeType requests a $paymentType token and arms the iframe once',
        async ({ type, iframeType, paymentType }) => {
            const handles = getMockedWalletHandles();
            const { result } = renderHook(() =>
                useChargebeeWallet(
                    type,
                    { amountAndCurrency },
                    {
                        api: apiMock,
                        handles,
                        events: getMockedEvents().events,
                        modalHandles: undefined,
                        verifyPayment: vi.fn(),
                    }
                )
            );
            result.current.iframeLoadedRef.current = true;
            const signal = new AbortController().signal;

            await act(async () => {
                await result.current.initialize(signal);
            });
            await waitFor(() => expect(result.current.initializing).toBe(false));

            expect(apiMock).toHaveBeenCalledWith(
                expect.objectContaining({
                    url: 'payments/v5/tokens',
                    method: 'post',
                    data: { Amount: 1000, Currency: 'USD', Payment: { Type: paymentType } },
                })
            );
            expect(handles.initialize).toHaveBeenCalledExactlyOnceWith(iframeType);
            expect(handles.setPaymentIntent).toHaveBeenCalledExactlyOnceWith(
                iframeType,
                { paymentIntent: expect.anything() },
                signal
            );
        }
    );
});
