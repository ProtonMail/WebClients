import { act, renderHook, waitFor } from '@testing-library/react';

import type { ChargebeeButtonEvent } from '@proton/chargebee/lib/types';
import { PAYMENT_TOKEN_STATUS } from '@proton/payments/core/constants';
import type { AmountAndCurrency, ChargebeeIframeEvents, ChargebeeIframeHandles } from '@proton/payments/core/interface';
import { addApiMock, apiMock } from '@proton/test-api/vitest/api';

import { getMockedIframeHandles, mockPostV5Token } from './__mocks__/mock-helpers';
import { useChargebeeIdeal } from './useChargebeeIdeal';

const onMethodEvent = vi.fn<ChargebeeIframeEvents['onMethodEvent']>(() => vi.fn());
const events = { onMethodEvent } as Partial<ChargebeeIframeEvents> as ChargebeeIframeEvents;

const idealSubscriptionsTo = (event: ChargebeeButtonEvent) =>
    onMethodEvent.mock.calls
        .map(([iframeType, name, callback], index) => ({
            iframeType,
            name,
            callback,
            remove: onMethodEvent.mock.results[index].value,
        }))
        .filter(({ iframeType, name }) => iframeType === 'ideal' && name === event);

const tokenCalls = () => apiMock.mock.calls.filter(([config]: any[]) => config?.url === 'payments/v5/tokens');

const renderIdealHook = (amountAndCurrency: AmountAndCurrency, handles: ChargebeeIframeHandles) => {
    const { result, rerender } = renderHook(
        (props: { amountAndCurrency: AmountAndCurrency }) =>
            useChargebeeIdeal({ amountAndCurrency: props.amountAndCurrency }, { api: apiMock, handles, events }),
        { initialProps: { amountAndCurrency } }
    );

    result.current.iframeLoadedRef.current = true;

    return { result, rerender };
};

const initialize = async (initializeIdeal: (abortSignal: AbortSignal) => Promise<void>, abortSignal?: AbortSignal) => {
    await act(async () => {
        await initializeIdeal(abortSignal ?? new AbortController().signal);
    });
};

describe('useChargebeeIdeal', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockPostV5Token({});
    });

    it('should not fetch a payment token when the currency is not supported by iDEAL', async () => {
        const handles = getMockedIframeHandles();
        const { result } = renderIdealHook({ Amount: 999, Currency: 'USD' }, handles);

        await initialize(result.current.initialize);

        expect(tokenCalls()).toHaveLength(0);
        expect(handles.initialize).not.toHaveBeenCalled();
    });

    it('should fetch exactly one payment token once the currency is overridden to EUR', async () => {
        const handles = getMockedIframeHandles();
        const { result, rerender } = renderIdealHook({ Amount: 999, Currency: 'USD' }, handles);

        await initialize(result.current.initialize);
        expect(tokenCalls()).toHaveLength(0);

        rerender({ amountAndCurrency: { Amount: 999, Currency: 'EUR' } });
        await initialize(result.current.initialize);

        expect(tokenCalls()).toHaveLength(1);
        expect(tokenCalls()[0][0].data).toMatchObject({ Currency: 'EUR' });
    });

    it('should request the payment token with the iDEAL payment type', async () => {
        const { result } = renderIdealHook({ Amount: 999, Currency: 'EUR' }, getMockedIframeHandles());

        await initialize(result.current.initialize);

        expect(tokenCalls()).toHaveLength(1);
        expect(tokenCalls()[0][0].data).toEqual({ Amount: 999, Currency: 'EUR', Payment: { Type: 'ideal' } });
    });

    it('should not arm the iframe button before the account holder name is known', async () => {
        const handles = getMockedIframeHandles();
        const { result } = renderIdealHook({ Amount: 999, Currency: 'EUR' }, handles);

        await initialize(result.current.initialize);

        expect(handles.setPaymentIntent).not.toHaveBeenCalled();
        expect(result.current.readyToPay).toBe(false);
    });

    it('should clear the initialization error after a successful retry', async () => {
        const handles = getMockedIframeHandles();
        vi.mocked(handles.initialize).mockRejectedValueOnce(new Error('iframe failure'));

        const { result } = renderIdealHook({ Amount: 999, Currency: 'EUR' }, handles);

        await initialize(result.current.initialize);
        await waitFor(() => expect(result.current.initializationError).toBe(true));

        await initialize(result.current.initialize);
        await waitFor(() => expect(result.current.initializationError).toBe(false));
    });

    it('should send the trimmed account holder name once for a burst of keystrokes', async () => {
        vi.useFakeTimers();

        const handles = getMockedIframeHandles();
        const { result } = renderIdealHook({ Amount: 999, Currency: 'EUR' }, handles);

        await initialize(result.current.initialize);
        vi.mocked(handles.setPaymentIntent).mockClear();

        for (const name of ['J', 'Ja', ' Jan ']) {
            act(() => result.current.setAccountHolderName(name));
        }
        expect(handles.setPaymentIntent).not.toHaveBeenCalled();

        await act(async () => {
            vi.runOnlyPendingTimers();
        });

        expect(handles.setPaymentIntent).toHaveBeenCalledTimes(1);
        expect(handles.setPaymentIntent).toHaveBeenCalledWith(
            'ideal',
            expect.objectContaining({ userName: 'Jan' }),
            expect.anything()
        );
        expect(result.current.readyToPay).toBe(true);

        vi.useRealTimers();
    });

    it('should not send the payment intent before the iframe has finished initializing iDEAL', async () => {
        vi.useFakeTimers();

        const handles = getMockedIframeHandles();
        let finishIframeInitialization = () => {};
        vi.mocked(handles.initialize).mockReturnValueOnce(
            new Promise<void>((resolve) => {
                finishIframeInitialization = resolve;
            })
        );
        const { result } = renderIdealHook({ Amount: 999, Currency: 'EUR' }, handles);

        let initialization: Promise<void> = Promise.resolve();
        await act(async () => {
            initialization = result.current.initialize(new AbortController().signal);
            await vi.advanceTimersByTimeAsync(0);
        });
        act(() => result.current.setAccountHolderName('Jan'));
        await act(async () => {
            await vi.advanceTimersByTimeAsync(1000);
        });
        expect(handles.setPaymentIntent).not.toHaveBeenCalled();

        await act(async () => {
            finishIframeInitialization();
            await initialization;
        });
        await act(async () => {
            await vi.advanceTimersByTimeAsync(1000);
        });
        expect(handles.setPaymentIntent).toHaveBeenCalledTimes(1);
        expect(handles.setPaymentIntent).toHaveBeenCalledWith(
            'ideal',
            expect.objectContaining({ userName: 'Jan' }),
            expect.anything()
        );

        vi.useRealTimers();
    });

    it('should re-arm the iframe button when only the label changes', async () => {
        vi.useFakeTimers();

        const handles = getMockedIframeHandles();
        const { result } = renderIdealHook({ Amount: 999, Currency: 'EUR' }, handles);

        await initialize(result.current.initialize);
        act(() => result.current.setAccountHolderName('Jan'));
        await act(async () => {
            vi.runOnlyPendingTimers();
        });
        expect(result.current.readyToPay).toBe(true);

        act(() => result.current.setButtonLabel('Pay €9.99 now'));
        expect(result.current.readyToPay).toBe(false);

        await act(async () => {
            vi.runOnlyPendingTimers();
        });

        expect(handles.setPaymentIntent).toHaveBeenLastCalledWith(
            'ideal',
            expect.objectContaining({ userName: 'Jan', buttonLabel: 'Pay €9.99 now' }),
            expect.anything()
        );
        expect(result.current.readyToPay).toBe(true);

        vi.useRealTimers();
    });

    it('should surface an initialization error when the debounced name update fails', async () => {
        vi.useFakeTimers();

        const handles = getMockedIframeHandles();
        const { result } = renderIdealHook({ Amount: 999, Currency: 'EUR' }, handles);

        await initialize(result.current.initialize);
        vi.mocked(handles.setPaymentIntent).mockRejectedValueOnce(new Error('iframe failure'));

        act(() => result.current.setAccountHolderName('Jan'));
        await act(async () => {
            vi.runOnlyPendingTimers();
        });

        expect(result.current.initializationError).toBe(true);
        expect(result.current.readyToPay).toBe(false);

        act(() => result.current.setAccountHolderName('Jane'));
        await act(async () => {
            vi.runOnlyPendingTimers();
        });

        expect(result.current.initializationError).toBe(false);
        expect(result.current.readyToPay).toBe(true);
        // the retry reuses the payment token instead of re-initializing
        expect(tokenCalls()).toHaveLength(1);

        vi.useRealTimers();
    });

    it('should clear a stale initialization error when the currency is no longer supported', async () => {
        const handles = getMockedIframeHandles();
        vi.mocked(handles.initialize).mockRejectedValueOnce(new Error('iframe failure'));

        const { result, rerender } = renderIdealHook({ Amount: 999, Currency: 'EUR' }, handles);

        await initialize(result.current.initialize);
        await waitFor(() => expect(result.current.initializationError).toBe(true));

        rerender({ amountAndCurrency: { Amount: 999, Currency: 'USD' } });
        await initialize(result.current.initialize);

        expect(result.current.initializationError).toBe(false);
    });

    it('should not register duplicate iDEAL listeners when the initialization is retried', async () => {
        const handles = getMockedIframeHandles();
        const { result } = renderIdealHook({ Amount: 999, Currency: 'EUR' }, handles);

        await initialize(result.current.initialize);
        await initialize(result.current.initialize);

        const subscriptions = idealSubscriptionsTo('authorized');
        expect(subscriptions).toHaveLength(2);
        expect(subscriptions[0].remove).toHaveBeenCalledTimes(1);
    });

    const bankError = new Error('bank declined');

    it.each([
        { event: 'clicked', modalHandle: 'onClick', args: [] },
        { event: 'cancelled', modalHandle: 'onCancel', args: [] },
        { event: 'failed', modalHandle: 'onFailure', args: [bankError] },
    ] as const)('should forward $event to the modal $modalHandle', async ({ event, modalHandle, args }) => {
        const modalHandles = { onAuthorize: vi.fn(), onCancel: vi.fn(), onClick: vi.fn(), onFailure: vi.fn() };
        const { result } = renderHook(() =>
            useChargebeeIdeal(
                { amountAndCurrency: { Amount: 999, Currency: 'EUR' } },
                { api: apiMock, handles: getMockedIframeHandles(), events, chargebeeIdealModalHandles: modalHandles }
            )
        );
        result.current.iframeLoadedRef.current = true;
        await initialize(result.current.initialize);

        const callback = idealSubscriptionsTo(event).at(-1)!.callback as (error?: unknown) => void;
        callback(bankError);

        expect(modalHandles[modalHandle]).toHaveBeenCalledExactlyOnceWith(...args);
    });

    it('should not report an initialization error when a pending name send races a reset', async () => {
        vi.useFakeTimers();

        const handles = getMockedIframeHandles();
        const { result } = renderIdealHook({ Amount: 999, Currency: 'EUR' }, handles);

        await initialize(result.current.initialize);
        vi.mocked(handles.setPaymentIntent).mockClear();

        act(() => result.current.setAccountHolderName('Jan'));
        result.current.reset();

        await act(async () => {
            vi.runOnlyPendingTimers();
        });

        expect(handles.setPaymentIntent).not.toHaveBeenCalled();
        expect(result.current.initializationError).toBe(false);

        vi.useRealTimers();
    });

    it('should not report an initialization error when the initialization was aborted', async () => {
        const handles = getMockedIframeHandles();
        vi.mocked(handles.initialize).mockRejectedValueOnce(new Error('aborted'));

        const { result } = renderIdealHook({ Amount: 999, Currency: 'EUR' }, handles);

        const abortController = new AbortController();
        abortController.abort();
        await initialize(result.current.initialize, abortController.signal);

        expect(result.current.initializationError).toBe(false);
    });

    describe('after the bank authorizes', () => {
        const eur: AmountAndCurrency = { Amount: 999, Currency: 'EUR' };

        const authorize = async (
            mockTokenStatus: () => { Status: PAYMENT_TOKEN_STATUS },
            abortSignal?: AbortSignal
        ) => {
            addApiMock('payments/v5/tokens/token', mockTokenStatus);
            const modalHandles = { onAuthorize: vi.fn(), onCancel: vi.fn(), onClick: vi.fn(), onFailure: vi.fn() };
            const onChargeable = vi.fn();
            const { result } = renderHook(() =>
                useChargebeeIdeal(
                    { amountAndCurrency: eur, onChargeable },
                    {
                        api: apiMock,
                        handles: getMockedIframeHandles(),
                        events,
                        chargebeeIdealModalHandles: modalHandles,
                    }
                )
            );
            result.current.iframeLoadedRef.current = true;
            await initialize(result.current.initialize, abortSignal);

            const onAuthorized = idealSubscriptionsTo('authorized').at(-1)!.callback as () => Promise<void>;
            await act(async () => {
                await onAuthorized();
            });

            return { modalHandles, onChargeable };
        };

        it('should close the modal and charge when the token is chargeable', async () => {
            const { modalHandles, onChargeable } = await authorize(() => ({ Status: PAYMENT_TOKEN_STATUS.CHARGEABLE }));

            expect(modalHandles.onAuthorize).toHaveBeenCalledTimes(1);
            expect(modalHandles.onFailure).not.toHaveBeenCalled();
            expect(onChargeable).toHaveBeenCalledWith(
                expect.objectContaining({ PaymentToken: 'token', chargeable: true, Amount: 999, Currency: 'EUR' })
            );
        });

        it('should report a failure instead of closing the modal when the token is not chargeable', async () => {
            const { modalHandles, onChargeable } = await authorize(() => ({ Status: PAYMENT_TOKEN_STATUS.FAILED }));

            expect(modalHandles.onFailure).toHaveBeenCalledWith(
                expect.objectContaining({ message: expect.stringContaining('verification failed') })
            );
            expect(modalHandles.onAuthorize).not.toHaveBeenCalled();
            expect(onChargeable).not.toHaveBeenCalled();
        });

        it('should report the request error when the token status request fails', async () => {
            const requestError = new Error('network');
            const { modalHandles, onChargeable } = await authorize(() => {
                throw requestError;
            });

            expect(modalHandles.onFailure).toHaveBeenCalledWith(requestError);
            expect(modalHandles.onAuthorize).not.toHaveBeenCalled();
            expect(onChargeable).not.toHaveBeenCalled();
        });

        it('should not report a failure when the token status request is aborted', async () => {
            const abortController = new AbortController();
            abortController.abort();
            const { modalHandles, onChargeable } = await authorize(() => {
                throw new Error('aborted');
            }, abortController.signal);

            expect(modalHandles.onFailure).not.toHaveBeenCalled();
            expect(modalHandles.onAuthorize).not.toHaveBeenCalled();
            expect(onChargeable).not.toHaveBeenCalled();
        });
    });
});
