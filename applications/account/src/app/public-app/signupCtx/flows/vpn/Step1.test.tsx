import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import ModalsProvider from '@proton/components/containers/modals/Provider';
import { renderWithProviders } from '@proton/components/testing/renderWithProviders';
import type * as PaymentFacadeModule from '@proton/payments-ui/client-extensions/usePaymentFacade';
import type * as BillingAddressModule from '@proton/payments-ui/ui/billing-address/hooks/useBillingAddress';
import { getCheckoutUi, getOptimisticCheckResult } from '@proton/payments/core/checkout';
import { COUPON_CODES, CYCLE, PAYMENT_METHOD_TYPES, PLANS } from '@proton/payments/core/constants';
import { getOptimisticPaymentStatus } from '@proton/payments/core/payment-status';
import type { PlanToCheck } from '@proton/payments/core/subscription/plan-to-check';
import { PLANS_MAP } from '@proton/payments/testing/data-plans';
import { createMockModel, createMockSignupParameters } from '@proton/payments/testing/signup';
import { TelemetryAccountSignupEvents } from '@proton/shared/lib/api/telemetry';
import { SubscriptionMode } from '@proton/shared/lib/payments/subscription/constants';

import { Steps } from '../../../single-signup-v2/interface';
import Step1 from './Step1';
import type { Measure } from './interface';

vi.mock('./PaymentSummary', () => ({
    __esModule: true,
    default: ({ giftCode, upsellToggle }: any) => (
        <div>
            {giftCode}
            {upsellToggle}
        </div>
    ),
}));

const applyCodeErrors = vi.hoisted((): string[] => []);

vi.mock('./GiftCodeSummary', () => ({
    __esModule: true,
    default: ({ coupon, onApplyCode, onRemoveCode }: any) => (
        <>
            {coupon && <span>{`${coupon.code}: ${coupon.discount} ${coupon.currency}`}</span>}
            <button
                onClick={() =>
                    onApplyCode('GIFT10').catch((error: Error) => {
                        applyCodeErrors.push(error.message);
                    })
                }
            >
                apply code
            </button>
            <button onClick={() => onRemoveCode()}>remove code</button>
        </>
    ),
}));

vi.mock('./CycleSelector', () => ({
    __esModule: true,
    default: ({ onGetTheDeal }: any) => (
        <button onClick={() => onGetTheDeal({ cycle: 12, planIDs: undefined })}>change cycle</button>
    ),
}));

const mockSelectMethod = vi.fn();
vi.mock('@proton/payments-ui/containers/payments/PaymentWrapper', () => ({
    __esModule: true,
    default: ({ confirmUserMethod }: any) => (
        <button onClick={() => confirmUserMethod(PAYMENT_METHOD_TYPES.CHARGEBEE_CARD, mockSelectMethod)}>
            pay with card
        </button>
    ),
}));

/** The deposit address shown to the user, and the method they picked */
const mockBitcoin = {
    token: null as string | null,
    selectedMethodValue: undefined as string | undefined,
};
vi.mock('@proton/payments-ui/client-extensions/usePaymentFacade', async (importOriginal) => {
    const actual = await importOriginal<typeof PaymentFacadeModule>();
    return {
        ...actual,
        usePaymentFacade: (...args: Parameters<typeof actual.usePaymentFacade>) => {
            const facade = actual.usePaymentFacade(...args);
            return {
                ...facade,
                selectedMethodValue: mockBitcoin.selectedMethodValue ?? facade.selectedMethodValue,
                bitcoinChargebee: {
                    ...facade.bitcoinChargebee,
                    model: { ...facade.bitcoinChargebee.model, token: mockBitcoin.token },
                },
            };
        },
    };
});

const mockBillingAddressProps: { current?: { onBillingAddressChange?: (billingAddress: any) => void } } = {};
vi.mock('@proton/payments-ui/ui/billing-address/hooks/useBillingAddress', async (importOriginal) => {
    const actual = await importOriginal<typeof BillingAddressModule>();
    return {
        ...actual,
        useBillingAddress: (props: Parameters<typeof actual.useBillingAddress>[0]) => {
            mockBillingAddressProps.current = props;
            return actual.useBillingAddress(props);
        },
    };
});

const mockAccountStepDetails = vi.fn((_: { defaultEmail?: string }) => null);
vi.mock('../../../single-signup-v2/AccountStepDetails', () => ({
    __esModule: true,
    default: (props: { defaultEmail?: string }) => mockAccountStepDetails(props),
}));

const plansMap = PLANS_MAP as any;
const { subscriptionData } = createMockModel();
const options = {
    ...subscriptionData,
    planIDs: { [PLANS.VPN2024]: 1 },
    cycle: CYCLE.MONTHLY,
    currency: 'CHF' as const,
    vatNumber: 'VAT-123',
};

const getPrice = (planToCheck: PlanToCheck) => {
    const checkResult = getOptimisticCheckResult({ ...planToCheck, plansMap });
    return { checkResult, checkoutUi: getCheckoutUi({ planIDs: planToCheck.planIDs, plansMap, checkResult }) };
};

const getPriceOrFallback = (planToCheck: PlanToCheck) => ({ ...getPrice(planToCheck), loading: false });

const payments = {
    initializationStatus: { triggered: true, pricingInitialized: true },
    options,
    plansMap,
    paymentStatus: undefined,
    optimisticPaymentStatus: getOptimisticPaymentStatus({ Bitcoin: true }),
    loadingPaymentDetails: false,
    checkResult: options.checkResult,
    checkoutUi: getPrice(options).checkoutUi,
    billingAddress: options.billingAddress,
    paymentsApi: {},
    getPrice: () => null,
    getPriceOrFallback,
    loadingPrice: false,
    checkMultiplePlans: vi.fn(async () => []),
    getAvailableCurrencies: () => ['CHF'],
    selectPlan: vi.fn(),
    selectNewPlan: vi.fn(async (planToCheck: PlanToCheck) => ({
        ...options.checkResult,
        Coupon: planToCheck.coupon ? { Code: planToCheck.coupon, Description: '' } : null,
    })),
    selectFullBillingAddress: vi.fn(),
    setVatNumber: vi.fn(),
};

vi.mock('@proton/payments-ui/ui/context/PaymentContextOptimistic', () => ({
    usePaymentOptimistic: () => payments,
}));

interface HarnessProps {
    email?: string;
    trial?: boolean;
    subscriptionMode?: SubscriptionMode;
    reservedUser?: boolean;
    showThreePlans?: boolean;
    measure?: Measure;
}

const Harness = ({
    email,
    trial = false,
    subscriptionMode = SubscriptionMode.Regular,
    reservedUser,
    showThreePlans = false,
    measure = vi.fn(),
}: HarnessProps) => (
    <ModalsProvider>
        <Step1
            activeBreakpoint={{ viewportWidth: { '>=large': true } } as any}
            mode="pricing"
            options={{ ...options, checkResult: { ...options.checkResult, SubscriptionMode: subscriptionMode } } as any}
            selectedPlan={PLANS_MAP[PLANS.VPN2024] as any}
            linkPlanIDs={{ [PLANS.VPN2024]: 1 }}
            cycleData={{ cycles: [CYCLE.MONTHLY, CYCLE.YEARLY], upsellCycle: CYCLE.YEARLY }}
            isB2bPlan={false}
            showThreePlans={showThreePlans}
            upsellShortPlan={undefined}
            onComplete={vi.fn()}
            model={{ step: Steps.Account, subscriptionData: undefined, reservedUser }}
            sessionUID={undefined}
            upsellImg={<div />}
            measure={measure}
            toAppName="Proton VPN"
            telemetryContext={{} as any}
            signupParameters={{ ...createMockSignupParameters(), email, trial }}
        />
    </ModalsProvider>
);

const render = (props: HarnessProps = {}) =>
    renderWithProviders(<Harness {...props} />, {
        preloadedState: { staticExperiments: { PaypalFirst: 'disabled' } },
    });

describe('VPN Step1 email from the URL', () => {
    beforeEach(() => mockAccountStepDetails.mockClear());

    it('lets the form submit the email from the URL by itself', () => {
        render({ email: 'user@example.com' });
        expect(mockAccountStepDetails).toHaveBeenLastCalledWith(
            expect.objectContaining({ defaultEmail: 'user@example.com' })
        );
    });

    it('leaves a retry to the user once the account is created, so a failing setup cannot loop', () => {
        render({ email: 'user@example.com', reservedUser: true });
        expect(mockAccountStepDetails).toHaveBeenLastCalledWith(expect.objectContaining({ defaultEmail: undefined }));
    });
});

describe('VPN Step1 selection', () => {
    beforeEach(() => {
        payments.selectPlan.mockClear();
        payments.selectNewPlan.mockClear();
    });

    it('selects a new cycle with its automatic coupon', async () => {
        render();

        await userEvent.click(await screen.findByText('change cycle'));

        expect(payments.selectPlan).toHaveBeenCalledWith(
            expect.objectContaining({
                planIDs: { [PLANS.VPN2024]: 1 },
                cycle: CYCLE.YEARLY,
                currency: 'CHF',
                coupon: COUPON_CODES.VPNINTRO449349,
            })
        );
    });

    it('checks the selection with an applied code, and keeps the code for the next selection', async () => {
        render();

        await userEvent.click(await screen.findByText('apply code'));
        await waitFor(() =>
            expect(payments.selectNewPlan).toHaveBeenCalledWith(
                expect.objectContaining({ planIDs: { [PLANS.VPN2024]: 1 }, cycle: CYCLE.MONTHLY, coupon: 'GIFT10' })
            )
        );

        await userEvent.click(await screen.findByText('change cycle'));
        expect(payments.selectPlan).toHaveBeenCalledWith(
            expect.objectContaining({ cycle: CYCLE.YEARLY, coupon: 'GIFT10' })
        );
    });

    it('calls the code invalid when the check applies the default intro coupon instead', async () => {
        applyCodeErrors.length = 0;
        payments.selectNewPlan.mockImplementationOnce(async () => ({
            ...options.checkResult,
            Coupon: { Code: COUPON_CODES.VPNINTRO449349, Description: '' },
        }));
        render();

        await userEvent.click(await screen.findByText('apply code'));

        await waitFor(() => expect(applyCodeErrors).toEqual(['Invalid code']));
    });

    it('accepts a code the check applies', async () => {
        applyCodeErrors.length = 0;
        render();

        await userEvent.click(await screen.findByText('apply code'));

        await waitFor(() => expect(payments.selectNewPlan).toHaveBeenCalled());
        expect(applyCodeErrors).toEqual([]);
    });

    it('checks the selection without a code when the code is removed', async () => {
        render();

        await userEvent.click(await screen.findByText('remove code'));

        await waitFor(() =>
            expect(payments.selectNewPlan).toHaveBeenCalledWith(expect.objectContaining({ coupon: undefined }))
        );
    });
});

describe('VPN Step1 upsell toggle', () => {
    it('keeps the toggle on while the price of the cycle it switched to loads', async () => {
        const { rerender } = render();
        await userEvent.click(screen.getByRole('checkbox'));
        expect(screen.getByRole('checkbox')).toBeChecked();

        // e.g. after a currency change
        payments.getPriceOrFallback = (planToCheck: PlanToCheck) => ({ ...getPrice(planToCheck), loading: true });
        try {
            rerender(<Harness />);

            expect(screen.getByRole('checkbox')).toBeChecked();
            expect(screen.getByRole('checkbox')).toBeDisabled();
        } finally {
            payments.getPriceOrFallback = getPriceOrFallback;
        }
    });
});

describe('VPN Step1 gift code', () => {
    afterEach(() => {
        payments.checkResult = options.checkResult;
    });

    it('shows the discount of the last check in the currency of that check, while the new currency is checked', async () => {
        // The user switched from EUR to CHF, and the check in CHF hasn't returned yet
        payments.checkResult = {
            ...options.checkResult,
            Currency: 'EUR',
            Coupon: { Code: 'GIFT10', Description: 'Gift' },
            CouponDiscount: -500,
        };
        render();

        expect(await screen.findByText('GIFT10: -500 EUR')).toBeInTheDocument();
    });
});

describe('VPN Step1 three plans', () => {
    beforeEach(() => {
        payments.selectPlan.mockClear();
        payments.selectNewPlan.mockClear();
    });

    it('keeps the regular plan selection outside of the experiment', async () => {
        render();

        expect(await screen.findByText('change cycle')).toBeInTheDocument();
        expect(screen.queryByTestId(`three-plans-card-${PLANS.VPN2024}`)).not.toBeInTheDocument();
    });

    it('shows the Free, VPN Plus and Proton Unlimited cards', async () => {
        render({ showThreePlans: true });

        expect(await screen.findByTestId(`three-plans-card-${PLANS.FREE}`)).toBeInTheDocument();
        expect(screen.getByTestId(`three-plans-card-${PLANS.VPN2024}`)).toBeInTheDocument();
        expect(screen.getByTestId(`three-plans-card-${PLANS.BUNDLE}`)).toBeInTheDocument();
        expect(screen.queryByText('change cycle')).not.toBeInTheDocument();
    });

    it('checks Proton Unlimited without the automatic coupon of VPN Plus', async () => {
        render({ showThreePlans: true });

        await userEvent.click(await screen.findByTestId(`three-plans-select-${PLANS.BUNDLE}`));

        expect(payments.selectPlan).toHaveBeenCalledWith(
            expect.objectContaining({ planIDs: { [PLANS.BUNDLE]: 1 }, coupon: undefined })
        );
    });

    it.each([
        ['shows placeholders for the paid plans whose prices are loading', true, 2],
        ['shows the prices once they are loaded', false, 0],
    ])('%s', async (_, loading, placeholders) => {
        payments.getPriceOrFallback = (planToCheck: PlanToCheck) => ({ ...getPrice(planToCheck), loading });
        try {
            render({ showThreePlans: true });

            const cards = [PLANS.FREE, PLANS.VPN2024, PLANS.BUNDLE].map((plan) =>
                within(screen.getByTestId(`three-plans-card-${plan}`)).queryAllByTestId('skeleton-loader')
            );
            expect(cards[0]).toHaveLength(0);
            expect(cards.filter((skeletons) => skeletons.length > 0)).toHaveLength(placeholders);
        } finally {
            payments.getPriceOrFallback = getPriceOrFallback;
        }
    });

    it('keeps the code entered by the user when changing plan', async () => {
        render({ showThreePlans: true });

        await userEvent.click(await screen.findByText('apply code'));
        await waitFor(() => expect(payments.selectNewPlan).toHaveBeenCalled());

        await userEvent.click(screen.getByTestId(`three-plans-select-${PLANS.BUNDLE}`));

        expect(payments.selectPlan).toHaveBeenCalledWith(
            expect.objectContaining({ planIDs: { [PLANS.BUNDLE]: 1 }, coupon: 'GIFT10' })
        );
    });

    it.each([PLANS.FREE, PLANS.VPN2024, PLANS.BUNDLE])('measures the click on the CTA of the %s card', async (plan) => {
        const measure = vi.fn().mockResolvedValue(undefined);
        render({ showThreePlans: true, measure });

        await userEvent.click(await screen.findByTestId(`three-plans-select-${plan}`));

        expect(measure).toHaveBeenCalledWith({
            event: TelemetryAccountSignupEvents.planCardClick,
            dimensions: { plan, cycle: expect.any(String) },
        });
    });
});

describe('VPN Step1 trial link', () => {
    const trialUsersNote = 'During the trial period, you can have up to 10 users.';

    it('shows the paid checkout when the backend refused the trial of the link', async () => {
        render({ trial: true, subscriptionMode: SubscriptionMode.Regular });

        expect(await screen.findByText(/Already have an account\?/)).toBeInTheDocument();
        expect(screen.queryByText(trialUsersNote)).not.toBeInTheDocument();
    });

    it('shows the trial checkout when the backend granted the trial of the link', async () => {
        render({ trial: true, subscriptionMode: SubscriptionMode.Trial });

        expect(await screen.findByText(trialUsersNote)).toBeInTheDocument();
        expect(screen.queryByText(/Already have an account\?/)).not.toBeInTheDocument();
    });
});

describe('VPN Step1 Bitcoin deposit address', () => {
    beforeEach(() => {
        payments.selectPlan.mockClear();
        payments.selectNewPlan.mockClear();
        payments.selectFullBillingAddress.mockClear();
        mockSelectMethod.mockClear();
        mockBitcoin.token = 'token-1';
        mockBitcoin.selectedMethodValue = PAYMENT_METHOD_TYPES.CHARGEBEE_BITCOIN;
    });

    afterEach(() => {
        mockBitcoin.token = null;
        mockBitcoin.selectedMethodValue = undefined;
    });

    it('changes the cycle without a warning before a deposit address is shown', async () => {
        mockBitcoin.token = null;
        render();

        await userEvent.click(await screen.findByText('change cycle'));

        expect(screen.queryByText('Change billing period?')).not.toBeInTheDocument();
        expect(payments.selectPlan).toHaveBeenCalledWith(expect.objectContaining({ cycle: CYCLE.YEARLY }));
    });

    it('keeps the cycle when the user cancels the warning', async () => {
        render();

        await userEvent.click(await screen.findByText('change cycle'));
        expect(await screen.findByText('Change billing period?')).toBeInTheDocument();

        await userEvent.click(screen.getByTestId('bitcoin-change-cancel'));

        expect(payments.selectPlan).not.toHaveBeenCalled();
    });

    it('changes the cycle once the user confirms the warning', async () => {
        render();

        await userEvent.click(await screen.findByText('change cycle'));
        await userEvent.click(await screen.findByTestId('bitcoin-change-confirm'));

        expect(payments.selectPlan).toHaveBeenCalledWith(expect.objectContaining({ cycle: CYCLE.YEARLY }));
    });

    it('warns before a code changes the amount', async () => {
        render();

        await userEvent.click(await screen.findByText('apply code'));
        expect(await screen.findByText('Apply code?')).toBeInTheDocument();
        expect(payments.selectNewPlan).not.toHaveBeenCalled();

        await userEvent.click(screen.getByTestId('bitcoin-change-confirm'));

        await waitFor(() =>
            expect(payments.selectNewPlan).toHaveBeenCalledWith(expect.objectContaining({ coupon: 'GIFT10' }))
        );
    });

    it('keeps the billing address of the deposit address when the user cancels the warning', async () => {
        render();
        await screen.findByText('change cycle');
        payments.selectFullBillingAddress.mockClear();

        act(() => mockBillingAddressProps.current?.onBillingAddressChange?.({ CountryCode: 'DE', State: null }));
        expect(await screen.findByText('Change billing address?')).toBeInTheDocument();

        await userEvent.click(screen.getByTestId('bitcoin-change-cancel'));

        expect(payments.selectFullBillingAddress).not.toHaveBeenCalledWith(
            expect.objectContaining({ CountryCode: 'DE' })
        );
    });

    it('warns before leaving Bitcoin for another payment method', async () => {
        render();

        await userEvent.click(await screen.findByText('pay with card'));
        expect(await screen.findByText('Change payment method?')).toBeInTheDocument();
        expect(mockSelectMethod).not.toHaveBeenCalled();

        await userEvent.click(screen.getByTestId('bitcoin-change-confirm'));

        expect(mockSelectMethod).toHaveBeenCalled();
    });
});
