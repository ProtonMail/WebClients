import { fireEvent, screen, waitFor } from '@testing-library/react';

import * as PlanSelectionModule from '@proton/components/containers/payments/subscription/PlanSelection';
import { organizationDefaultResponse } from '@proton/components/hooks/helpers/tests/vitest/useOrganization';
import { plansDefaultResponse } from '@proton/components/hooks/helpers/tests/vitest/usePlans';
import { defaultSubscriptionCache } from '@proton/components/hooks/helpers/tests/vitest/useSubscription';
import { renderWithProviders } from '@proton/components/testing/renderWithProviders';
import { type CheckSubscriptionData, queryPlans } from '@proton/payments/core/api/api';
import { DEFAULT_TAX_BILLING_ADDRESS } from '@proton/payments/core/billing-address/billing-address';
import { getOptimisticCheckResult } from '@proton/payments/core/checkout';
import {
    ADDON_NAMES,
    CYCLE,
    DEFAULT_PAYMENT_VENDOR_STATES,
    PAYMENT_METHOD_TYPES,
    PLANS,
} from '@proton/payments/core/constants';
import type { Currency } from '@proton/payments/core/interface';
import { FREE_PLAN } from '@proton/payments/core/subscription/freePlans';
import { GUARD_ERROR_CODES } from '@proton/payments/core/subscription/guard';
import type { SubscriptionEstimation } from '@proton/payments/core/subscription/interface';
import { getPlansMap } from '@proton/payments/core/subscription/plans-map-wrapper';
import { SUBSCRIPTION_STEPS } from '@proton/payments/core/subscription/subscription-modal-constants';
import { checkoutTelemetry } from '@proton/payments/telemetry/telemetry';
import { buildEntitlementCatalog } from '@proton/payments/testing/buildEntitlementCatalog';
import {
    buildLumoSubscription,
    multiSubscriptionTestCatalog,
} from '@proton/payments/testing/buildMultiSubscriptionContext';
import { buildSubscription } from '@proton/payments/testing/buildSubscription';
import { getLongTestPlans } from '@proton/payments/testing/data-plans';
import { wait } from '@proton/shared/lib/helpers/promise';
import type { Organization } from '@proton/shared/lib/interfaces/Organization';
import { Audience } from '@proton/shared/lib/interfaces/Subscription';
import type { Plan } from '@proton/shared/lib/payments/plan/interface';
import { Renew, SubscriptionMode } from '@proton/shared/lib/payments/subscription/constants';
import { addApiMock, apiMock } from '@proton/test-api/vitest/api';
import * as useFlagModule from '@proton/unleash/useFlag';
import { useVariant } from '@proton/unleash/useVariant';

import {
    ContextSubscriptionContainer,
    enableSepaFeatureFlag,
    initializeCheckout as initialize,
    mockCheckResult,
} from '../../../testing/subscriptionContainer';
import type { SubscriptionContainerProps } from './SubscriptionContainer';

vi.mock('@proton/atoms/Portal/Portal', () => ({
    __esModule: true,
    Portal: vi.fn(({ children }) => <>{children}</>),
}));

vi.mock('@proton/components/hooks/assistant/useAssistantFeatureEnabled', () => ({
    __esModule: true,
    default: vi.fn(() => ({ paymentsEnabled: false, enabled: false })),
}));

vi.mock('@proton/unleash/useVariant', () => ({
    useVariant: vi.fn(() => ({ name: 'disabled' })),
}));

async function waitUntilChecked() {
    await waitFor(() => {
        expect(screen.getByTestId('container-subscription-amout-due')).toBeInTheDocument();
    });

    await wait(0);
}

async function selectCurrency(currency: Currency) {
    await waitFor(() => {
        expect(screen.getByTestId('currency-selector')).toBeEnabled();
    });

    fireEvent.click(screen.getByTestId('currency-selector'));
    fireEvent.click(screen.getByTestId(`currency-option-${currency}`));
}

describe('SubscriptionContainer', () => {
    let props: SubscriptionContainerProps;

    beforeEach(() => {
        vi.clearAllMocks();
        vi.mocked(useVariant).mockReturnValue({ name: 'disabled' });

        props = {
            app: 'proton-mail',
            defaultSelectedProductPlans: {
                [Audience.B2C]: PLANS.MAIL,
                [Audience.B2B]: PLANS.MAIL_PRO,
                [Audience.FAMILY]: PLANS.FAMILY,
            },
            render: ({ onSubmit, title, content, footer }) => {
                return (
                    <form onSubmit={onSubmit}>
                        <div>{title}</div>
                        <div>{content}</div>
                        <div>{footer}</div>
                    </form>
                );
            },
            subscription: defaultSubscriptionCache,
            organization: organizationDefaultResponse.Organization as any as Organization,
            plans: plansDefaultResponse.Plans as any as Plan[],
            freePlan: FREE_PLAN,
            paymentStatus: {
                CountryCode: 'CH',
                VendorStates: DEFAULT_PAYMENT_VENDOR_STATES,
            },
            initialBillingAddress: DEFAULT_TAX_BILLING_ADDRESS,
            entitlementCatalog: buildEntitlementCatalog(),
        };
    });

    it('should render', () => {
        const { container } = renderWithProviders(<ContextSubscriptionContainer {...props} />);
        expect(container).not.toBeEmptyDOMElement();
    });

    it.skip('should not create payment token if the amount is 0', async () => {
        props.step = SUBSCRIPTION_STEPS.CHECKOUT;
        props.planIDs = { [PLANS.MAIL]: 1 };

        const { container } = renderWithProviders(<ContextSubscriptionContainer {...props} />);

        let form: HTMLFormElement | null = null;
        await waitFor(() => {
            form = container.querySelector('form');
            expect(form).not.toBeEmptyDOMElement();
        });

        if (!form) {
            throw new Error('Form not found');
        }

        await waitFor(() => {});
        fireEvent.submit(form);

        await waitFor(() => {});
        expect(apiMock).not.toHaveBeenCalledWith(expect.objectContaining({ url: 'payments/v5/tokens' }));

        await waitFor(() => {
            expect(apiMock).toHaveBeenCalledWith(
                expect.objectContaining({
                    url: 'payments/v5/subscription',
                    data: expect.objectContaining({
                        Amount: 0,
                    }),
                })
            );
        });
    });

    it('shows the optional add-ons above the billing cycles', async () => {
        props.app = 'proton-account';
        props.step = SUBSCRIPTION_STEPS.CHECKOUT;
        props.planIDs = { [PLANS.BUNDLE]: 1 };

        renderWithProviders(<ContextSubscriptionContainer {...props} />);
        await waitUntilChecked();

        const heading = screen.getByRole('heading', { name: 'Subscription options' });
        const meetBanner = screen.getByTestId('meet-addon-banner');
        const cycle = screen.getByTestId('cycle-12');
        expect(heading.compareDocumentPosition(meetBanner) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(meetBanner.compareDocumentPosition(cycle) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    });

    it('shows the optional add-ons under the billing cycles in the optional placement', async () => {
        vi.mocked(useVariant).mockReturnValue({ name: 'optional' });
        props.app = 'proton-account';
        props.step = SUBSCRIPTION_STEPS.CHECKOUT;
        props.planIDs = { [PLANS.BUNDLE]: 1 };

        renderWithProviders(<ContextSubscriptionContainer {...props} />);
        await waitUntilChecked();

        expect(screen.getByRole('heading', { name: 'Subscription options' })).toBeInTheDocument();
        const cycle = screen.getByTestId('cycle-12');
        const optionalAddons = screen.getByTestId('optional-addons');
        expect(cycle.compareDocumentPosition(optionalAddons) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(optionalAddons).toContainElement(screen.getByTestId('meet-addon-row'));
        expect(screen.queryByTestId('meet-addon-banner')).not.toBeInTheDocument();
    });

    describe('CheckoutAddonsPlacement exposure', () => {
        const renderUnlimitedCheckout = async () => {
            props.app = 'proton-account';
            props.step = SUBSCRIPTION_STEPS.CHECKOUT;
            props.planIDs = { [PLANS.BUNDLE]: 1 };

            renderWithProviders(<ContextSubscriptionContainer {...props} />);
            await waitUntilChecked();
        };

        it.each(['default', 'optional', 'no-addons'] as const)(
            'reports the %s arm once per modal, also after going back to plan selection',
            async (variant) => {
                const reportSpy = vi
                    .spyOn(checkoutTelemetry.subscriptionContainer, 'reportCheckoutAddonsPlacementSeen')
                    .mockImplementation(() => {});
                vi.mocked(useVariant).mockReturnValue({ name: variant });
                await renderUnlimitedCheckout();

                fireEvent.click(await screen.findByRole('button', { name: 'Back' }));
                fireEvent.click(await screen.findByTestId(`select-${PLANS.BUNDLE}`));
                await waitUntilChecked();

                expect(reportSpy).toHaveBeenCalledTimes(1);
                expect(reportSpy).toHaveBeenCalledWith({ variant });
            }
        );

        it('does not report when the flag is disabled', async () => {
            const reportSpy = vi
                .spyOn(checkoutTelemetry.subscriptionContainer, 'reportCheckoutAddonsPlacementSeen')
                .mockImplementation(() => {});
            await renderUnlimitedCheckout();

            expect(reportSpy).not.toHaveBeenCalled();
        });
    });

    it('should handle currency change', async () => {
        props.step = SUBSCRIPTION_STEPS.CHECKOUT;
        props.planIDs = { [PLANS.MAIL]: 1 };
        props.currency = 'CHF';

        await initialize(props);
        await waitUntilChecked();

        expect(screen.getByTestId('currency-selector')).toHaveTextContent('CHF');

        await selectCurrency('USD');
        await waitUntilChecked();

        expect(screen.getByTestId('currency-selector')).toHaveTextContent('USD');
    });

    it('offers SEPA only once EUR is selected, without switching the currency', async () => {
        const sepaOption = `payment-method-${PAYMENT_METHOD_TYPES.CHARGEBEE_SEPA_DIRECT_DEBIT}`;
        props.step = SUBSCRIPTION_STEPS.CHECKOUT;
        props.planIDs = { [PLANS.MAIL_PRO]: 1 };
        props.currency = 'CHF';

        await initialize(props);
        await waitUntilChecked();

        expect(screen.getByTestId('currency-selector')).toHaveTextContent('CHF');
        expect(screen.queryByTestId(sepaOption)).not.toBeInTheDocument();

        await selectCurrency('EUR');
        await waitUntilChecked();

        expect(await screen.findByTestId(sepaOption)).toBeInTheDocument();
        expect(screen.getByTestId('currency-selector')).toHaveTextContent('EUR');
    });

    it('should keep "Close" button when applying an invalid coupon on an already-subscribed plan', async () => {
        const planIDs = { [PLANS.MAIL]: 1 };
        props.step = SUBSCRIPTION_STEPS.CHECKOUT;
        props.planIDs = planIDs;
        props.cycle = CYCLE.YEARLY;
        // Subscription matches the selected plan+cycle, so the check should be forbidden
        props.subscription = buildSubscription({
            planName: PLANS.MAIL,
            cycle: CYCLE.YEARLY,
            currency: 'CHF',
        });

        // Mock the API to throw an invalid coupon error when called.
        // The initial check() is forbidden (same plan+cycle, no coupon) and won't call the API.
        // Only when a coupon is applied will the API be called.
        addApiMock(
            'payments/v5/subscription/check',
            () => {
                throw { data: { Code: 800_003, Error: 'Invalid coupon' } };
            },
            'post'
        );
        enableSepaFeatureFlag();

        renderWithProviders(<ContextSubscriptionContainer {...props} />);

        // Wait for the initial render — button should show "Close" because plan is already subscribed
        await waitFor(() => {
            expect(screen.getByText('Close')).toBeInTheDocument();
        });

        // Expand gift code section and apply an invalid coupon
        fireEvent.click(screen.getByTestId('add-gift-code'));
        const giftInput = screen.getByTestId('gift-code-input');
        fireEvent.change(giftInput, { target: { value: 'INVALIDCOUPON' } });
        fireEvent.click(screen.getByTestId('apply-gift-code'));

        // Wait for the check to complete, then verify the button still shows "Close"
        await waitFor(() => {
            expect(screen.getByText('Close')).toBeInTheDocument();
        });

        // Should NOT have changed to "Confirm" or "Pay"
        expect(screen.queryByText('Confirm')).not.toBeInTheDocument();
        expect(screen.queryByText(/Pay .* now/)).not.toBeInTheDocument();
    });

    it('should open on the B2B audience if the requested plan is a B2B plan', async () => {
        props.step = SUBSCRIPTION_STEPS.PLAN_SELECTION;
        props.plan = PLANS.BUNDLE_PRO;

        renderWithProviders(<ContextSubscriptionContainer {...props} />);

        await waitFor(() => {
            expect(screen.getByTestId('b2b-plan')).toBeInTheDocument();
        });
        expect(screen.queryByTestId('b2c-plan')).not.toBeInTheDocument();
    });

    it('should open on the B2B audience if the current subscription has a B2B plan', async () => {
        props.step = SUBSCRIPTION_STEPS.PLAN_SELECTION;
        props.subscription = buildSubscription(PLANS.BUNDLE_PRO);

        renderWithProviders(<ContextSubscriptionContainer {...props} />);

        await waitFor(() => {
            expect(screen.getByTestId('b2b-plan')).toBeInTheDocument();
        });
        expect(screen.queryByTestId('b2c-plan')).not.toBeInTheDocument();
    });

    it.each([PLANS.VPN2024, PLANS.VPN_PASS_BUNDLE])('offers Pass on the %s checkout', async (plan) => {
        props.step = SUBSCRIPTION_STEPS.CHECKOUT;
        props.planIDs = { [plan]: 1 };

        await initialize(props);
        await waitUntilChecked();

        expect(screen.getByTestId('pass-bundle-banner')).toBeInTheDocument();
    });

    it.each([PLANS.VPN2024, PLANS.VPN_PASS_BUNDLE])(
        'offers no other add-on next to Pass on the %s checkout',
        async (plan) => {
            props.app = 'proton-account';
            props.step = SUBSCRIPTION_STEPS.CHECKOUT;
            props.planIDs = { [plan]: 1 };

            await initialize(props);
            await waitUntilChecked();

            expect(screen.queryByTestId('meet-addon-banner')).not.toBeInTheDocument();
            expect(screen.queryByTestId('lumo-addon-banner')).not.toBeInTheDocument();
        }
    );

    it('keeps an existing Meet add-on removable on the VPN Plus checkout', async () => {
        props.app = 'proton-account';
        props.step = SUBSCRIPTION_STEPS.CHECKOUT;
        props.planIDs = { [PLANS.VPN2024]: 1, [ADDON_NAMES.MEET_VPN2024]: 1 };

        await initialize(props);
        await waitUntilChecked();

        expect(screen.getByTestId('meet-addon-active')).toBeInTheDocument();
        expect(screen.getByTestId('pass-bundle-banner')).toBeInTheDocument();
    });

    it('should open on the B2C audience by default', async () => {
        props.step = SUBSCRIPTION_STEPS.PLAN_SELECTION;

        renderWithProviders(<ContextSubscriptionContainer {...props} />);

        await waitFor(() => {
            expect(screen.getByTestId('b2c-plan')).toBeInTheDocument();
        });
        expect(screen.queryByTestId('b2b-plan')).not.toBeInTheDocument();
    });

    it('keeps the web Lumo currency for Mail Plus, also back on plan selection', async () => {
        vi.spyOn(useFlagModule, 'useFlag').mockImplementation((flag) => flag === 'LumoMultiSubscriptions');
        mockCheckResult();
        props.step = SUBSCRIPTION_STEPS.CHECKOUT;
        props.planIDs = { [PLANS.MAIL]: 1 };
        props.currency = 'EUR';
        props.subscription = buildLumoSubscription(PLANS.LUMO, { Currency: 'USD' });
        props.entitlementCatalog = multiSubscriptionTestCatalog;

        renderWithProviders(<ContextSubscriptionContainer {...props} />);
        await waitUntilChecked();

        await waitFor(() => {
            expect(apiMock).toHaveBeenCalledWith(
                expect.objectContaining({
                    url: 'payments/v5/subscription/check',
                    data: expect.objectContaining({ Currency: 'USD' }),
                })
            );
        });
        await waitFor(() => {
            expect(screen.getByTestId('currency-selector')).toHaveTextContent('USD');
        });
        expect(screen.getByTestId('currency-selector')).toBeDisabled();

        fireEvent.click(screen.getByText('Back'));

        await waitFor(() => {
            expect(screen.getByText('Select a plan')).toBeInTheDocument();
        });
        for (const currencySelector of screen.getAllByTestId('currency-selector')) {
            expect(currencySelector).toHaveTextContent('USD');
        }
    });
});

describe('SubscriptionContainer with web Mail Plus yearly and web Lumo Plus monthly', () => {
    const webMailPlus = buildSubscription(
        { planName: PLANS.MAIL, cycle: CYCLE.YEARLY, currency: 'CHF' },
        { CouponCode: 'MAILPLUS' }
    );
    const webLumoPlus = buildLumoSubscription(PLANS.LUMO, {
        ID: 'lumo-plus',
        Cycle: CYCLE.MONTHLY,
        Currency: 'CHF',
        CouponCode: 'LUMOPLUS',
    });

    const renderCheckout = (
        subscription: SubscriptionContainerProps['subscription'],
        plan?: PLANS,
        checkData: Record<string, unknown> = {},
        app: SubscriptionContainerProps['app'] = 'proton-mail'
    ) => {
        vi.spyOn(useFlagModule, 'useFlag').mockImplementation((flag) => flag === 'LumoMultiSubscriptions');
        mockCheckResult(checkData);
        renderWithProviders(
            <ContextSubscriptionContainer
                app={app}
                render={({ onSubmit, content, footer }) => (
                    <form onSubmit={onSubmit}>
                        {content}
                        {footer}
                    </form>
                )}
                subscription={subscription}
                organization={organizationDefaultResponse.Organization as any as Organization}
                plans={plansDefaultResponse.Plans as any as Plan[]}
                freePlan={FREE_PLAN}
                paymentStatus={{ CountryCode: 'CH', VendorStates: DEFAULT_PAYMENT_VENDOR_STATES }}
                initialBillingAddress={DEFAULT_TAX_BILLING_ADDRESS}
                entitlementCatalog={multiSubscriptionTestCatalog}
                step={SUBSCRIPTION_STEPS.CHECKOUT}
                plan={plan}
                currency="CHF"
            />
        );
    };

    const expectCheck = async (data: Partial<CheckSubscriptionData>) => {
        await waitFor(() => {
            expect(apiMock).toHaveBeenCalledWith(
                expect.objectContaining({
                    url: 'payments/v5/subscription/check',
                    data: expect.objectContaining(data),
                })
            );
        });
    };

    const pickPlanAfterOpeningWithoutOne = async (
        subscription: SubscriptionContainerProps['subscription'],
        plan: PLANS,
        app?: SubscriptionContainerProps['app']
    ) => {
        renderCheckout(subscription, undefined, {}, app);
        await waitUntilChecked();

        fireEvent.click(await screen.findByRole('button', { name: 'Back' }));
        fireEvent.click(await screen.findByTestId(`select-${plan}`));
    };

    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('takes the cycle and coupon of Mail Plus when the loaded subscription is Lumo Plus', async () => {
        renderCheckout({ ...webLumoPlus, SecondarySubscriptions: [webMailPlus] }, PLANS.BUNDLE);

        await expectCheck({ Plans: { [PLANS.BUNDLE]: 1 }, Cycle: CYCLE.YEARLY, Codes: ['MAILPLUS'] });
    });

    it('keeps the two-year cycle of a Drive Plus subscription next to the loaded Lumo Plus', async () => {
        const webDrivePlus = buildSubscription({ planName: PLANS.DRIVE, cycle: CYCLE.TWO_YEARS, currency: 'CHF' });
        renderCheckout({ ...webLumoPlus, SecondarySubscriptions: [webDrivePlus] }, PLANS.DRIVE);

        expect(await screen.findByTestId(`cycle-${CYCLE.TWO_YEARS}`)).toBeInTheDocument();
    });

    it('shows the renewal note of Mail Plus when the loaded Lumo Plus renews', async () => {
        renderCheckout(
            { ...webLumoPlus, SecondarySubscriptions: [{ ...webMailPlus, Renew: Renew.Disabled }] },
            PLANS.BUNDLE,
            { SubscriptionMode: SubscriptionMode.ScheduledChargedImmediately, optimistic: false }
        );

        expect(
            await screen.findByText(
                'Currently the automatic renewal of subscription is disabled. If you change the subscription now, then the automatic renewal will be re-enabled.'
            )
        ).toBeInTheDocument();
    });

    it('refuses VPN Plus next to Mail Plus and Lumo Plus without a check', async () => {
        renderCheckout({ ...webMailPlus, SecondarySubscriptions: [webLumoPlus] }, PLANS.VPN2024);

        expect(await screen.findByText('This offer is not available with your current plan.')).toBeInTheDocument();
        expect(apiMock).not.toHaveBeenCalledWith(expect.objectContaining({ url: 'payments/v5/subscription/check' }));
    });

    it('starts a new Lumo Plus subscription next to Mail Plus without its add-ons, coupon or guards', async () => {
        const webMailPlusWithMeet = buildSubscription(
            { planIDs: { [PLANS.MAIL]: 1, [ADDON_NAMES.MEET_MAIL]: 1 }, cycle: CYCLE.YEARLY, currency: 'CHF' },
            { CouponCode: 'MAILPLUS' }
        );
        renderCheckout(webMailPlusWithMeet, PLANS.LUMO);

        await expectCheck({ Plans: { [PLANS.LUMO]: 1 }, Cycle: CYCLE.YEARLY, Codes: [], ValidateGuards: false });
    });

    it('drops the coupon of Mail Plus when Lumo Plus, picked after opening without a plan, starts a new subscription', async () => {
        await pickPlanAfterOpeningWithoutOne(webMailPlus, PLANS.LUMO, 'proton-lumo');

        await expectCheck({ Plans: { [PLANS.LUMO]: 1 }, Codes: [], ValidateGuards: false });
    });

    it('sends the coupon of Mail Plus when Unlimited is picked after opening on Lumo Plus', async () => {
        await pickPlanAfterOpeningWithoutOne({ ...webLumoPlus, SecondarySubscriptions: [webMailPlus] }, PLANS.BUNDLE);

        await expectCheck({ Plans: { [PLANS.BUNDLE]: 1 }, Codes: ['MAILPLUS'] });
    });

    it('keeps sending the coupon of a single Mail Plus subscription when Unlimited is picked after opening without a plan', async () => {
        await pickPlanAfterOpeningWithoutOne(webMailPlus, PLANS.BUNDLE);

        await expectCheck({ Plans: { [PLANS.BUNDLE]: 1 }, Codes: ['MAILPLUS'] });
    });

    it('keeps the cycle and coupon of a single Mail Plus subscription', async () => {
        renderCheckout({ ...webMailPlus, Cycle: CYCLE.MONTHLY }, PLANS.BUNDLE);

        await expectCheck({ Plans: { [PLANS.BUNDLE]: 1 }, Cycle: CYCLE.MONTHLY, Codes: ['MAILPLUS'] });
    });

    describe('with Mail Plus in trial and nothing due', () => {
        const mailPlusTrial = { ...webMailPlus, IsTrial: true };
        const nothingDue = { AmountDue: 0, optimistic: false };
        const noPaymentRequired = 'No payment is required at this time.';

        it('names no trial when the purchase changes Lumo Plus', async () => {
            renderCheckout({ ...mailPlusTrial, SecondarySubscriptions: [webLumoPlus] }, PLANS.LUMO, nothingDue);
            await waitUntilChecked();

            expect(await screen.findByText(noPaymentRequired)).toBeInTheDocument();
            expect(screen.queryByText(/You have a trial/)).not.toBeInTheDocument();
            expect(screen.queryAllByTestId(/^payment-method-/)).toHaveLength(0);
        });

        it('asks for a payment method when the purchase changes the Mail Plus trial', async () => {
            renderCheckout({ ...webLumoPlus, SecondarySubscriptions: [mailPlusTrial] }, PLANS.MAIL, nothingDue);
            await waitUntilChecked();

            expect(
                await screen.findByTestId(`payment-method-${PAYMENT_METHOD_TYPES.CHARGEBEE_CARD}`)
            ).toBeInTheDocument();
            expect(screen.queryByText(noPaymentRequired)).not.toBeInTheDocument();
        });
    });
});

describe('SubscriptionContainer subscription guards', () => {
    let props: SubscriptionContainerProps;

    beforeEach(() => {
        vi.clearAllMocks();

        props = {
            app: 'proton-mail',
            defaultSelectedProductPlans: {
                [Audience.B2C]: PLANS.MAIL,
                [Audience.B2B]: PLANS.MAIL_PRO,
                [Audience.FAMILY]: PLANS.FAMILY,
            },
            render: ({ onSubmit, title, content, footer }) => (
                <form onSubmit={onSubmit}>
                    <div>{title}</div>
                    <div>{content}</div>
                    <div>{footer}</div>
                </form>
            ),
            subscription: buildSubscription({
                planName: PLANS.DRIVE,
                cycle: CYCLE.YEARLY,
                currency: 'CHF',
            }),
            organization: organizationDefaultResponse.Organization as any as Organization,
            plans: plansDefaultResponse.Plans as any as Plan[],
            freePlan: FREE_PLAN,
            entitlementCatalog: buildEntitlementCatalog(),
            paymentStatus: {
                CountryCode: 'CH',
                VendorStates: DEFAULT_PAYMENT_VENDOR_STATES,
            },
            initialBillingAddress: DEFAULT_TAX_BILLING_ADDRESS,
            step: SUBSCRIPTION_STEPS.CHECKOUT,
            planIDs: { [PLANS.VPN2024]: 1 },
            cycle: CYCLE.YEARLY,
            currency: 'CHF',
            skipPlanTransitionChecks: true,
            parent: 'subscription-modal',
        };
    });

    it('does not send ValidateGuards on mount while browsing plan selection', async () => {
        props.step = SUBSCRIPTION_STEPS.PLAN_SELECTION;
        props.planIDs = { [PLANS.MAIL]: 1 };

        mockCheckResult();
        enableSepaFeatureFlag();
        renderWithProviders(<ContextSubscriptionContainer {...props} />);

        await wait(100);

        expect(apiMock).not.toHaveBeenCalledWith(
            expect.objectContaining({
                url: 'payments/v5/subscription/check',
                data: expect.objectContaining({ ValidateGuards: true }),
            })
        );
    });

    it('sends ValidateGuards once when checkout selection settles', async () => {
        await initialize(props);

        await waitFor(() => {
            const guardChecks = apiMock.mock.calls.filter(
                ([request]) => request.url === 'payments/v5/subscription/check' && request.data?.ValidateGuards === true
            );
            expect(guardChecks).toHaveLength(1);
        });
    });

    it('shows guard failure near the CTA, keeps pricing visible, and disables Continue', async () => {
        mockCheckResult({
            GuardResult: 'Your plan doesn’t include enough storage.',
            GuardResultCode: GUARD_ERROR_CODES.TOO_LITTLE_SPACE,
        });
        enableSepaFeatureFlag();

        renderWithProviders(<ContextSubscriptionContainer {...props} />);

        await waitFor(() => {
            expect(screen.getByTestId('subscription-amout-due')).toBeInTheDocument();
            expect(screen.getByText(/doesn’t include enough storage/i)).toBeInTheDocument();
        });

        expect(screen.getByTestId('price')).toBeInTheDocument();
        expect(screen.getByTestId('billed-cycle-text')).toBeInTheDocument();
        expect(screen.getByTestId('confirm')).toBeDisabled();
        expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(0);
    });

    it('clears guard feedback when the re-validated cycle check succeeds', async () => {
        let resolveSecondCheck: (value: SubscriptionEstimation) => void;
        const secondCheckPromise = new Promise<SubscriptionEstimation>((resolve) => {
            resolveSecondCheck = resolve;
        });
        let guardedCheckCount = 0;

        addApiMock(
            'payments/v5/subscription/check',
            ({ data }: { data: CheckSubscriptionData }) => {
                const result = getOptimisticCheckResult({
                    planIDs: data.Plans,
                    cycle: data.Cycle,
                    currency: data.Currency,
                    plansMap: getPlansMap(getLongTestPlans(), data.Currency, false),
                });

                const response = {
                    ...result,
                    AmountDue: result.Amount,
                };

                if (data.ValidateGuards) {
                    guardedCheckCount += 1;

                    if (guardedCheckCount === 1) {
                        return {
                            ...response,
                            GuardResult: 'Your plan doesn’t include enough storage.',
                            GuardResultCode: GUARD_ERROR_CODES.TOO_LITTLE_SPACE,
                        };
                    }

                    return secondCheckPromise;
                }

                return response;
            },
            'post'
        );
        enableSepaFeatureFlag();

        renderWithProviders(<ContextSubscriptionContainer {...props} />);

        await waitFor(() => {
            expect(screen.getByText(/doesn’t include enough storage/i)).toBeInTheDocument();
        });

        fireEvent.click(screen.getByTestId(`cycle-${CYCLE.MONTHLY}`).querySelector('button')!);

        await waitFor(() => {
            expect(screen.queryByText(/doesn’t include enough storage/i)).not.toBeInTheDocument();
            expect(screen.getByTestId('confirm')).toBeEnabled();
        });

        await waitFor(() => {
            expect(
                apiMock.mock.calls.filter(
                    ([request]) =>
                        request.url === 'payments/v5/subscription/check' && request.data?.ValidateGuards === true
                ).length
            ).toBe(2);
        });

        resolveSecondCheck!({
            ...getOptimisticCheckResult({
                planIDs: props.planIDs!,
                cycle: CYCLE.MONTHLY,
                currency: 'CHF',
                plansMap: getPlansMap(getLongTestPlans(), 'CHF', false),
            }),
            AmountDue: 999,
            Coupon: null,
            SubscriptionMode: 0 as any,
            BaseRenewAmount: null,
            RenewCycle: null,
            requestData: {
                Plans: props.planIDs!,
                Currency: 'CHF',
                Cycle: CYCLE.MONTHLY,
            },
            GuardResult: [],
        });

        await waitFor(() => {
            expect(screen.getByTestId('confirm')).toBeEnabled();
        });
        expect(screen.queryByText(/doesn’t include enough storage/i)).not.toBeInTheDocument();
    });

    it('disables Continue after a check error and does not claim the purchase is allowed', async () => {
        addApiMock(
            'payments/v5/subscription/check',
            () => {
                throw { data: { Code: 2011, Error: 'Temporary failure' } };
            },
            'post'
        );
        enableSepaFeatureFlag();

        renderWithProviders(<ContextSubscriptionContainer {...props} />);

        await waitFor(() => {
            expect(screen.getByTestId('confirm')).toBeDisabled();
        });

        expect(screen.queryByText(/doesn’t include enough storage/i)).not.toBeInTheDocument();
    });

    it('enables Continue again when a later check succeeds', async () => {
        addApiMock(
            'payments/v5/subscription/check',
            ({ data }: { data: CheckSubscriptionData }) => {
                if (data.Cycle === CYCLE.YEARLY) {
                    throw {
                        data: { Code: 2000, Error: 'Unable to combine the new plan with the existing subscriptions.' },
                    };
                }

                const result = getOptimisticCheckResult({
                    planIDs: data.Plans,
                    cycle: data.Cycle,
                    currency: data.Currency,
                    plansMap: getPlansMap(getLongTestPlans(), data.Currency, false),
                });

                return { ...result, AmountDue: result.Amount, requestData: data };
            },
            'post'
        );
        enableSepaFeatureFlag();

        renderWithProviders(<ContextSubscriptionContainer {...props} />);

        await waitFor(() => {
            expect(screen.getByTestId('confirm')).toBeDisabled();
        });

        fireEvent.click(screen.getByTestId(`cycle-${CYCLE.MONTHLY}`).querySelector('button')!);

        await waitFor(() => {
            expect(screen.getByTestId('confirm')).toBeEnabled();
        });
    });

    it('sends ValidateGuards: false when only currency changes', async () => {
        await initialize(props);

        await waitFor(() => {
            expect(screen.getByTestId('container-subscription-amout-due')).toBeInTheDocument();
        });

        const guardChecksBefore = apiMock.mock.calls.filter(
            ([request]) => request.url === 'payments/v5/subscription/check' && request.data?.ValidateGuards === true
        ).length;

        await waitFor(() => {
            expect(screen.getByTestId('currency-selector')).toBeEnabled();
        });
        fireEvent.click(screen.getByTestId('currency-selector'));
        fireEvent.click(screen.getByTestId('currency-option-USD'));

        await waitFor(() => {
            expect(screen.getByTestId('container-subscription-amout-due')).toBeInTheDocument();
        });

        const guardChecksAfter = apiMock.mock.calls.filter(
            ([request]) => request.url === 'payments/v5/subscription/check' && request.data?.ValidateGuards === true
        ).length;

        expect(guardChecksAfter).toBe(guardChecksBefore);
    });

    it('keeps the guard verdict when a passive re-check returns no guard result', async () => {
        addApiMock(
            'payments/v5/subscription/check',
            ({ data }: { data: CheckSubscriptionData }) => {
                const result = getOptimisticCheckResult({
                    planIDs: data.Plans,
                    cycle: data.Cycle,
                    currency: data.Currency,
                    plansMap: getPlansMap(getLongTestPlans(), data.Currency, false),
                });

                const response = {
                    ...result,
                    AmountDue: result.Amount,
                };

                // Only validating checks get a guard verdict; passive checks answer without guard fields.
                if (data.ValidateGuards) {
                    return {
                        ...response,
                        GuardResult: 'Your plan doesn’t include enough storage.',
                        GuardResultCode: GUARD_ERROR_CODES.TOO_LITTLE_SPACE,
                    };
                }

                return response;
            },
            'post'
        );
        enableSepaFeatureFlag();

        renderWithProviders(<ContextSubscriptionContainer {...props} />);

        await waitFor(() => {
            expect(screen.getByText(/doesn’t include enough storage/i)).toBeInTheDocument();
        });
        expect(screen.getByTestId('confirm')).toBeDisabled();

        fireEvent.click(screen.getByTestId('currency-selector'));
        fireEvent.click(screen.getByTestId('currency-option-USD'));

        await waitFor(() => {
            expect(
                apiMock.mock.calls.some(
                    ([request]) =>
                        request.url === 'payments/v5/subscription/check' &&
                        request.data?.Currency === 'USD' &&
                        request.data?.ValidateGuards === false
                )
            ).toBe(true);
        });
        // The selector re-renders from the same state update that commits the new check result,
        // so once it shows USD the passive response has definitively landed.
        await waitFor(() => {
            expect(screen.getByTestId('currency-selector')).toHaveTextContent('USD');
        });

        expect(screen.getByText(/doesn’t include enough storage/i)).toBeInTheDocument();
        expect(screen.getByTestId('confirm')).toBeDisabled();
    });

    it('clears guard feedback when reverting to the current subscription', async () => {
        props.subscription = buildSubscription({
            planName: PLANS.MAIL,
            cycle: CYCLE.YEARLY,
            currency: 'CHF',
        });
        props.planIDs = { [PLANS.DRIVE]: 1 };
        props.disablePlanSelection = false;

        addApiMock(
            'payments/v5/subscription/check',
            ({ data }: { data: CheckSubscriptionData }) => {
                const result = getOptimisticCheckResult({
                    planIDs: data.Plans,
                    cycle: data.Cycle,
                    currency: data.Currency,
                    plansMap: getPlansMap(getLongTestPlans(), data.Currency, false),
                });

                const response = {
                    ...result,
                    AmountDue: result.Amount,
                };

                if (data.ValidateGuards) {
                    return {
                        ...response,
                        GuardResult: 'Your plan doesn’t include enough storage.',
                        GuardResultCode: GUARD_ERROR_CODES.TOO_LITTLE_SPACE,
                    };
                }

                return response;
            },
            'post'
        );
        enableSepaFeatureFlag();

        renderWithProviders(<ContextSubscriptionContainer {...props} />);

        await waitFor(() => {
            expect(screen.getByText(/doesn’t include enough storage/i)).toBeInTheDocument();
        });
        expect(screen.getByTestId('confirm')).toBeDisabled();

        fireEvent.click(screen.getByText('Back'));

        await waitFor(() => {
            expect(screen.getByTestId('b2c-plan')).toBeInTheDocument();
        });
        fireEvent.click(screen.getByTestId(`select-${PLANS.MAIL}`));

        await waitFor(() => {
            expect(screen.getByTestId('subscription-checkout')).toBeInTheDocument();
            expect(screen.queryByText(/doesn’t include enough storage/i)).not.toBeInTheDocument();
        });
    });

    describe('offer', () => {
        const getCheckPayloads = (): CheckSubscriptionData[] =>
            apiMock.mock.calls
                .map(([request]) => request)
                .filter((request) => request.url === 'payments/v5/subscription/check')
                .map((request) => request.data);

        const enableOffersFlag = () => {
            vi.spyOn(useFlagModule, 'useFlag').mockImplementation((flag) => flag === 'PaymentsOffers');
        };

        beforeEach(() => {
            props.step = SUBSCRIPTION_STEPS.CHECKOUT;
            props.planIDs = { [PLANS.MAIL]: 1 };
            props.coupon = 'COUPON';
            props.offer = 'SPRING';
        });

        it('checks the offer together with the coupon when PaymentsOffers is on', async () => {
            mockCheckResult();
            enableOffersFlag();
            renderWithProviders(<ContextSubscriptionContainer {...props} />);
            await waitUntilChecked();
            await waitFor(() => expect(getCheckPayloads().length).toBeGreaterThan(0));

            const payloads = getCheckPayloads();
            payloads.forEach((payload) => {
                expect(payload.Offer).toBe('SPRING');
                expect(payload.Codes).toEqual(['COUPON']);
            });
        });

        it('subscribes with the offer the check applied', async () => {
            mockCheckResult({ AmountDue: 0, OfferName: 'SPRING' });
            enableOffersFlag();
            const { container } = renderWithProviders(<ContextSubscriptionContainer {...props} />);
            await waitFor(() => expect(getCheckPayloads().length).toBeGreaterThan(0));
            await waitFor(() => expect(screen.getByTestId('subscription-amout-due')).toBeInTheDocument());

            fireEvent.submit(container.querySelector('form')!);

            await waitFor(() => {
                expect(apiMock).toHaveBeenCalledWith(
                    expect.objectContaining({
                        url: 'payments/v5/subscription',
                        data: expect.objectContaining({ Offer: 'SPRING' }),
                    })
                );
            });
        });

        it('subscribes without the offer when the check did not apply it', async () => {
            mockCheckResult({ AmountDue: 0, OfferName: null });
            enableOffersFlag();
            const { container } = renderWithProviders(<ContextSubscriptionContainer {...props} />);
            await waitFor(() => expect(getCheckPayloads().length).toBeGreaterThan(0));
            await waitFor(() => expect(screen.getByTestId('subscription-amout-due')).toBeInTheDocument());

            fireEvent.submit(container.querySelector('form')!);

            await waitFor(() => {
                expect(apiMock).toHaveBeenCalledWith(expect.objectContaining({ url: 'payments/v5/subscription' }));
            });
            const subscribeCall = apiMock.mock.calls.find(([request]) => request.url === 'payments/v5/subscription');
            expect(subscribeCall![0].data.Offer).toBeUndefined();
        });

        it('checks the other cycles with the offer and the coupon', async () => {
            mockCheckResult();
            enableOffersFlag();
            renderWithProviders(<ContextSubscriptionContainer {...props} />);
            await waitFor(() =>
                expect(new Set(getCheckPayloads().map((payload) => payload.Cycle)).size).toBeGreaterThan(1)
            );

            getCheckPayloads().forEach((payload) => expect(payload.Offer).toBe('SPRING'));
        });

        it('prices the plan selection with the coupon next to the offer when PaymentsOffers is on', async () => {
            props.step = SUBSCRIPTION_STEPS.PLAN_SELECTION;
            const planSelection = vi.spyOn(PlanSelectionModule, 'default');
            mockCheckResult();
            enableOffersFlag();
            renderWithProviders(<ContextSubscriptionContainer {...props} />);
            await screen.findByText('Select a plan');

            expect(planSelection).toHaveBeenCalled();
            planSelection.mock.calls.forEach(([planSelectionProps]) => {
                expect(planSelectionProps.coupon).toBe('COUPON');
            });
        });

        it('ignores the offer and keeps the coupon when PaymentsOffers is off', async () => {
            mockCheckResult();
            vi.spyOn(useFlagModule, 'useFlag').mockReturnValue(false);
            renderWithProviders(<ContextSubscriptionContainer {...props} />);
            await waitUntilChecked();
            await waitFor(() => expect(getCheckPayloads().length).toBeGreaterThan(0));

            const payloads = getCheckPayloads();
            payloads.forEach((payload) => {
                expect(payload).not.toHaveProperty('Offer');
                expect(payload.Codes).toEqual(['COUPON']);
            });
        });

        const getPlansOffers = () =>
            apiMock.mock.calls
                .map(([request]) => request)
                .filter((request) => request.url === queryPlans({}).url)
                .map((request) => request.params?.Offer);

        it('loads the plans with the offer when PaymentsOffers is on', async () => {
            mockCheckResult();
            enableOffersFlag();
            renderWithProviders(<ContextSubscriptionContainer {...props} />);
            await waitUntilChecked();

            await waitFor(() => expect(getPlansOffers()).toContain('SPRING'));
        });

        it('never loads the plans with the offer when PaymentsOffers is off', async () => {
            mockCheckResult();
            vi.spyOn(useFlagModule, 'useFlag').mockReturnValue(false);
            renderWithProviders(<ContextSubscriptionContainer {...props} />);
            await waitUntilChecked();
            await wait(0);

            expect(getPlansOffers().filter(Boolean)).toEqual([]);
        });
    });
});
