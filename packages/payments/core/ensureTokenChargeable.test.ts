// @vitest-environment happy-dom
import type { Mock } from 'vitest';

import type { ChargebeeButtonEvent, ChargebeeButtonType } from '@proton/chargebee/lib/types';

import { PAYMENT_METHOD_TYPES, PAYMENT_TOKEN_STATUS } from './constants';
import {
    type EnsureTokenChargeableTranslations,
    ensureTokenChargeable,
    ensureTokenChargeableV5,
} from './ensureTokenChargeable';
import type { ChargebeeFetchedPaymentToken, ChargebeeIframeEvents } from './interface';

let tab: { closed: boolean; close: () => any };

const translations: EnsureTokenChargeableTranslations = {
    processAbortedError: 'Process aborted',
    paymentProcessCanceledError: 'Payment process canceled',
    paymentProcessFailedError: 'Payment process failed',
    paymentProcessConsumedError: 'Payment process consumed',
    paymentProcessNotSupportedError: 'Payment process not supported',
    unknownPaymentTokenStatusError: 'Unknown payment token status',
    tabClosedError: 'Tab closed',
};

describe('process', () => {
    const ApprovalURL = 'https://example.proton.me';
    const ReturnHost = 'https://return.proton.me';
    const Token = 'some-payment-token-222';
    let api: Mock;
    let signal: AbortSignal;

    beforeEach(() => {
        vi.clearAllMocks();
        tab = { closed: false, close: vi.fn() };
        vi.spyOn(window, 'open').mockReturnValue(tab as any);
        vi.spyOn(window, 'removeEventListener');
        vi.spyOn(window, 'addEventListener');

        api = vi.fn();
        signal = {
            aborted: false,
            reason: null,
            onabort: vi.fn(),
            throwIfAborted: vi.fn(),
            addEventListener: vi.fn(),
            removeEventListener: vi.fn(),
            dispatchEvent: vi.fn(),
        };
    });

    it('should open the ApprovalURL', () => {
        tab.closed = true; // prevents the test from hanging because of an unhandled promise
        ensureTokenChargeable({ api, ApprovalURL, ReturnHost, signal, Token }, translations).catch(() => {});

        expect(window.open).toHaveBeenCalledWith(ApprovalURL);
    });

    it('should add abort listener to the signal', async () => {
        const promise = ensureTokenChargeable({ api, ApprovalURL, ReturnHost, signal, Token }, translations);

        expect(signal.addEventListener).toHaveBeenCalledTimes(1);
        const signalAddEventListenerMock = signal.addEventListener as Mock;
        expect(signalAddEventListenerMock.mock.lastCall![0]).toEqual('abort');
        expect(typeof signalAddEventListenerMock.mock.lastCall![1]).toBe('function');

        expect(window.addEventListener).toHaveBeenCalledTimes(1);
        const windowAddEventListenerMock = window.addEventListener as Mock;
        expect(windowAddEventListenerMock.mock.lastCall![0]).toEqual('message');
        expect(typeof windowAddEventListenerMock.mock.lastCall![1]).toEqual('function');
        const onMessage = windowAddEventListenerMock.mock.lastCall![1];

        const abort = signalAddEventListenerMock.mock.lastCall![1];

        abort();

        expect(window.removeEventListener).toHaveBeenCalledWith('message', onMessage, false);
        expect(signal.removeEventListener).toHaveBeenCalledWith('abort', abort);
        expect(tab.close).toHaveBeenCalled();
        await expect(promise).rejects.toEqual(new Error('Process aborted'));
    });

    it('should resolve if Status is STATUS_CHARGEABLE', async () => {
        tab.closed = true;
        api.mockResolvedValue({
            Status: PAYMENT_TOKEN_STATUS.CHARGEABLE,
        });

        const promise = ensureTokenChargeable({ api, ApprovalURL, ReturnHost, signal, Token }, translations);

        await expect(promise).resolves.toEqual(undefined);
    });

    it.each([
        PAYMENT_TOKEN_STATUS.PENDING,
        PAYMENT_TOKEN_STATUS.FAILED,
        PAYMENT_TOKEN_STATUS.CONSUMED,
        PAYMENT_TOKEN_STATUS.NOT_SUPPORTED,
    ])('should reject if Status is %s', async (Status) => {
        tab.closed = true;
        api.mockResolvedValue({
            Status,
        });

        const promise = ensureTokenChargeable({ api, ApprovalURL, ReturnHost, signal, Token }, translations);

        await expect(promise).rejects.toEqual({ tryAgain: true });
    });

    it('should re-try to confirm until the tab is closed', async () => {
        api.mockResolvedValue({
            Status: PAYMENT_TOKEN_STATUS.CHARGEABLE,
        });

        const delayListening = 10;
        const promise = ensureTokenChargeable(
            { api, ApprovalURL, ReturnHost, signal, Token },
            translations,
            delayListening
        );

        tab.closed = true;

        await expect(promise).resolves.toEqual(undefined);
    });
});

const threeDsEventNames = {
    'three-ds-success': 'onThreeDsSuccess',
    'three-ds-failure': 'onThreeDsFailure',
    'card-verification-success': 'onCardVeririfcationSuccess',
    'card-verification-failure': 'onCardVeririfcationFailure',
} as const satisfies Record<string, keyof ChargebeeIframeEvents>;

type EventName = keyof typeof threeDsEventNames | 'google-pay-authorized' | 'google-pay-failed';

const getFakeEvents = () => {
    const subscriptions: EventName[] = [];
    const listeners = new Map<EventName, (payload: unknown) => void>();
    const subscribe = (name: EventName) => (callback: (payload: unknown) => void) => {
        subscriptions.push(name);
        listeners.set(name, callback);
        return () => {
            listeners.delete(name);
        };
    };
    const events = {
        ...Object.fromEntries(
            Object.entries(threeDsEventNames).map(([name, legacyName]) => [legacyName, subscribe(name as EventName)])
        ),
        onMethodEvent: (
            iframeType: ChargebeeButtonType,
            event: ChargebeeButtonEvent,
            callback: (payload: unknown) => void
        ) => subscribe(`${iframeType}-${event}` as EventName)(callback),
    } as unknown as ChargebeeIframeEvents;

    return { events, subscriptions, listeners, fire: (name: EventName) => listeners.get(name)!({}) };
};

describe('ensureTokenChargeableV5', () => {
    const token: ChargebeeFetchedPaymentToken = {
        PaymentToken: 'token',
        v: 5,
        Amount: 1000,
        Currency: 'EUR',
        type: PAYMENT_METHOD_TYPES.GOOGLE_PAY,
        chargeable: false,
        authorized: false,
        approvalUrl: 'https://approval.proton.me',
    };
    let approvalTab: { closed: boolean; close: Mock };

    const start = () => {
        const fake = getFakeEvents();
        const onError = vi.fn();
        const api = vi.fn().mockResolvedValue({ Status: PAYMENT_TOKEN_STATUS.CHARGEABLE });
        const promise = ensureTokenChargeableV5({
            token,
            events: fake.events,
            api,
            signal: new AbortController().signal,
            translations,
            onError,
        });
        return { ...fake, onError, promise };
    };

    beforeEach(() => {
        vi.useFakeTimers();
        approvalTab = {
            closed: false,
            close: vi.fn(() => {
                approvalTab.closed = true;
            }),
        };
        vi.spyOn(window, 'open').mockReturnValue(approvalTab as unknown as Window);
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.restoreAllMocks();
    });

    it('opens the approval tab and subscribes to every 3DS outcome', () => {
        const { subscriptions } = start();

        expect(window.open).toHaveBeenCalledWith(token.approvalUrl);
        expect([...subscriptions].sort()).toEqual([
            'card-verification-failure',
            'card-verification-success',
            'google-pay-authorized',
            'google-pay-failed',
            'three-ds-failure',
            'three-ds-success',
        ]);
    });

    it.each<EventName>(['three-ds-failure', 'card-verification-failure', 'google-pay-failed'])(
        '%s rejects, reports a 3DS failure, closes the tab and unsubscribes',
        async (event) => {
            const { fire, listeners, onError, promise } = start();

            fire(event);

            await expect(promise).rejects.toBeUndefined();
            await vi.advanceTimersByTimeAsync(0);
            expect(onError).toHaveBeenCalledTimes(1);
            expect(onError).toHaveBeenCalledWith({ threeDsFailure: true });
            expect(approvalTab.close).toHaveBeenCalled();
            expect(listeners.size).toBe(0);
        }
    );

    it.each<EventName>(['three-ds-success', 'card-verification-success', 'google-pay-authorized'])(
        '%s closes the tab, unsubscribes and resolves once the token is chargeable',
        async (event) => {
            const { fire, listeners, onError, promise } = start();

            fire(event);
            await vi.advanceTimersByTimeAsync(0);

            expect(approvalTab.close).toHaveBeenCalled();
            expect(listeners.size).toBe(0);

            await vi.advanceTimersByTimeAsync(1000);
            await expect(promise).resolves.toBeUndefined();
            expect(onError).not.toHaveBeenCalled();
        }
    );
});
