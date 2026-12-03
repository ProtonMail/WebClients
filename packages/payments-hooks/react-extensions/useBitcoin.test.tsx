import { act, renderHook } from '@testing-library/react';

import { getMaxBitcoinAmount } from '@proton/payments/core/amount-limits';
import { createToken, getTokenStatusV5 } from '@proton/payments/core/api/api';
import { PAYMENT_TOKEN_STATUS } from '@proton/payments/core/constants';
import type { AmountAndCurrency } from '@proton/payments/core/interface';
import { flushPromises } from '@proton/test-api/flush-promises';
import { addApiMock, addApiResolver, apiMock } from '@proton/test-api/vitest/api';

import useBitcoin, { BITCOIN_POLLING_INTERVAL } from './useBitcoin';

vi.mock('@proton/shared/lib/vpn/vpnServers', () => ({
    VPN_SERVERS: {
        free: { servers: 10, countries: 2000 },
        paid: { servers: 1700, countries: 63 },
    },
}));

const onTokenValidated = vi.fn();

beforeEach(() => {
    vi.clearAllMocks();
});

it('should render', () => {
    const amountAndCurrency: AmountAndCurrency = {
        Amount: 1000,
        Currency: 'EUR',
    };

    const { result } = renderHook(() =>
        useBitcoin({
            api: apiMock,
            onTokenValidated,
            enablePolling: true,
            ...amountAndCurrency,
        })
    );

    expect(result.current).toBeDefined();
});

it('should request the token', async () => {
    const amountAndCurrency: AmountAndCurrency = {
        Amount: 1000,
        Currency: 'EUR',
    };

    const { result } = renderHook(() =>
        useBitcoin({
            api: apiMock,
            onTokenValidated,
            enablePolling: true,
            ...amountAndCurrency,
        })
    );

    await act(() => result.current.request());

    expect(apiMock).toHaveBeenCalledTimes(1);
});

it('should not request the token automatically', () => {
    const amountAndCurrency: AmountAndCurrency = {
        Amount: 1000,
        Currency: 'EUR',
    };

    const { rerender } = renderHook(
        ({ amountAndCurrency }) =>
            useBitcoin({
                api: apiMock,
                onTokenValidated,
                enablePolling: true,
                ...amountAndCurrency,
            }),
        {
            initialProps: {
                amountAndCurrency,
            },
        }
    );

    expect(apiMock).toHaveBeenCalledTimes(0);

    rerender({
        amountAndCurrency: {
            Amount: 2000,
            Currency: 'USD',
        },
    });

    expect(apiMock).toHaveBeenCalledTimes(0);
});

it('should not request the token if the amount is too low', async () => {
    const amountAndCurrency: AmountAndCurrency = {
        Amount: 100,
        Currency: 'EUR',
    };

    const { result } = renderHook(() =>
        useBitcoin({
            api: apiMock,
            onTokenValidated,
            enablePolling: true,
            ...amountAndCurrency,
        })
    );

    await act(() => result.current.request());

    expect(apiMock).toHaveBeenCalledTimes(0);
});

it('should not request the token if the amount is too high', async () => {
    const amountAndCurrency: AmountAndCurrency = {
        Amount: getMaxBitcoinAmount('EUR') + 1000,
        Currency: 'EUR',
    };

    const { result } = renderHook(() =>
        useBitcoin({
            api: apiMock,
            onTokenValidated,
            enablePolling: true,
            ...amountAndCurrency,
        })
    );

    await act(() => result.current.request());

    expect(apiMock).toHaveBeenCalledTimes(0);
});

describe('', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('should not request if the token exists and amount and currency are the same', async () => {
        const amountAndCurrency: AmountAndCurrency = {
            Amount: 1000,
            Currency: 'EUR',
        };

        addApiMock(createToken({} as any).url, () => ({
            Code: 1000,
            Token: 'Token-12345',
            Status: 0,
            Data: {
                CoinAddress: 'some-btc-address',
                CoinAmount: 0.000789,
                CoinType: 6,
                CoinAddressReused: false,
            },
        }));

        const { result } = renderHook(() =>
            useBitcoin({
                api: apiMock,
                onTokenValidated,
                enablePolling: true,
                ...amountAndCurrency,
            })
        );

        await act(() => result.current.request());
        vi.runAllTicks();

        expect(apiMock).toHaveBeenCalledTimes(1);

        await act(() => result.current.request());
        vi.runAllTicks();
        expect(apiMock).toHaveBeenCalledTimes(1);
    });

    it('should stop polling when enablePolling is set to false', async () => {
        const amountAndCurrency: AmountAndCurrency = {
            Amount: 1000,
            Currency: 'EUR',
        };

        addApiMock(createToken({} as any).url, () => ({
            Code: 1000,
            Token: 'Token-12345',
            Status: 0,
            Data: {
                CoinAddress: 'some-btc-address',
                CoinAmount: 0.000789,
                CoinType: 6,
                CoinAddressReused: false,
            },
        }));

        addApiMock(getTokenStatusV5('Token-12345').url, () => ({
            Code: 1000,
            Status: PAYMENT_TOKEN_STATUS.PENDING,
        }));

        const { result, rerender } = renderHook(
            ({ enablePolling }) =>
                useBitcoin({
                    api: apiMock,
                    onTokenValidated,
                    enablePolling,
                    ...amountAndCurrency,
                }),
            {
                initialProps: {
                    enablePolling: true,
                },
            }
        );

        await act(() => result.current.request());
        expect(apiMock).toHaveBeenCalledTimes(1); // getting the token

        vi.advanceTimersByTime(BITCOIN_POLLING_INTERVAL);
        await flushPromises();
        expect(apiMock).toHaveBeenCalledTimes(2); // checking the token for the first time

        rerender({
            enablePolling: false,
        });

        vi.advanceTimersByTime(BITCOIN_POLLING_INTERVAL);
        await flushPromises();
        expect(apiMock).toHaveBeenCalledTimes(2); // checking the token for the second time must not happen after polling was disabled

        vi.advanceTimersByTime(BITCOIN_POLLING_INTERVAL);
        await flushPromises();
        expect(apiMock).toHaveBeenCalledTimes(2); // checking the token for the second time must not happen after polling was disabled
    });

    it('should stop polling when the token is invalid', async () => {
        const amountAndCurrency: AmountAndCurrency = {
            Amount: 1000,
            Currency: 'EUR',
        };

        addApiMock(createToken({} as any).url, () => ({
            Code: 1000,
            Token: 'Token-12345',
            Status: 0,
            Data: {
                CoinAddress: 'some-btc-address',
                CoinAmount: 0.000789,
                CoinType: 6,
                CoinAddressReused: false,
            },
        }));

        let resolvers: ReturnType<typeof addApiResolver>;
        const updateResolvers = () => {
            resolvers = addApiResolver(getTokenStatusV5('Token-12345').url);
        };
        updateResolvers();

        const resolveToken = () =>
            resolvers.resolve({
                Code: 1000,
                Status: PAYMENT_TOKEN_STATUS.PENDING,
            });

        const rejectToken = () =>
            resolvers.reject({
                status: 400,
            });

        const { result } = renderHook(
            ({ enablePolling }) =>
                useBitcoin({
                    api: apiMock,
                    onTokenValidated,
                    enablePolling,
                    ...amountAndCurrency,
                }),
            {
                initialProps: {
                    enablePolling: true,
                },
            }
        );

        await act(() => result.current.request());
        expect(apiMock).toHaveBeenCalledTimes(1); // getting the token

        updateResolvers();
        await vi.advanceTimersByTimeAsync(BITCOIN_POLLING_INTERVAL);
        resolveToken();
        expect(apiMock).toHaveBeenCalledTimes(2); // checking the token for the first time

        updateResolvers();
        await vi.advanceTimersByTimeAsync(BITCOIN_POLLING_INTERVAL);
        rejectToken();
        expect(apiMock).toHaveBeenCalledTimes(3); // checking the token for the second time

        updateResolvers();
        await vi.advanceTimersByTimeAsync(BITCOIN_POLLING_INTERVAL);
        resolveToken();
        // because of the rejection last time, the next call should never happen, the script must exit from the loop
        expect(apiMock).toHaveBeenCalledTimes(3);
    });

    it('should have awaitingBitcoinPayment === true when the token is created', async () => {
        addApiMock(createToken({} as any).url, () => ({
            Code: 1000,
            Token: 'Token-12345',
            Status: 0,
            Data: {
                CoinAddress: 'some-btc-address',
                CoinAmount: 0.000789,
                CoinType: 6,
                CoinAddressReused: false,
            },
        }));

        const { result } = renderHook(() =>
            useBitcoin({
                api: apiMock,
                onTokenValidated,
                enablePolling: true,
                Amount: 1000,
                Currency: 'USD',
            })
        );

        expect(result.current.awaitingBitcoinPayment).toBe(false);

        await act(() => result.current.request());
        vi.runAllTicks();

        expect(result.current.awaitingBitcoinPayment).toBe(true);
    });

    it('should set awaitingBitcoinPayment to false when the token is validated', async () => {
        addApiMock(createToken({} as any).url, () => ({
            Code: 1000,
            Token: 'Token-12345',
            Status: 0,
            Data: {
                CoinAddress: 'some-btc-address',
                CoinAmount: 0.000789,
                CoinType: 6,
                CoinAddressReused: false,
            },
        }));

        const { result } = renderHook(() =>
            useBitcoin({
                api: apiMock,
                onTokenValidated,
                enablePolling: true,
                Amount: 1000,
                Currency: 'USD',
            })
        );

        await act(() => result.current.request());
        expect(result.current.awaitingBitcoinPayment).toBe(true);

        addApiMock(getTokenStatusV5('Token-12345').url, () => ({
            Code: 1000,
            Status: PAYMENT_TOKEN_STATUS.CHARGEABLE,
        }));

        // In act, so the polling loop's state update renders before the assertion
        await act(async () => {
            vi.advanceTimersByTime(BITCOIN_POLLING_INTERVAL);
            await flushPromises();
        });

        expect(result.current.awaitingBitcoinPayment).toBe(false);
    });
});

const PRESET_AMOUNT = 5000;
const CHOSEN_AMOUNT = 10000;

const tokenFor = (amount: number) => ({
    Code: 1000,
    Token: `token-${amount}`,
    Status: 0,
    Data: { CoinAddress: `address-${amount}`, CoinAmount: amount / 1000000 },
});

const deferBitcoinTokenRequests = () => {
    const pending = new Map<number, { resolve: (value: unknown) => void; reject: (error: unknown) => void }>();
    addApiMock('payments/v5/tokens', ({ data }) => {
        return new Promise((resolve, reject) => pending.set(data.Amount, { resolve, reject }));
    });
    return {
        resolve: async (amount: number) => {
            await act(async () => pending.get(amount)?.resolve(tokenFor(amount)));
        },
        reject: async (amount: number) => {
            await act(async () => pending.get(amount)?.reject(new Error('Payment processor temporarily unavailable')));
        },
    };
};

const getRequestedTokenAmounts = () =>
    apiMock.mock.calls
        .map(([request]) => request)
        .filter((request) => request.url === 'payments/v5/tokens')
        .map((request) => request.data.Amount);

const renderBitcoin = () =>
    renderHook(
        ({ Amount }) =>
            useBitcoin({
                api: apiMock,
                onTokenValidated: vi.fn(),
                enablePolling: false,
                Amount,
                Currency: 'CHF',
            }),
        { initialProps: { Amount: PRESET_AMOUNT } }
    );

const requestPresetThenChosenAmount = async (rendered: ReturnType<typeof renderBitcoin>) => {
    act(() => {
        void rendered.result.current.request();
    });
    rendered.rerender({ Amount: CHOSEN_AMOUNT });
    act(() => {
        void rendered.result.current.request();
    });
};

describe('token requests while the amount changes', () => {
    it('shows the address of the latest amount when the token of an earlier amount answers last', async () => {
        const tokens = deferBitcoinTokenRequests();
        const rendered = renderBitcoin();

        await requestPresetThenChosenAmount(rendered);

        expect(getRequestedTokenAmounts()).toEqual([PRESET_AMOUNT, CHOSEN_AMOUNT]);

        await tokens.resolve(CHOSEN_AMOUNT);
        await tokens.resolve(PRESET_AMOUNT);

        expect(rendered.result.current.model).toMatchObject({
            amount: CHOSEN_AMOUNT,
            token: `token-${CHOSEN_AMOUNT}`,
            address: `address-${CHOSEN_AMOUNT}`,
        });
        expect(rendered.result.current.error).toBe(false);
    });

    it('ignores the failure of a token request for an amount that changed since', async () => {
        const tokens = deferBitcoinTokenRequests();
        const rendered = renderBitcoin();

        await requestPresetThenChosenAmount(rendered);
        await tokens.resolve(CHOSEN_AMOUNT);
        await tokens.reject(PRESET_AMOUNT);

        expect(rendered.result.current.model).toMatchObject({
            amount: CHOSEN_AMOUNT,
            address: `address-${CHOSEN_AMOUNT}`,
        });
        expect(rendered.result.current.error).toBe(false);
    });

    it('keeps the loaded token when the amount changes back before the token of the other amount answers', async () => {
        const tokens = deferBitcoinTokenRequests();
        const rendered = renderBitcoin();

        act(() => {
            void rendered.result.current.request();
        });
        await tokens.resolve(PRESET_AMOUNT);
        rendered.rerender({ Amount: CHOSEN_AMOUNT });
        act(() => {
            void rendered.result.current.request();
        });
        rendered.rerender({ Amount: PRESET_AMOUNT });
        act(() => {
            void rendered.result.current.request();
        });
        await tokens.resolve(CHOSEN_AMOUNT);

        expect(getRequestedTokenAmounts()).toEqual([PRESET_AMOUNT, CHOSEN_AMOUNT]);
        expect(rendered.result.current.model).toMatchObject({
            amount: PRESET_AMOUNT,
            token: `token-${PRESET_AMOUNT}`,
            address: `address-${PRESET_AMOUNT}`,
        });
        expect(rendered.result.current.loading).toBe(false);
    });

    it('shows the error when the token request of the current amount fails', async () => {
        const tokens = deferBitcoinTokenRequests();
        const rendered = renderBitcoin();

        act(() => {
            void rendered.result.current.request();
        });
        await tokens.reject(PRESET_AMOUNT);

        expect(rendered.result.current.error).toBe(true);
        expect(rendered.result.current.model.token).toBeNull();
    });
});
