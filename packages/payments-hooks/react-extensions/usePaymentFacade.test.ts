import { renderHook } from '@testing-library/react';

import { createPaymentSubscription } from '@proton/payments/core/api/createPaymentSubscription';
import { PAYMENT_METHOD_TYPES } from '@proton/payments/core/constants';
import type { ChargeablePaymentParameters } from '@proton/payments/core/interface';

import { type OperationsSubscriptionData, usePaymentFacade } from './usePaymentFacade';

type ChargeableCallback = (params: ChargeablePaymentParameters, ...savedMethodId: string[]) => Promise<unknown>;
type ProcessorProps = { onChargeable?: ChargeableCallback; onTokenValidated?: ChargeableCallback };

const { capturedCallbacks, captureProcessor } = vi.hoisted(() => {
    const capturedCallbacks: Record<string, ChargeableCallback> = {};
    const captureProcessor = (processor: string) => (props: ProcessorProps) => {
        capturedCallbacks[processor] = (props.onChargeable ?? props.onTokenValidated) as ChargeableCallback;
        return { meta: { type: processor }, reset: vi.fn() };
    };
    return { capturedCallbacks, captureProcessor };
});

vi.mock('@proton/app-context/useConfig', () => ({ useConfig: () => ({ APP_NAME: 'proton-account' }) }));
vi.mock('@proton/payments/core/api/createPaymentSubscription', () => ({
    createPaymentSubscription: vi.fn(() => Promise.resolve()),
}));
vi.mock('./useMethods', () => ({ useMethods: () => ({ loading: false }) }));
vi.mock('./useSavedChargebeeMethod', () => ({ useSavedChargebeeMethod: captureProcessor('saved-chargebee') }));
vi.mock('./useChargebeeCard', () => ({ useChargebeeCard: captureProcessor('chargebee-card') }));
vi.mock('./useChargebeeIdeal', () => ({ useChargebeeIdeal: captureProcessor('chargebee-ideal') }));
vi.mock('./useBitcoin', () => ({ default: captureProcessor('chargebee-bitcoin') }));
vi.mock('./useSepaDirectDebit', () => ({ useSepaDirectDebit: captureProcessor('sepa-direct-debit') }));
vi.mock('../payment-processors/useChargebeeWallet', () => ({
    useChargebeeWallet: (config: { type: string }, props: ProcessorProps) => captureProcessor(config.type)(props),
}));

const params = {
    type: PAYMENT_METHOD_TYPES.CHARGEBEE_CARD,
    chargeable: true,
    Amount: 500,
    Currency: 'EUR',
    PaymentToken: 'token',
} as ChargeablePaymentParameters;

const subscriptionData = { Plans: {}, Cycle: 12, taxBillingAddress: {} } as OperationsSubscriptionData;

const renderFacade = () => {
    const onChargeable = vi.fn((..._args: Parameters<Parameters<typeof usePaymentFacade>[0]['onChargeable']>) =>
        Promise.resolve('forwarded')
    );
    const { result } = renderHook(() =>
        usePaymentFacade(
            {
                amount: 500,
                currency: 'EUR',
                onChargeable,
                flow: 'subscription',
                selectedPlanName: undefined,
                user: undefined,
                paymentMethodFlags: {} as Parameters<typeof usePaymentFacade>[0]['paymentMethodFlags'],
                telemetryContext: 'other',
                onDeclined: vi.fn(),
                onValidationFailed: vi.fn(),
            },
            { api: vi.fn() } as unknown as Parameters<typeof usePaymentFacade>[1]
        )
    );
    return { onChargeable, result };
};

beforeEach(() => {
    vi.clearAllMocks();
});

it.each([
    ['saved-chargebee', ['saved-method-id'], 'saved-method-id', 'saved-chargebee'],
    [PAYMENT_METHOD_TYPES.CHARGEBEE_CARD, [], PAYMENT_METHOD_TYPES.CHARGEBEE_CARD, PAYMENT_METHOD_TYPES.CHARGEBEE_CARD],
    [
        PAYMENT_METHOD_TYPES.CHARGEBEE_PAYPAL,
        [],
        PAYMENT_METHOD_TYPES.CHARGEBEE_PAYPAL,
        PAYMENT_METHOD_TYPES.CHARGEBEE_PAYPAL,
    ],
    [
        PAYMENT_METHOD_TYPES.CHARGEBEE_IDEAL,
        [],
        PAYMENT_METHOD_TYPES.CHARGEBEE_IDEAL,
        PAYMENT_METHOD_TYPES.CHARGEBEE_IDEAL,
    ],
    [
        PAYMENT_METHOD_TYPES.CHARGEBEE_BITCOIN,
        [],
        PAYMENT_METHOD_TYPES.CHARGEBEE_BITCOIN,
        PAYMENT_METHOD_TYPES.CHARGEBEE_BITCOIN,
    ],
    [
        PAYMENT_METHOD_TYPES.CHARGEBEE_SEPA_DIRECT_DEBIT,
        [],
        PAYMENT_METHOD_TYPES.CHARGEBEE_SEPA_DIRECT_DEBIT,
        PAYMENT_METHOD_TYPES.CHARGEBEE_SEPA_DIRECT_DEBIT,
    ],
    [PAYMENT_METHOD_TYPES.APPLE_PAY, [], PAYMENT_METHOD_TYPES.APPLE_PAY, PAYMENT_METHOD_TYPES.APPLE_PAY],
    [PAYMENT_METHOD_TYPES.GOOGLE_PAY, [], PAYMENT_METHOD_TYPES.GOOGLE_PAY, PAYMENT_METHOD_TYPES.GOOGLE_PAY],
])('%s processor forwards the chargeable token', async (processor, savedMethodId, source, paymentProcessorType) => {
    const { onChargeable } = renderFacade();

    await expect(capturedCallbacks[processor](params, ...savedMethodId)).resolves.toBe('forwarded');

    expect(onChargeable).toHaveBeenCalledWith(expect.anything(), {
        chargeablePaymentParameters: params,
        source,
        sourceType: params.type,
        context: { subscription: undefined },
        paymentProcessorType,
    });

    const [operations] = onChargeable.mock.calls[0];
    await operations.subscribe(subscriptionData);
    expect(createPaymentSubscription).toHaveBeenCalledWith(
        expect.anything(),
        expect.anything(),
        expect.objectContaining({ paymentMethodValue: source, build: 'proton-account', telemetryContext: 'other' })
    );
});

it('forwards the subscription data set after render', async () => {
    const { onChargeable, result } = renderFacade();
    result.current.paymentContext.setSubscriptionData(subscriptionData);

    await capturedCallbacks[PAYMENT_METHOD_TYPES.CHARGEBEE_CARD](params);

    expect(onChargeable).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ context: { subscription: subscriptionData } })
    );
    const [operations] = onChargeable.mock.calls[0];
    await operations.subscribe();
    expect(createPaymentSubscription).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({ Cycle: 12 }),
        expect.anything()
    );
});
