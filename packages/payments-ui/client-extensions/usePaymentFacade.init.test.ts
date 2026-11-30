import { act, renderHook, waitFor } from '@testing-library/react';

import { componentWrapper } from '@proton/components/testing/hocs/helpers';
import { withApi } from '@proton/components/testing/with-api';
import { withAuthentication } from '@proton/components/testing/with-authentication';
import { withConfig } from '@proton/components/testing/with-config';
import { withDeprecatedModals } from '@proton/components/testing/with-deprecated-modals';
import { withNotifications } from '@proton/components/testing/with-notifications';
import { withReduxStore } from '@proton/components/testing/with-redux-store';
import { Autopay, PAYMENT_METHOD_TYPES } from '@proton/payments/core/constants';
import type { Currency, PlainPaymentMethodType, SavedPaymentMethod } from '@proton/payments/core/interface';
import { checkoutTelemetry } from '@proton/payments/telemetry/telemetry';
import { MOCK_PAYMENT_STATUS, mockPaymentMethods, mockPaymentStatus } from '@proton/payments/testing/api-endpoints';
import { APPS } from '@proton/shared/lib/constants';
import { useFlag } from '@proton/unleash/useFlag';

import { usePaymentFacade } from './usePaymentFacade';
import type * as Validators from './validators/validators';

type Reporters = {
    onPaymentFailure: () => void;
    onVerificationCancelled: () => void;
    onVerificationSuccess: () => void;
    onQrPendingModalClosed?: () => void;
};

const { processors, reporters } = vi.hoisted(() => {
    const makeProcessor = (type: string) => ({
        meta: { type },
        reset: vi.fn(),
        initialize: vi.fn((_signal: AbortSignal) => Promise.resolve()),
    });
    return {
        processors: {
            'chargebee-paypal': makeProcessor('chargebee-paypal'),
            ideal: makeProcessor('ideal'),
            'apple-pay': makeProcessor('apple-pay'),
            'google-pay': makeProcessor('google-pay'),
        },
        reporters: {} as Record<string, Reporters>,
    };
});

vi.mock('@proton/unleash/useFlag');
vi.mock('@proton/payments/telemetry/telemetry', () => ({ checkoutTelemetry: { reportPayment: vi.fn() } }));
vi.mock('@proton/payments-hooks/payment-processors/useChargebeePaypal', async (importOriginal) => ({
    ...(await importOriginal<object>()),
    useChargebeePaypal: () => processors['chargebee-paypal'],
}));
vi.mock('@proton/payments-hooks/react-extensions/useChargebeeIdeal', async (importOriginal) => ({
    ...(await importOriginal<object>()),
    useChargebeeIdeal: () => processors.ideal,
}));
vi.mock('@proton/payments-hooks/payment-processors/useApplePay', async (importOriginal) => ({
    ...(await importOriginal<object>()),
    useApplePay: () => processors['apple-pay'],
}));
vi.mock('@proton/payments-hooks/payment-processors/useGooglePay', async (importOriginal) => ({
    ...(await importOriginal<object>()),
    useGooglePay: () => processors['google-pay'],
}));
vi.mock('./validators/validators', async (importOriginal) => {
    const original = await importOriginal<typeof Validators>();
    return {
        ...original,
        useChargebeePaypalHandles: (callbacks: Reporters) => {
            reporters[PAYMENT_METHOD_TYPES.CHARGEBEE_PAYPAL] = callbacks;
            return original.useChargebeePaypalHandles(callbacks);
        },
        useChargebeeIdealHandles: (callbacks: Reporters) => {
            reporters[PAYMENT_METHOD_TYPES.CHARGEBEE_IDEAL] = callbacks;
            return original.useChargebeeIdealHandles(callbacks);
        },
        useApplePayDependencies: (...args: Parameters<typeof original.useApplePayDependencies>) => {
            reporters[PAYMENT_METHOD_TYPES.APPLE_PAY] = args[1];
            return { ...original.useApplePayDependencies(...args), canUseApplePay: true };
        },
        useGooglePayDependencies: (...args: Parameters<typeof original.useGooglePayDependencies>) => {
            reporters[PAYMENT_METHOD_TYPES.GOOGLE_PAY] = args[1];
            return original.useGooglePayDependencies(...args);
        },
    };
});

const savedMethod = (Type: SavedPaymentMethod['Type'], ID: string) =>
    ({ ID, Type, Order: 1, Autopay: Autopay.ENABLE, Details: {} }) as SavedPaymentMethod;

const checkResult = {
    AmountDue: 5000,
    Currency: 'EUR',
    Cycle: 12,
    requestData: { Plans: {} },
} as unknown as Parameters<typeof usePaymentFacade>[0]['checkResult'];

const renderFacade = async (saved: SavedPaymentMethod[] = []) => {
    vi.mocked(useFlag).mockImplementation((flag) => ['SepaPayments', 'SepaPaymentsB2C', 'EnableIdeal'].includes(flag));
    mockPaymentStatus();
    mockPaymentMethods({ PaymentMethods: saved });

    const rendered = renderHook(
        ({ amount, currency }: { amount: number; currency: Currency }) =>
            usePaymentFacade({
                amount,
                currency,
                flow: 'subscription',
                onChargeable: vi.fn(),
                paymentStatus: { ...MOCK_PAYMENT_STATUS, CountryCode: 'NL' },
                billingAddress: { CountryCode: 'NL' },
                product: APPS.PROTONACCOUNT,
                telemetryContext: 'other',
                checkResult,
            }),
        {
            initialProps: { amount: 5000, currency: 'EUR' as Currency },
            wrapper: componentWrapper(
                withConfig(),
                withReduxStore(),
                withNotifications(),
                withApi(),
                withDeprecatedModals(),
                withAuthentication()
            ),
        }
    );
    await waitFor(() => expect(rendered.result.current.methods.loading).toBe(false));
    Object.values(processors).forEach(({ reset, initialize }) => {
        reset.mockClear();
        initialize.mockClear();
    });

    const select = (value: string) =>
        act(() => {
            rendered.result.current.methods.selectMethod(value);
        });

    return { ...rendered, select };
};

const initializeCalls = () =>
    Object.fromEntries(
        Object.entries(processors)
            .filter(([, { initialize }]) => initialize.mock.calls.length > 0)
            .map(([type, { initialize }]) => [type, initialize.mock.calls.length])
    );

const lastSignal = (processor: (typeof processors)[keyof typeof processors]) =>
    processor.initialize.mock.calls.at(-1)![0];

const initializedMethods = [
    [PAYMENT_METHOD_TYPES.CHARGEBEE_PAYPAL, 'chargebee-paypal'],
    [PAYMENT_METHOD_TYPES.CHARGEBEE_IDEAL, 'ideal'],
    [PAYMENT_METHOD_TYPES.APPLE_PAY, 'apple-pay'],
    [PAYMENT_METHOD_TYPES.GOOGLE_PAY, 'google-pay'],
] as const;

beforeEach(() => {
    vi.clearAllMocks();
    Object.keys(reporters).forEach((method) => delete reporters[method]);
});

it('offers every method whose initialization is under test', async () => {
    const { result } = await renderFacade();

    expect(result.current.methods.newMethods.map(({ type }) => type)).toEqual(
        expect.arrayContaining(initializedMethods.map(([method]) => method))
    );
});

describe.each(initializedMethods)('new %s', (method, processorKey) => {
    const processor = processors[processorKey];

    it('resets then initializes its processor once when selected', async () => {
        const { select } = await renderFacade();

        select(method);

        expect(initializeCalls()).toEqual({ [processorKey]: 1 });
        expect(processor.reset).toHaveBeenCalledTimes(1);
        expect(processor.reset.mock.invocationCallOrder[0]).toBeLessThan(
            processor.initialize.mock.invocationCallOrder[0]
        );
    });

    it('aborts and re-initializes when the amount changes', async () => {
        const { select, rerender } = await renderFacade();
        select(method);
        const firstSignal = lastSignal(processor);

        rerender({ amount: 10000, currency: 'EUR' });

        expect(firstSignal.aborted).toBe(true);
        expect(processor.initialize).toHaveBeenCalledTimes(2);
        expect(lastSignal(processor).aborted).toBe(false);
    });

    it('aborts when another method is selected', async () => {
        const { select } = await renderFacade();
        select(method);
        const signal = lastSignal(processor);

        select(PAYMENT_METHOD_TYPES.CHARGEBEE_CARD);

        expect(signal.aborted).toBe(true);
        expect(initializeCalls()).toEqual({ [processorKey]: 1 });
    });

    it('aborts when initialization fails', async () => {
        processor.initialize.mockRejectedValueOnce(new Error('init failed'));
        const { select } = await renderFacade();

        select(method);

        await waitFor(() => expect(lastSignal(processor).aborted).toBe(true));
    });

    it('reports telemetry with its own method type', async () => {
        await renderFacade();
        const { onPaymentFailure, onVerificationCancelled, onVerificationSuccess } = reporters[method];

        onPaymentFailure();
        onVerificationCancelled();
        onVerificationSuccess();

        expect(
            vi
                .mocked(checkoutTelemetry.reportPayment)
                .mock.calls.map(([{ stage, paymentMethodType }]) => [stage, paymentMethodType])
        ).toEqual([
            ['payment_declined', method],
            ['verification_rejected_by_user', method],
            ['verification_success', method],
        ]);
    });
});

const methodsOfferedInUsd = initializedMethods.filter(([method]) => method !== PAYMENT_METHOD_TYPES.CHARGEBEE_IDEAL);

it.each(methodsOfferedInUsd)(
    'aborts and re-initializes new %s when the currency changes',
    async (method, processorKey) => {
        const processor = processors[processorKey];
        const { select, rerender } = await renderFacade();
        select(method);
        const firstSignal = lastSignal(processor);

        rerender({ amount: 5000, currency: 'USD' });

        expect(firstSignal.aborted).toBe(true);
        expect(processor.initialize).toHaveBeenCalledTimes(2);
    }
);

it.each([
    PAYMENT_METHOD_TYPES.CHARGEBEE_CARD,
    PAYMENT_METHOD_TYPES.CHARGEBEE_SEPA_DIRECT_DEBIT,
    PAYMENT_METHOD_TYPES.CHARGEBEE_BITCOIN,
] satisfies PlainPaymentMethodType[])('initializes nothing for new %s', async (method) => {
    const { select } = await renderFacade();

    select(method);

    expect(initializeCalls()).toEqual({});
});

it.each([
    [PAYMENT_METHOD_TYPES.CHARGEBEE_PAYPAL, 'chargebee-paypal'],
    [PAYMENT_METHOD_TYPES.CHARGEBEE_IDEAL, 'ideal'],
] as const)('initializes the processor for a saved %s', async (type, processorKey) => {
    const { select } = await renderFacade([savedMethod(type, 'saved-id')]);

    select(PAYMENT_METHOD_TYPES.CHARGEBEE_CARD);
    select('saved-id');

    expect(initializeCalls()).toEqual({ [processorKey]: 1 });
});

it.each([PAYMENT_METHOD_TYPES.APPLE_PAY, PAYMENT_METHOD_TYPES.GOOGLE_PAY] as const)(
    'initializes nothing for a saved %s',
    async (type) => {
        const { select, result } = await renderFacade([savedMethod(type, 'saved-id')]);

        select(PAYMENT_METHOD_TYPES.CHARGEBEE_CARD);
        select('saved-id');

        expect(result.current.methods.selectedMethod?.value).toBe('saved-id');
        expect(initializeCalls()).toEqual({});
    }
);

it('does not re-initialize PayPal when switching from a saved PayPal to a new one', async () => {
    const { select } = await renderFacade([savedMethod(PAYMENT_METHOD_TYPES.CHARGEBEE_PAYPAL, 'saved-id')]);
    select(PAYMENT_METHOD_TYPES.CHARGEBEE_CARD);
    select('saved-id');

    select(PAYMENT_METHOD_TYPES.CHARGEBEE_PAYPAL);

    expect(initializeCalls()).toEqual({ 'chargebee-paypal': 1 });
});

it('re-initializes Apple Pay when its QR pending modal closes', async () => {
    const { select } = await renderFacade();
    select(PAYMENT_METHOD_TYPES.APPLE_PAY);

    act(() => reporters[PAYMENT_METHOD_TYPES.APPLE_PAY].onQrPendingModalClosed!());

    expect(initializeCalls()).toEqual({ 'apple-pay': 2 });
});

it('does not re-initialize PayPal when the Apple Pay QR pending modal closes', async () => {
    const { select } = await renderFacade();
    select(PAYMENT_METHOD_TYPES.CHARGEBEE_PAYPAL);

    act(() => reporters[PAYMENT_METHOD_TYPES.APPLE_PAY].onQrPendingModalClosed!());

    expect(initializeCalls()).toEqual({ 'chargebee-paypal': 1 });
});
