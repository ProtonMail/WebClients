import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import type { Mock } from 'vitest';

import { renderWithProviders } from '@proton/payments-hooks/testing/renderWithProviders';
import { PAYMENT_METHOD_TYPES, PLANS } from '@proton/payments/core/constants';
import type { Currency } from '@proton/payments/core/interface';
import type { Subscription } from '@proton/payments/core/subscription/interface';
import { MOCK_PAYMENT_STATUS } from '@proton/payments/testing/api-endpoints';
import { buildSubscription } from '@proton/payments/testing/buildSubscription';
import { APPS } from '@proton/shared/lib/constants';
import { SubscriptionPlatform } from '@proton/shared/lib/payments/subscription/constants';

import { ApplePayButton } from '../components/ApplePayButton';
import { ChargebeeIdealButton } from '../components/ChargebeeIdealButton';
import { ChargebeePaypalButton } from '../components/ChargebeePaypalButton';
import { GooglePayButton } from '../components/GooglePayButton';
import { TopUpModal } from './TopUpModal';

vi.mock('@proton/atoms/Portal/Portal');

let mockSelectedMethodValue: string | undefined;
const mockProcessPaymentToken = vi.fn();

vi.mock('../../client-extensions/usePaymentFacade', () => ({
    usePaymentFacade: ({ amount }: { amount: number }) => ({
        selectedMethodValue: mockSelectedMethodValue,
        selectedMethodType: mockSelectedMethodValue,
        selectedProcessor: { processPaymentToken: mockProcessPaymentToken, meta: { type: mockSelectedMethodValue } },
        amount,
        methods: { loading: false },
        chargebeePaypal: { type: 'chargebee-paypal' },
        chargebeeIdeal: { type: 'chargebee-ideal' },
        applePay: { type: 'apple-pay' },
        googlePay: { type: 'google-pay' },
        iframeHandles: { type: 'iframe-handles' },
        bitcoinChargebee: { bitcoinLoading: false, awaitingBitcoinPayment: false },
    }),
}));

let mockSubscriptions: Subscription[];
vi.mock('@proton/account/allSubscriptions/hooks', () => ({
    useAllSubscriptions: () => [mockSubscriptions, false],
}));

vi.mock('@proton/account/user/hooks', () => ({
    useUser: () => [{ Currency: 'EUR' }, false],
}));

vi.mock('@proton/payments-hooks/client-extensions/useAutomaticCurrency', () => ({
    useAutomaticCurrency: () => ['EUR'],
}));

vi.mock('../../containers/payments/PaymentWrapper', () => ({
    __esModule: true,
    default: () => null,
}));

vi.mock('@proton/components/containers/payments/PaymentInfo', () => ({
    __esModule: true,
    default: () => null,
}));

vi.mock('@proton/components/containers/payments/AmountRow', () => ({
    __esModule: true,
    default: ({
        onChangeAmount,
        disableCurrencySelector,
    }: {
        onChangeAmount: (amount: number) => void;
        disableCurrencySelector: boolean;
    }) => (
        <>
            <button type="button" data-testid="set-low-amount" onClick={() => onChangeAmount(100)}>
                Set low amount
            </button>
            <button type="button" data-testid="set-amount" onClick={() => onChangeAmount(10000)}>
                Set amount
            </button>
            <span data-testid="currency-selector">{disableCurrencySelector ? 'locked' : 'open'}</span>
            <button type="button" data-testid="set-valid-amount" onClick={() => onChangeAmount(7000)}>
                Set valid amount
            </button>
        </>
    ),
}));

vi.mock('../components/ChargebeePaypalButton', () => ({
    ChargebeePaypalButton: vi.fn(() => <div data-testid="chargebee-paypal-button" />),
}));

vi.mock('../components/ChargebeeIdealButton', () => ({
    ChargebeeIdealButton: vi.fn(() => <div data-testid="chargebee-ideal-button" />),
}));

vi.mock('../components/ApplePayButton', () => ({
    ApplePayButton: vi.fn(({ disabled }: { disabled?: boolean }) => (
        <div data-testid="apple-pay-button" data-disabled={String(!!disabled)} />
    )),
}));

vi.mock('../components/GooglePayButton', () => ({
    GooglePayButton: vi.fn(({ disabled }: { disabled?: boolean }) => (
        <div data-testid="google-pay-button" data-disabled={String(!!disabled)} />
    )),
}));

const renderTopUpModal = (props: Partial<Parameters<typeof TopUpModal>[0]> = {}) =>
    renderWithProviders(
        <TopUpModal
            open
            app={APPS.PROTONMAIL}
            paymentStatus={{ ...MOCK_PAYMENT_STATUS, CountryCode: 'NL' }}
            title="Add credits"
            renderDescription={() => null}
            sentryComponent="credits-modal"
            onTopUp={vi.fn()}
            {...props}
        />
    );

const walletButtonProps = (method: string) =>
    ((method === PAYMENT_METHOD_TYPES.APPLE_PAY ? ApplePayButton : GooglePayButton) as Mock).mock.lastCall![0];

const submitForm = () => fireEvent.submit(document.querySelector('form') as HTMLFormElement);

const methodButtonTestIds = [
    'top-up-button',
    'chargebee-paypal-button',
    'chargebee-ideal-button',
    'apple-pay-button',
    'google-pay-button',
];

const expectOnlyButton = (testId: string) => {
    for (const id of methodButtonTestIds) {
        if (id === testId) {
            expect(screen.getByTestId(id)).toBeInTheDocument();
        } else {
            expect(screen.queryByTestId(id)).not.toBeInTheDocument();
        }
    }
};

describe('TopUpModal currency selector', () => {
    const mailPlus = buildSubscription(PLANS.MAIL, { ID: 'mail' });
    const iosLumo = buildSubscription(PLANS.LUMO, { ID: 'ios-lumo', External: SubscriptionPlatform.iOS });

    it.each([
        { name: 'no subscription', subscriptions: [], expected: 'open' },
        { name: 'one web subscription', subscriptions: [mailPlus], expected: 'locked' },
        { name: 'one store subscription', subscriptions: [iosLumo], expected: 'locked' },
        { name: 'a web and a store subscription', subscriptions: [iosLumo, mailPlus], expected: 'locked' },
    ])('is $expected with $name', ({ subscriptions, expected }) => {
        mockSubscriptions = subscriptions;

        renderTopUpModal();

        expect(screen.getByTestId('currency-selector')).toHaveTextContent(expected);
    });
});

describe('TopUpModal submit button', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockSubscriptions = [buildSubscription()];
        mockSelectedMethodValue = undefined;
        mockProcessPaymentToken.mockReturnValue(new Promise(() => {}));
    });

    it.each([
        [PAYMENT_METHOD_TYPES.CHARGEBEE_PAYPAL, ChargebeePaypalButton, 'chargebee-paypal-button'],
        [PAYMENT_METHOD_TYPES.CHARGEBEE_IDEAL, ChargebeeIdealButton, 'chargebee-ideal-button'],
        [PAYMENT_METHOD_TYPES.APPLE_PAY, ApplePayButton, 'apple-pay-button'],
        [PAYMENT_METHOD_TYPES.GOOGLE_PAY, GooglePayButton, 'google-pay-button'],
    ])('renders the dedicated button for %s', (method, component, testId) => {
        mockSelectedMethodValue = method;

        renderTopUpModal();

        expectOnlyButton(testId);
        expect((component as Mock).mock.lastCall![0].paymentFacade).toMatchObject({
            iframeHandles: { type: 'iframe-handles' },
        });
    });

    describe.each([
        [PAYMENT_METHOD_TYPES.APPLE_PAY, 'apple-pay-button'],
        [PAYMENT_METHOD_TYPES.GOOGLE_PAY, 'google-pay-button'],
    ])('%s button', (method, testId) => {
        beforeEach(() => {
            mockSelectedMethodValue = method;
        });

        it('is enabled once the amount is valid and the amount due is known', () => {
            renderTopUpModal();

            expect(screen.getByTestId(testId)).toHaveAttribute('data-disabled', 'false');
        });

        it('is disabled while the amount is being typed', async () => {
            renderTopUpModal();
            fireEvent.click(screen.getByTestId('set-valid-amount'));

            expect(screen.getByTestId(testId)).toHaveAttribute('data-disabled', 'true');
            await waitFor(() => expect(screen.getByTestId(testId)).toHaveAttribute('data-disabled', 'false'));
        });

        it('is disabled below the minimum amount', async () => {
            renderTopUpModal();
            fireEvent.click(screen.getByTestId('set-low-amount'));
            await act(() => new Promise((resolve) => setTimeout(resolve, 700)));

            expect(screen.getByTestId(testId)).toHaveAttribute('data-disabled', 'true');
        });

        it('shows the loading state while the payment is processed', async () => {
            renderTopUpModal();
            submitForm();

            await waitFor(() => expect(walletButtonProps(method)).toMatchObject({ loading: true }));
        });

        it('is disabled while the amount due is checked', () => {
            renderTopUpModal({ checkTopUp: () => new Promise(() => {}) });

            expect(screen.getByTestId(testId)).toHaveAttribute('data-disabled', 'true');
        });
    });

    it.each([PAYMENT_METHOD_TYPES.CHARGEBEE_PAYPAL, PAYMENT_METHOD_TYPES.CHARGEBEE_IDEAL])(
        'shows a disabled "Processing payment" button for %s while the payment is processed',
        async (method) => {
            mockSelectedMethodValue = method;

            renderTopUpModal();
            submitForm();

            const processing = await screen.findByText('Processing payment');
            expect(processing.closest('button')).toBeDisabled();
            expect(screen.queryByTestId('top-up-button')).not.toBeInTheDocument();
            expect(screen.queryByTestId('chargebee-paypal-button')).not.toBeInTheDocument();
            expect(screen.queryByTestId('chargebee-ideal-button')).not.toBeInTheDocument();
        }
    );

    it('renders a disabled top-up button instead of PayPal while the amount due is checked', () => {
        mockSelectedMethodValue = PAYMENT_METHOD_TYPES.CHARGEBEE_PAYPAL;

        renderTopUpModal({ checkTopUp: () => new Promise(() => {}) });

        expectOnlyButton('top-up-button');
        expect(screen.getByTestId('top-up-button')).toBeDisabled();
    });

    it('keeps the iDEAL button while the amount due is checked', () => {
        mockSelectedMethodValue = PAYMENT_METHOD_TYPES.CHARGEBEE_IDEAL;

        renderTopUpModal({ checkTopUp: () => new Promise(() => {}) });

        expectOnlyButton('chargebee-ideal-button');
    });

    it('renders a disabled top-up button for Bitcoin', () => {
        mockSelectedMethodValue = PAYMENT_METHOD_TYPES.CHARGEBEE_BITCOIN;

        renderTopUpModal();

        expectOnlyButton('top-up-button');
        expect(screen.getByTestId('top-up-button')).toBeDisabled();
        expect(screen.getByTestId('top-up-button')).not.toHaveAttribute('type', 'submit');
        expect(screen.getByTestId('top-up-button')).toHaveTextContent('Top up');
    });

    it('renders no button for Bitcoin below the Bitcoin minimum', async () => {
        mockSelectedMethodValue = PAYMENT_METHOD_TYPES.CHARGEBEE_BITCOIN;

        renderTopUpModal();
        fireEvent.click(screen.getByTestId('set-low-amount'));

        await waitFor(() => expect(screen.queryByTestId('top-up-button')).not.toBeInTheDocument());
        expect(screen.queryByTestId('chargebee-paypal-button')).not.toBeInTheDocument();
    });

    it('keeps a disabled card top-up button below the minimum amount', async () => {
        mockSelectedMethodValue = PAYMENT_METHOD_TYPES.CHARGEBEE_CARD;

        renderTopUpModal();
        fireEvent.click(screen.getByTestId('set-low-amount'));
        await act(() => new Promise((resolve) => setTimeout(resolve, 700)));

        const button = screen.getByTestId('top-up-button');
        expect(button).toHaveAttribute('type', 'submit');
        expect(button).toBeDisabled();
    });

    it.each([
        PAYMENT_METHOD_TYPES.CHARGEBEE_CARD,
        PAYMENT_METHOD_TYPES.CHARGEBEE_SEPA_DIRECT_DEBIT,
        PAYMENT_METHOD_TYPES.CASH,
        PAYMENT_METHOD_TYPES.TOKEN,
        'saved-payment-method-id',
        undefined,
    ])('renders the submit top-up button for %s', async (method) => {
        mockSelectedMethodValue = method;

        renderTopUpModal();

        expectOnlyButton('top-up-button');
        const button = screen.getByTestId('top-up-button');
        expect(button).toHaveAttribute('type', 'submit');
        expect(button).toBeEnabled();
        expect(button).toHaveTextContent('Top up');

        submitForm();

        await waitFor(() => expect(screen.getByTestId('top-up-button')).toBeDisabled());
        expect(screen.queryByText('Processing payment')).not.toBeInTheDocument();
    });

    it('renders the submit top-up button instead of PayPal when account credit covers the amount due', async () => {
        mockSelectedMethodValue = PAYMENT_METHOD_TYPES.CHARGEBEE_PAYPAL;

        renderTopUpModal({
            checkTopUp: async (amount, currency) => ({
                Currency: currency,
                Amount: amount,
                AmountDue: 0,
                Credit: amount,
                TaxInclusive: 1,
                Taxes: [],
            }),
            onTopUpFromAccountCredit: vi.fn(),
        });

        expect(await screen.findByTestId('paid-by-account-credit-text')).toBeInTheDocument();
        expectOnlyButton('top-up-button');
        expect(screen.getByTestId('top-up-button')).toHaveAttribute('type', 'submit');
    });

    const checkTopUp = async (amount: number, currency: Currency) => ({
        Currency: currency,
        Amount: amount,
        AmountDue: amount,
        Credit: 0,
        TaxInclusive: 1 as const,
        Taxes: [],
    });

    it.each([PAYMENT_METHOD_TYPES.CHARGEBEE_CARD, PAYMENT_METHOD_TYPES.CHARGEBEE_PAYPAL])(
        'shows the guard refusal and disables the top-up for %s',
        async (method) => {
            mockSelectedMethodValue = method;

            renderTopUpModal({
                checkTopUp: async (amount, currency) => ({
                    ...(await checkTopUp(amount, currency)),
                    GuardResult: 'Refused',
                }),
            });

            expect(await screen.findByTestId('top-up-guard-error')).toHaveTextContent('Refused');
            expectOnlyButton('top-up-button');
            expect(screen.getByTestId('top-up-button')).toBeDisabled();
        }
    );

    it.each([
        [PAYMENT_METHOD_TYPES.APPLE_PAY, 'apple-pay-button'],
        [PAYMENT_METHOD_TYPES.GOOGLE_PAY, 'google-pay-button'],
    ])('shows the guard refusal and disables the %s button', async (method, testId) => {
        mockSelectedMethodValue = method;

        renderTopUpModal({
            checkTopUp: async (amount, currency) => ({
                ...(await checkTopUp(amount, currency)),
                GuardResult: 'Refused',
            }),
        });

        expect(await screen.findByTestId('top-up-guard-error')).toHaveTextContent('Refused');
        expect(screen.getByTestId(testId)).toHaveAttribute('data-disabled', 'true');
    });

    it('shows the guard refusal and disables the top-up paid by account credit', async () => {
        renderTopUpModal({
            checkTopUp: async (amount, currency) => ({
                ...(await checkTopUp(amount, currency)),
                AmountDue: 0,
                Credit: amount,
                GuardResult: 'Refused',
            }),
            onTopUpFromAccountCredit: vi.fn(),
        });

        expect(await screen.findByTestId('top-up-guard-error')).toHaveTextContent('Refused');
        expect(screen.getByTestId('top-up-button')).toBeDisabled();
    });

    it('renders a disabled top-up button instead of PayPal right after the amount changed', async () => {
        mockSelectedMethodValue = PAYMENT_METHOD_TYPES.CHARGEBEE_PAYPAL;

        renderTopUpModal({ checkTopUp });
        expect(await screen.findByTestId('chargebee-paypal-button')).toBeInTheDocument();

        fireEvent.click(screen.getByTestId('set-amount'));

        expectOnlyButton('top-up-button');
        expect(screen.getByTestId('top-up-button')).toBeDisabled();
    });
});
