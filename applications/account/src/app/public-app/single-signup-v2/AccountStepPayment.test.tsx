import { screen, waitFor } from '@testing-library/react';

import ModalsProvider from '@proton/components/containers/modals/Provider';
import { renderWithProviders } from '@proton/components/testing/renderWithProviders';
import { CYCLE, PAYMENT_METHOD_TYPES, PLANS } from '@proton/payments/core/constants';
import type { SavedPaymentMethod } from '@proton/payments/core/interface';
import type { Subscription } from '@proton/payments/core/subscription/interface';
import {
    buildLumoSubscription,
    buildMultiSubscriptionContext,
} from '@proton/payments/testing/buildMultiSubscriptionContext';
import { buildSubscription } from '@proton/payments/testing/buildSubscription';
import { createMockModel, createMockSignupParameters } from '@proton/payments/testing/signup';
import { apiMock } from '@proton/test-api/vitest/api';

import AccountStepPayment from './AccountStepPayment';

type Model = ReturnType<typeof createMockModel>;

const createModel = (customizeModel: (model: Model) => void = () => {}) => {
    const model = createMockModel();
    model.paymentStatus = {
        CountryCode: 'DE',
        State: null,
        VendorStates: {
            Card: true,
            Paypal: true,
            Apple: false,
            Cash: false,
            Bitcoin: false,
            Google: false,
            Ideal: false,
        },
    };
    customizeModel(model);
    return model;
};

const getAccountStepPayment = (model: Model) => (
    <ModalsProvider>
        <AccountStepPayment
            cta="Pay"
            accountStepPaymentRef={{ current: undefined }}
            api={apiMock}
            model={model}
            options={model.subscriptionData}
            selectedPlan={model.plans[0]}
            loadingPaymentDetails={false}
            loadingSignup={false}
            onPay={vi.fn()}
            onValidate={vi.fn()}
            isFormValid
            withLoadingSignup={vi.fn()}
            defaultMethod={undefined}
            handleOptimistic={vi.fn()}
            onBillingAddressChange={vi.fn()}
            signupParameters={createMockSignupParameters()}
            showRenewalNotice={false}
            app={undefined}
            paymentsApi={{} as any}
            onVatNumberChange={vi.fn()}
            telemetryContext={{} as any}
            onMethodChanged={vi.fn()}
            couponConfig={undefined}
            renewalNotice={null}
        />
    </ModalsProvider>
);

const renderAccountStepPayment = (
    variant: 'with' | 'without' | 'disabled',
    customizeModel: (model: Model) => void = () => {}
) =>
    renderWithProviders(getAccountStepPayment(createModel(customizeModel)), {
        preloadedState: { staticExperiments: { PaypalFirst: variant } },
    });

const getMethodRadios = async () => {
    await screen.findByTestId('payment-method-chargebee-paypal');
    return screen.getAllByTestId(/^payment-method-/);
};

describe('AccountStepPayment - PaypalFirst experiment', () => {
    it('lists PayPal first and selects it in the "with" variant', async () => {
        renderAccountStepPayment('with');

        const radios = await getMethodRadios();

        expect(radios.map((radio) => radio.getAttribute('data-testid'))).toEqual([
            'payment-method-chargebee-paypal',
            'payment-method-chargebee-card',
        ]);
        // The default method is selected one render after the methods load
        await waitFor(() => expect(screen.getByTestId('payment-method-chargebee-paypal')).toBeChecked());
        expect(screen.getByTestId('payment-method-chargebee-card')).not.toBeChecked();
    });

    it.each(['without', 'disabled'] as const)(
        'keeps credit card first and selected in the "%s" variant',
        async (variant) => {
            renderAccountStepPayment(variant);

            const radios = await getMethodRadios();

            expect(radios.map((radio) => radio.getAttribute('data-testid'))).toEqual([
                'payment-method-chargebee-card',
                'payment-method-chargebee-paypal',
            ]);
            await waitFor(() => expect(screen.getByTestId('payment-method-chargebee-card')).toBeChecked());
            expect(screen.getByTestId('payment-method-chargebee-paypal')).not.toBeChecked();
        }
    );

    it('selects PayPal in the "with" variant when it becomes available after the first render', async () => {
        const { rerender } = renderAccountStepPayment('with', (model) => {
            model.subscriptionData.checkResult.AmountDue = 50;
        });
        await screen.findByTestId('chargebee-iframe');
        expect(screen.queryByTestId('payment-method-chargebee-paypal')).not.toBeInTheDocument();

        rerender(getAccountStepPayment(createModel()));

        const radios = await getMethodRadios();
        expect(radios[0]).toHaveAttribute('data-testid', 'payment-method-chargebee-paypal');
        await waitFor(() => expect(screen.getByTestId('payment-method-chargebee-paypal')).toBeChecked());
        expect(screen.getByTestId('payment-method-chargebee-card')).not.toBeChecked();
    });
});

describe('AccountStepPayment - trial of the subscription the purchase changes', () => {
    const mailPlusTrial = buildSubscription(
        { planName: PLANS.MAIL, cycle: CYCLE.MONTHLY, currency: 'CHF' },
        { ID: 'mail-plus-trial', IsTrial: true }
    );
    const webLumoPlus = buildLumoSubscription(PLANS.LUMO, { ID: 'lumo-plus', Cycle: CYCLE.MONTHLY, Currency: 'CHF' });
    const savedCard = {
        ID: 'saved-card',
        Type: PAYMENT_METHOD_TYPES.CHARGEBEE_CARD,
        Order: 1,
        Details: { Brand: 'Visa', Last4: '4242', ExpMonth: '01', ExpYear: '2030', Country: 'CH', ZIP: '8000' },
    } as SavedPaymentMethod;
    const noPaymentRequired = 'No payment is required at this time.';

    const renderFreePurchase = (
        subscriptions: [Subscription, ...Subscription[]],
        plan: PLANS,
        paymentMethods: SavedPaymentMethod[]
    ) =>
        renderAccountStepPayment('disabled', (model) => {
            const [loaded, ...secondary] = subscriptions;
            model.subscriptionData.planIDs = { [plan]: 1 };
            model.subscriptionData.checkResult = {
                ...model.subscriptionData.checkResult,
                AmountDue: 0,
                requestData: { ...model.subscriptionData.checkResult.requestData, Plans: { [plan]: 1 } },
            };
            model.session = {
                resumedSessionResult: { UID: 'uid', User: { Currency: 'CHF' } },
                subscription: { ...loaded, SecondarySubscriptions: secondary },
                multiSubscriptionContext: buildMultiSubscriptionContext(subscriptions),
                paymentMethods,
            };
        });

    it('names no trial when the purchase changes Lumo Plus next to a Mail Plus trial', async () => {
        renderFreePurchase([mailPlusTrial, webLumoPlus], PLANS.LUMO, [savedCard]);

        expect(await screen.findByText(noPaymentRequired)).toBeInTheDocument();
        expect(screen.queryByText(/You have a trial/)).not.toBeInTheDocument();
        expect(screen.queryByTestId('chargebee-iframe')).not.toBeInTheDocument();
    });

    it('asks for a payment method when the purchase changes the Mail Plus trial', async () => {
        renderFreePurchase([webLumoPlus, mailPlusTrial], PLANS.MAIL, []);

        expect(await screen.findByTestId('chargebee-iframe')).toBeInTheDocument();
        expect(screen.queryByText(noPaymentRequired)).not.toBeInTheDocument();
    });
});
