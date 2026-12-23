import { act, renderHook, waitFor } from '@testing-library/react';

import { PAYMENT_METHOD_TYPES, PAYMENT_TOKEN_STATUS } from '@proton/payments/core/constants';
import type { AmountAndCurrency, ChargebeeIframeHandles } from '@proton/payments/core/interface';
import { tracePaymentError } from '@proton/payments/sentry/capture';
import { apiMock } from '@proton/test-api/vitest/api';

import {
    getMockedEvents,
    getMockedWalletHandles,
    getRequestedTokenAmounts,
    mockPaymentIntent,
    mockTokenStatus,
} from './__mocks__/wallet-test-helpers';
import { type WalletModalHandles, useChargebeeWallet } from './useChargebeeWallet';

vi.mock('@proton/payments/sentry/capture', () => ({ tracePaymentError: vi.fn() }));

const amountAndCurrency: AmountAndCurrency = { Amount: 1000, Currency: 'USD' };

const getModalHandles = (): WalletModalHandles => ({
    onAuthorize: vi.fn(),
    onClick: vi.fn(),
    onFailure: vi.fn(),
    onCancel: vi.fn(),
    onMountFailure: vi.fn(),
});

const renderApplePay = ({
    handles = getMockedWalletHandles(),
    iframeLoaded = true,
}: { handles?: ChargebeeIframeHandles; iframeLoaded?: boolean } = {}) => {
    const { events, fire, isSubscribed, removed } = getMockedEvents();
    const applePayModalHandles = getModalHandles();
    const onChargeable = vi.fn().mockResolvedValue(undefined);

    const { result } = renderHook(() =>
        useChargebeeWallet(
            PAYMENT_METHOD_TYPES.APPLE_PAY,
            { amountAndCurrency, onChargeable },
            { api: apiMock, handles, events, modalHandles: applePayModalHandles, verifyPayment: vi.fn() }
        )
    );

    result.current.iframeLoadedRef.current = iframeLoaded;

    return { result, handles, applePayModalHandles, onChargeable, fire, isSubscribed, removed };
};

const initialize = async (run: (signal: AbortSignal) => Promise<void>) => {
    await act(async () => {
        await run(new AbortController().signal);
    });
};

describe('useChargebeeWallet with Apple Pay', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockPaymentIntent();
        mockTokenStatus(PAYMENT_TOKEN_STATUS.CHARGEABLE);
    });

    it('reports itself as the apple pay processor', () => {
        const { result } = renderApplePay();
        expect(result.current.meta.type).toBe(PAYMENT_METHOD_TYPES.APPLE_PAY);
    });

    it('does nothing until the iframe has loaded', async () => {
        const { result, handles } = renderApplePay({ iframeLoaded: false });

        await initialize(result.current.initialize);

        expect(handles.initialize).not.toHaveBeenCalled();
        expect(apiMock).not.toHaveBeenCalled();
    });

    it('initializes the iframe, fetches a token and arms the payment intent', async () => {
        const { result, handles } = renderApplePay();

        await initialize(result.current.initialize);

        expect(handles.initialize).toHaveBeenCalledWith('apple-pay');
        await waitFor(() =>
            expect(handles.setPaymentIntent).toHaveBeenCalledWith('apple-pay', expect.anything(), expect.anything())
        );
    });

    it('subscribes to all four apple pay events and not to the 3DS challenge', async () => {
        const { result, isSubscribed } = renderApplePay();

        await initialize(result.current.initialize);

        await waitFor(() => expect(isSubscribed('apple-pay-authorized')).toBe(true));
        expect(isSubscribed('apple-pay-clicked')).toBe(true);
        expect(isSubscribed('apple-pay-failed')).toBe(true);
        expect(isSubscribed('apple-pay-cancelled')).toBe(true);
        expect(isSubscribed('onThreeDsChallenge')).toBe(false);
    });

    it('charges the token once authorized and the status is chargeable', async () => {
        const { result, fire, onChargeable, applePayModalHandles } = renderApplePay();

        await initialize(result.current.initialize);
        await waitFor(() => expect(result.current.initializing).toBe(false));

        await act(async () => {
            await fire('apple-pay-authorized');
        });

        expect(applePayModalHandles.onAuthorize).toHaveBeenCalled();
        expect(onChargeable).toHaveBeenCalledWith(
            expect.objectContaining({ chargeable: true, type: PAYMENT_METHOD_TYPES.APPLE_PAY, PaymentToken: 'token' })
        );
    });

    it('neither charges nor reports a failure when the token status is not chargeable', async () => {
        mockTokenStatus(PAYMENT_TOKEN_STATUS.PENDING);
        const { result, fire, onChargeable, applePayModalHandles } = renderApplePay();

        await initialize(result.current.initialize);
        await waitFor(() => expect(result.current.initializing).toBe(false));

        await act(async () => {
            await fire('apple-pay-authorized');
        });

        expect(onChargeable).not.toHaveBeenCalled();
        expect(applePayModalHandles.onFailure).not.toHaveBeenCalled();
    });

    // onAuthorize is what dismisses the pending-verification modal, so it must fire even when the
    // token never becomes chargeable
    it('still tells the modal the user authorized when the token is not chargeable', async () => {
        mockTokenStatus(PAYMENT_TOKEN_STATUS.PENDING);
        const { result, fire, applePayModalHandles } = renderApplePay();

        await initialize(result.current.initialize);
        await waitFor(() => expect(result.current.initializing).toBe(false));

        await act(async () => {
            await fire('apple-pay-authorized');
        });

        expect(applePayModalHandles.onAuthorize).toHaveBeenCalled();
    });

    it.each([
        ['apple-pay-clicked', 'onClick'],
        ['apple-pay-cancelled', 'onCancel'],
    ] as const)('forwards %s to the modal', async (event, handle) => {
        const { result, fire, applePayModalHandles } = renderApplePay();

        await initialize(result.current.initialize);
        await waitFor(() => expect(result.current.initializing).toBe(false));

        await act(async () => {
            await fire(event);
        });

        expect(applePayModalHandles[handle]).toHaveBeenCalled();
    });

    it('forwards the failure error to the modal without re-initializing', async () => {
        const { result, handles, fire, applePayModalHandles } = renderApplePay();

        await initialize(result.current.initialize);
        await waitFor(() => expect(result.current.initializing).toBe(false));

        const error = new Error('declined');
        await act(async () => {
            await fire('apple-pay-failed', error);
        });

        expect(applePayModalHandles.onFailure).toHaveBeenCalledWith(error);
        expect(handles.initialize).toHaveBeenCalledExactlyOnceWith('apple-pay');
        expect(getRequestedTokenAmounts()).toEqual([amountAndCurrency.Amount]);
    });

    it.each(['applePayNotSupported', 'applePayPaymentsNotAvailable'])(
        'tells the modal the device cannot run apple pay on %s',
        async (code) => {
            const handles = getMockedWalletHandles();
            handles.initialize = vi.fn().mockRejectedValue({ error: { code } });

            const { result, applePayModalHandles } = renderApplePay({ handles });

            await initialize(result.current.initialize);

            await waitFor(() => expect(applePayModalHandles.onMountFailure).toHaveBeenCalled());
            expect(tracePaymentError).not.toHaveBeenCalled();
        }
    );

    it('swallows any other initialization error without reporting a mount failure', async () => {
        const handles = getMockedWalletHandles();
        handles.initialize = vi.fn().mockRejectedValue({ error: { code: 'card_declined' } });

        const { result, applePayModalHandles } = renderApplePay({ handles });

        await initialize(result.current.initialize);
        await waitFor(() => expect(result.current.initializing).toBe(false));

        expect(applePayModalHandles.onMountFailure).not.toHaveBeenCalled();
        expect(tracePaymentError).not.toHaveBeenCalled();
    });

    it('removes its listeners on reset', async () => {
        const { result, removed } = renderApplePay();

        await initialize(result.current.initialize);
        await waitFor(() => expect(result.current.initializing).toBe(false));

        act(() => result.current.reset());

        expect(removed).toEqual(
            expect.arrayContaining([
                'apple-pay-authorized',
                'apple-pay-clicked',
                'apple-pay-failed',
                'apple-pay-cancelled',
            ])
        );
    });

    it('charges only once even if authorization fires twice', async () => {
        const { result, fire, onChargeable } = renderApplePay();

        await initialize(result.current.initialize);
        await waitFor(() => expect(result.current.initializing).toBe(false));

        await act(async () => {
            await fire('apple-pay-authorized');
            await fire('apple-pay-authorized');
        });

        expect(onChargeable).toHaveBeenCalledTimes(1);
    });

    it('stops listening for authorization after a reset', async () => {
        const { result, isSubscribed } = renderApplePay();

        await initialize(result.current.initialize);
        await waitFor(() => expect(result.current.initializing).toBe(false));

        act(() => result.current.reset());

        expect(isSubscribed('apple-pay-authorized')).toBe(false);
    });
});
