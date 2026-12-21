import type { ReactElement } from 'react';

import { act, renderHook, waitFor } from '@testing-library/react';

import type * as Notifications from '@proton/app-context/useNotifications';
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

type ModalHandles = {
    onClick: () => void;
    onAuthorize: () => void;
    onFailure: (error?: any) => void;
    onCancel: () => void;
    on3DSChallenge?: () => void;
    onInitialize?: () => void;
};

type PendingModal = ReactElement<{ type: PAYMENT_METHOD_TYPES; onClose: () => void }>;

const { processors, modalHandles, modals, createNotification } = vi.hoisted(() => {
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
        modalHandles: {} as Record<string, ModalHandles>,
        modals: {
            createModal: vi.fn((_modal?: ReactElement) => 'modal-id'),
            removeModal: vi.fn(),
            hideModal: vi.fn(),
            getModal: vi.fn(),
            modals: [],
        },
        createNotification: vi.fn(),
    };
});

vi.mock('@proton/unleash/useFlag');
vi.mock('@proton/payments/telemetry/telemetry', () => ({ checkoutTelemetry: { reportPayment: vi.fn() } }));
vi.mock('@proton/app-context/useNotifications', async (importOriginal) => {
    const original = await importOriginal<typeof Notifications>();
    return { useNotifications: () => ({ ...original.useNotifications(), createNotification }) };
});
vi.mock('@proton/payments-hooks/payment-processors/useChargebeePaypal', async (importOriginal) => ({
    ...(await importOriginal<object>()),
    useChargebeePaypal: (_props: unknown, deps: { chargebeePaypalModalHandles: ModalHandles }) => {
        modalHandles[PAYMENT_METHOD_TYPES.CHARGEBEE_PAYPAL] = deps.chargebeePaypalModalHandles;
        return processors['chargebee-paypal'];
    },
}));
vi.mock('@proton/payments-hooks/react-extensions/useChargebeeIdeal', async (importOriginal) => ({
    ...(await importOriginal<object>()),
    useChargebeeIdeal: (_props: unknown, deps: { chargebeeIdealModalHandles: ModalHandles }) => {
        modalHandles[PAYMENT_METHOD_TYPES.CHARGEBEE_IDEAL] = deps.chargebeeIdealModalHandles;
        return processors.ideal;
    },
}));
vi.mock('@proton/payments-hooks/payment-processors/useApplePay', async (importOriginal) => ({
    ...(await importOriginal<object>()),
    useApplePay: (_props: unknown, deps: { applePayModalHandles: ModalHandles }) => {
        modalHandles[PAYMENT_METHOD_TYPES.APPLE_PAY] = deps.applePayModalHandles;
        return processors['apple-pay'];
    },
}));
vi.mock('@proton/payments-hooks/payment-processors/useGooglePay', async (importOriginal) => ({
    ...(await importOriginal<object>()),
    useGooglePay: (_props: unknown, deps: { googlePayModalHandles: ModalHandles }) => {
        modalHandles[PAYMENT_METHOD_TYPES.GOOGLE_PAY] = deps.googlePayModalHandles;
        return processors['google-pay'];
    },
}));
vi.mock('./validators/validators', async (importOriginal) => {
    const original = await importOriginal<typeof Validators>();
    return {
        ...original,
        useApplePayDependencies: (...args: Parameters<typeof original.useApplePayDependencies>) => ({
            ...original.useApplePayDependencies(...args),
            canUseApplePay: true,
        }),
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
                withDeprecatedModals(modals),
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

const declined = { error: { code: 'card_declined' } };

const lastModal = () => modals.createModal.mock.lastCall![0] as PendingModal;

beforeEach(() => {
    vi.clearAllMocks();
    Object.keys(modalHandles).forEach((method) => delete modalHandles[method]);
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
        const { onFailure, onCancel, onAuthorize } = modalHandles[method];

        act(() => {
            onFailure();
            onCancel();
            onAuthorize();
        });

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

    it('opens a pending modal of its own type on click', async () => {
        await renderFacade();

        act(() => modalHandles[method].onClick());

        expect(modals.createModal).toHaveBeenCalledTimes(1);
        expect(lastModal().props.type).toBe(method);
    });
});

it.each([
    [PAYMENT_METHOD_TYPES.CHARGEBEE_PAYPAL, false],
    [PAYMENT_METHOD_TYPES.CHARGEBEE_IDEAL, false],
    [PAYMENT_METHOD_TYPES.APPLE_PAY, true],
    [PAYMENT_METHOD_TYPES.GOOGLE_PAY, true],
] as const)('%s shows a failure before any click: %s', async (method, showsError) => {
    await renderFacade();

    act(() => modalHandles[method].onFailure(declined));

    expect(createNotification).toHaveBeenCalledTimes(showsError ? 1 : 0);
});

it('hides the Google Pay pending modal on a 3DS challenge and keeps the attempt armed', async () => {
    await renderFacade();
    const googlePay = modalHandles[PAYMENT_METHOD_TYPES.GOOGLE_PAY];

    act(() => googlePay.onClick());
    act(() => googlePay.on3DSChallenge!());

    expect(modals.removeModal).toHaveBeenCalledWith('modal-id');

    act(() => googlePay.onFailure(declined));

    expect(createNotification).toHaveBeenCalledTimes(1);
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

it('re-initializes Apple Pay when its pending modal closes', async () => {
    const { select } = await renderFacade();
    select(PAYMENT_METHOD_TYPES.APPLE_PAY);

    act(() => modalHandles[PAYMENT_METHOD_TYPES.APPLE_PAY].onClick());
    act(() => lastModal().props.onClose());

    expect(initializeCalls()).toEqual({ 'apple-pay': 2 });
});

it('does not re-initialize PayPal when the Apple Pay pending modal closes', async () => {
    const { select } = await renderFacade();
    select(PAYMENT_METHOD_TYPES.CHARGEBEE_PAYPAL);

    act(() => modalHandles[PAYMENT_METHOD_TYPES.APPLE_PAY].onClick());
    act(() => lastModal().props.onClose());

    expect(initializeCalls()).toEqual({ 'chargebee-paypal': 1 });
});
