import { act, renderHook, waitFor } from '@testing-library/react';

import type { AmountAndCurrency } from '@proton/payments/core/interface';
import { apiMock } from '@proton/test-api/vitest/api';

import { getMockedEvents, getMockedWalletHandles, mockPaymentIntent } from './__mocks__/wallet-test-helpers';
import { type WalletConfig, useChargebeeWallet } from './useChargebeeWallet';
import { applePayWalletConfig, googlePayWalletConfig, paypalWalletConfig } from './walletConfigs';

const amountAndCurrency: AmountAndCurrency = { Amount: 1000, Currency: 'USD' };

describe('useChargebeeWallet', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockPaymentIntent();
    });

    it.each<{ cfg: WalletConfig; iframeType: WalletConfig['iframeType']; paymentType: string }>([
        { cfg: paypalWalletConfig, iframeType: 'paypal', paymentType: 'paypal' },
        { cfg: applePayWalletConfig, iframeType: 'apple-pay', paymentType: 'apple-pay' },
        { cfg: googlePayWalletConfig, iframeType: 'google-pay', paymentType: 'google-pay' },
    ])(
        '$iframeType requests a $paymentType token and arms the iframe once',
        async ({ cfg, iframeType, paymentType }) => {
            const handles = getMockedWalletHandles();
            const { result } = renderHook(() =>
                useChargebeeWallet(
                    cfg,
                    { amountAndCurrency },
                    { api: apiMock, handles, events: getMockedEvents().events, modalHandles: undefined }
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
