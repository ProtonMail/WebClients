import { act, renderHook, waitFor } from '@testing-library/react';

import { componentWrapper } from '@proton/components/testing/hocs/helpers';
import { withApi } from '@proton/components/testing/with-api';
import { withAuthentication } from '@proton/components/testing/with-authentication';
import { withConfig } from '@proton/components/testing/with-config';
import { withDeprecatedModals } from '@proton/components/testing/with-deprecated-modals';
import { withNotifications } from '@proton/components/testing/with-notifications';
import { withReduxStore } from '@proton/components/testing/with-redux-store';
import { Autopay, PAYMENT_METHOD_TYPES } from '@proton/payments/core/constants';
import type { SavedPaymentMethod } from '@proton/payments/core/interface';
import { MOCK_PAYMENT_STATUS, mockPaymentMethods, mockPaymentStatus } from '@proton/payments/testing/api-endpoints';
import { APPS } from '@proton/shared/lib/constants';
import { apiMock } from '@proton/test-api/vitest/api';
import { useFlag } from '@proton/unleash/useFlag';

import { usePaymentFacade } from './usePaymentFacade';

vi.mock('@proton/unleash/useFlag');
// happy-dom's AbortSignal.any needs its class as `this`, and the module keeps an unbound reference
vi.mock('@proton/payments-hooks/client-extensions/validators/AbortSignalAny', () => ({
    abortSignalAny: (signals: AbortSignal[]) => AbortSignal.any(signals),
}));

beforeEach(() => {
    apiMock.mockClear();
});

const renderFacade = async (saved: SavedPaymentMethod[] = []) => {
    const enabledFlags = ['SepaPayments', 'SepaPaymentsB2C', 'EnableIdeal'];
    vi.mocked(useFlag).mockImplementation((flag) => enabledFlags.includes(flag));
    mockPaymentStatus();
    mockPaymentMethods({ PaymentMethods: saved });

    const rendered = renderHook(
        () =>
            usePaymentFacade({
                amount: 5000,
                currency: 'EUR',
                flow: 'subscription',
                onChargeable: vi.fn(),
                paymentStatus: { ...MOCK_PAYMENT_STATUS, CountryCode: 'NL' },
                billingAddress: { CountryCode: 'NL' },
                product: APPS.PROTONACCOUNT,
                telemetryContext: 'other',
            }),
        {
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

    const select = (value: string) =>
        act(async () => {
            rendered.result.current.methods.selectMethod(value);
        });

    return { ...rendered, select };
};

const tokenRequests = () =>
    apiMock.mock.calls.filter(([request]) => request.url === 'payments/v5/tokens' && request.method === 'post');

it('selects the processor of each offered new method', async () => {
    const { result } = await renderFacade();

    const processorTypeByMethod = Object.fromEntries(
        result.current.methods.newMethods.map(({ type }) => {
            act(() => {
                result.current.methods.selectMethod(type);
            });
            return [type, result.current.selectedProcessor?.meta.type];
        })
    );

    expect(processorTypeByMethod).toStrictEqual({
        [PAYMENT_METHOD_TYPES.CHARGEBEE_CARD]: 'chargebee-card',
        [PAYMENT_METHOD_TYPES.CHARGEBEE_PAYPAL]: 'chargebee-paypal',
        [PAYMENT_METHOD_TYPES.CHARGEBEE_SEPA_DIRECT_DEBIT]: PAYMENT_METHOD_TYPES.CHARGEBEE_SEPA_DIRECT_DEBIT,
        [PAYMENT_METHOD_TYPES.CHARGEBEE_IDEAL]: PAYMENT_METHOD_TYPES.CHARGEBEE_IDEAL,
        [PAYMENT_METHOD_TYPES.GOOGLE_PAY]: PAYMENT_METHOD_TYPES.GOOGLE_PAY,
        [PAYMENT_METHOD_TYPES.CHARGEBEE_BITCOIN]: 'chargebee-bitcoin',
        [PAYMENT_METHOD_TYPES.CASH]: undefined,
    });
});

it.each([
    [PAYMENT_METHOD_TYPES.CHARGEBEE_PAYPAL, 'chargebeePaypal'],
    [PAYMENT_METHOD_TYPES.CHARGEBEE_IDEAL, 'chargebeeIdeal'],
] as const)('requests no token when a saved %s is selected', async (Type, processorKey) => {
    const { result, select } = await renderFacade([
        { ID: 'saved-id', Type, Order: 1, Autopay: Autopay.ENABLE, Details: {} } as SavedPaymentMethod,
    ]);

    await select(PAYMENT_METHOD_TYPES.CHARGEBEE_CARD);
    await select('saved-id');

    expect(result.current.methods.selectedMethod?.value).toBe('saved-id');
    expect(tokenRequests()).toEqual([]);
    expect(result.current[processorKey].initializing).toBe(false);
});

it('requests a token when a new PayPal is selected once its iframe has loaded', async () => {
    const { result, select } = await renderFacade();

    await select(PAYMENT_METHOD_TYPES.CHARGEBEE_CARD);
    result.current.chargebeePaypal.iframeLoadedRef.current = true;
    await select(PAYMENT_METHOD_TYPES.CHARGEBEE_PAYPAL);

    expect(tokenRequests()).toHaveLength(1);
});
