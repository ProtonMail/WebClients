import { render, screen, within } from '@testing-library/react';

import { COUPON_CODES, CYCLE, FREE_SUBSCRIPTION, PLANS } from '@proton/payments/core/constants';
import { isRegionalCurrency, mapRegionalCurrencyToCountry } from '@proton/payments/core/currencies';
import type { Currency, Cycle } from '@proton/payments/core/interface';
import { FREE_PLAN } from '@proton/payments/core/subscription/freePlans';
import { buildMultiSubscriptionContextFromSubscription } from '@proton/payments/testing/buildMultiSubscriptionContext';
import { getLongTestPlans } from '@proton/payments/testing/data-plans';
import { APPS } from '@proton/shared/lib/constants';
import { Audience } from '@proton/shared/lib/interfaces/Subscription';
import { buildUser } from '@proton/shared/testing/buildUser';
import { useFlag } from '@proton/unleash/useFlag';

import PlanSelection, { type SelectedProductPlans, type UpgradePageMailPlusMonthlyConfig } from './PlanSelection';

vi.mock('@proton/app-context/useConfig', () => ({
    __esModule: true,
    useConfig: vi.fn().mockReturnValue({
        APP_NAME: 'proton-account',
    }),
}));

vi.mock('@proton/account/user/hooks', () => ({
    useUser: () => [buildUser({ Subscribed: 0, isFree: true, isPaid: false })],
}));

vi.mock('../OfferPrice', () => ({
    OfferPrice: ({ planToCheck, suffix, couponAppliedSuffix }: any) => (
        <span data-testid={`price-${Object.keys(planToCheck.planIDs)[0]}`} data-coupon={planToCheck.coupon ?? ''}>
            {couponAppliedSuffix ?? suffix}
        </span>
    ),
}));

const defaultSelectedProductPlans: SelectedProductPlans = {
    [Audience.B2C]: PLANS.MAIL,
    [Audience.B2B]: PLANS.MAIL_PRO,
    [Audience.FAMILY]: PLANS.FAMILY,
};

const mailPlusMonthlyFirstConfig: UpgradePageMailPlusMonthlyConfig = {
    recommendMailPlusMonthly: true,
    promoCoupon: COUPON_CODES.TRYMAILPLUS0724,
    initialCycle: CYCLE.MONTHLY,
};

const renderPlanSelection = ({
    config,
    cycle = CYCLE.MONTHLY,
    audience = Audience.B2C,
    selectedProductPlans = defaultSelectedProductPlans,
    currency = 'USD',
}: {
    config?: UpgradePageMailPlusMonthlyConfig;
    cycle?: Cycle;
    audience?: Audience;
    selectedProductPlans?: SelectedProductPlans;
    currency?: Currency;
} = {}) => {
    const plans = isRegionalCurrency(currency)
        ? getLongTestPlans().map((plan) => ({ ...plan, Currency: currency }))
        : getLongTestPlans();

    return render(
        <PlanSelection
            app={APPS.PROTONMAIL}
            mode="settings"
            audience={audience}
            onChangeAudience={vi.fn()}
            freePlan={FREE_PLAN}
            plans={plans}
            currency={currency}
            paymentStatus={{ CountryCode: mapRegionalCurrencyToCountry(currency) ?? 'CH', VendorStates: {} as any }}
            cycle={cycle}
            onChangeCycle={vi.fn()}
            hasPlanSelectionComparison={false}
            subscription={FREE_SUBSCRIPTION}
            onChangePlanIDs={vi.fn()}
            onChangeCurrency={vi.fn()}
            selectedProductPlans={selectedProductPlans}
            onChangeSelectedProductPlans={vi.fn()}
            paymentsApi={{} as any}
            multiSubscriptionContext={buildMultiSubscriptionContextFromSubscription(FREE_SUBSCRIPTION)}
            mailPlusMonthlyExperiment={config}
        />
    );
};

const getCardOrder = (testId: string) => {
    return Array.from(screen.getByTestId(testId).querySelectorAll('.plan-selection-plan')).map((card) =>
        card.getAttribute('data-testid')
    );
};

const getRecommendedCards = () => {
    return Array.from(document.querySelectorAll('.plan-selection-plan-recommended')).map((card) =>
        card.getAttribute('data-testid')
    );
};

const getCycleButton = (name: string) => {
    return screen.getByRole('button', { name: new RegExp(`^Billing cycle: ${name}(,|$)`) });
};

beforeEach(() => {
    vi.mocked(useFlag).mockReturnValue(false);
});

describe('PlanSelection on the upgrade page', () => {
    it("renders today's upgrade page when no experiment config is passed", () => {
        renderPlanSelection({ cycle: CYCLE.YEARLY });

        expect(getRecommendedCards()).toEqual([PLANS.BUNDLE]);
        expect(screen.getAllByText('+')).toHaveLength(6);
        expect(screen.queryByTestId('cycle-recommended-label')).not.toBeInTheDocument();
        expect(screen.queryByTestId('plan-selection-header-controls')).not.toBeInTheDocument();
        expect(getCycleButton('12 months')).toHaveAttribute('aria-pressed', 'true');
        expect(screen.getByTestId(`price-${PLANS.MAIL}`)).toHaveTextContent('/month');
        expect(screen.getByTestId(`price-${PLANS.MAIL}`)).toHaveAttribute('data-coupon', '');
    });

    it("doesn't price Mail Plus with the promo on 1 month when no experiment config is passed", () => {
        renderPlanSelection({ cycle: CYCLE.MONTHLY });

        expect(screen.getByTestId(`price-${PLANS.MAIL}`)).toHaveTextContent('/month');
        expect(screen.getByTestId(`price-${PLANS.MAIL}`)).toHaveAttribute('data-coupon', '');
        expect(getRecommendedCards()).toEqual([PLANS.BUNDLE]);
    });

    describe('Mail Plus monthly variant', () => {
        it('recommends Mail Plus and not Unlimited on the Individual tab, keeping the card order', () => {
            const { unmount } = renderPlanSelection();
            const controlOrder = getCardOrder('b2c-plan');
            expect(controlOrder).toEqual([PLANS.MAIL, PLANS.BUNDLE, PLANS.DUO]);
            unmount();

            renderPlanSelection({ config: mailPlusMonthlyFirstConfig });
            expect(getCardOrder('b2c-plan')).toEqual(controlOrder);
            expect(getRecommendedCards()).toEqual([PLANS.MAIL]);
        });

        it('highlights only the Mail Plus card as recommended', () => {
            renderPlanSelection({ config: mailPlusMonthlyFirstConfig });

            expect(getRecommendedCards()).toEqual([PLANS.MAIL]);
            expect(screen.getByTestId(PLANS.MAIL)).toHaveClass('border-primary');
            expect(within(screen.getByTestId(PLANS.MAIL)).getByText('Recommended')).toBeInTheDocument();
            expect(screen.getByTestId(PLANS.BUNDLE)).not.toHaveClass('border-primary');
        });

        it('recommends no Individual card when the first card is switched to Drive Plus', () => {
            renderPlanSelection({
                config: mailPlusMonthlyFirstConfig,
                selectedProductPlans: { ...defaultSelectedProductPlans, [Audience.B2C]: PLANS.DRIVE },
            });

            expect(getRecommendedCards()).toEqual([]);
        });

        it('keeps Unlimited recommended and 1 month unlabelled when the link picked a plan or cycle', () => {
            renderPlanSelection({
                config: { ...mailPlusMonthlyFirstConfig, recommendMailPlusMonthly: false, initialCycle: undefined },
                cycle: CYCLE.YEARLY,
            });

            expect(getRecommendedCards()).toEqual([PLANS.BUNDLE]);
            expect(screen.queryByTestId('cycle-recommended-label')).not.toBeInTheDocument();
        });

        it('selects the 1-month billing tab with no Recommended label and leaves 12 months unlabelled', () => {
            renderPlanSelection({ config: mailPlusMonthlyFirstConfig });

            const oneMonth = getCycleButton('1 month');
            expect(oneMonth).toHaveAttribute('aria-pressed', 'true');
            expect(oneMonth).toHaveAccessibleName('Billing cycle: 1 month');
            expect(screen.queryByTestId('cycle-recommended-label')).not.toBeInTheDocument();
        });

        it('renders the tabs, billing period and currency selector in one wrapping header row', () => {
            renderPlanSelection({ config: mailPlusMonthlyFirstConfig });

            const controls = screen.getByTestId('plan-selection-header-controls');
            const tabsRoot = screen.getByRole('tablist').closest('.tabs');

            expect(tabsRoot).toHaveClass('flex', 'flex-wrap');
            expect(tabsRoot).toContainElement(controls);
            expect(controls).toHaveClass('flex', 'flex-wrap', 'ml-auto', 'justify-end');
            expect(controls).toContainElement(getCycleButton('1 month'));
            expect(controls).toContainElement(screen.getByTestId('currency-selector'));
            // The billing period sits just before the currency selector
            expect(controls.firstElementChild).toContainElement(getCycleButton('1 month'));
        });

        it('shows no product logos above the plan cards', () => {
            renderPlanSelection({ config: mailPlusMonthlyFirstConfig });

            expect(screen.queryAllByText('+')).toHaveLength(0);
        });

        it.each(['USD', 'EUR', 'CHF'] as const)(
            "shows Mail Plus at 1 %s 'for the first month' on 1 month without waiting for the backend price",
            (currency) => {
                renderPlanSelection({ config: mailPlusMonthlyFirstConfig, currency });

                const mailCard = screen.getByTestId(PLANS.MAIL);
                expect(within(mailCard).queryByTestId(`price-${PLANS.MAIL}`)).not.toBeInTheDocument();
                expect(mailCard).toHaveTextContent(/(^|\D)1\D*for the first month/);
                expect(screen.getByTestId(`price-${PLANS.BUNDLE}`)).toHaveAttribute('data-coupon', '');
                expect(screen.getByTestId(`price-${PLANS.BUNDLE}`)).toHaveTextContent('/month');
            }
        );

        it('prices Mail Plus in a regional currency with the promo coupon from the backend', () => {
            renderPlanSelection({ config: mailPlusMonthlyFirstConfig, currency: 'BRL' });

            const mailPrice = screen.getByTestId(`price-${PLANS.MAIL}`);
            expect(mailPrice).toHaveAttribute('data-coupon', COUPON_CODES.TRYMAILPLUS0724);
            expect(mailPrice).toHaveTextContent('for the first month');
        });

        it("shows Mail Plus at the regular price with '/month' on 12 months", () => {
            renderPlanSelection({ config: mailPlusMonthlyFirstConfig, cycle: CYCLE.YEARLY });

            const mailPrice = screen.getByTestId(`price-${PLANS.MAIL}`);
            expect(mailPrice).toHaveAttribute('data-coupon', '');
            expect(mailPrice).toHaveTextContent('/month');
        });

        it('recommends Unlimited on 12 months, as Control does', () => {
            const { unmount } = renderPlanSelection({ cycle: CYCLE.YEARLY });
            const controlRecommended = getRecommendedCards();
            expect(controlRecommended).toEqual([PLANS.BUNDLE]);
            unmount();

            renderPlanSelection({ config: mailPlusMonthlyFirstConfig, cycle: CYCLE.YEARLY });
            expect(getRecommendedCards()).toEqual(controlRecommended);
            expect(screen.getByTestId(PLANS.BUNDLE)).toHaveClass('border-primary');
            expect(screen.getByTestId(PLANS.MAIL)).not.toHaveClass('border-primary');
        });

        it("shows Mail Plus at the regular price with '/month' when there is no promo coupon", () => {
            renderPlanSelection({ config: { ...mailPlusMonthlyFirstConfig, promoCoupon: undefined } });

            const mailPrice = screen.getByTestId(`price-${PLANS.MAIL}`);
            expect(mailPrice).toHaveAttribute('data-coupon', '');
            expect(mailPrice).toHaveTextContent('/month');
            expect(getRecommendedCards()).toEqual([PLANS.MAIL]);
        });

        it.each([Audience.FAMILY, Audience.B2B])(
            "keeps today's cards, recommended plan and unlabelled billing tabs on the %s tab, with the one-line header and no logos",
            (audience) => {
                const { unmount } = renderPlanSelection({ audience, cycle: CYCLE.YEARLY });
                const controlRecommended = getRecommendedCards();
                const controlCards = Array.from(document.querySelectorAll('.plan-selection-plan')).map((card) =>
                    card.getAttribute('data-testid')
                );
                unmount();

                renderPlanSelection({ config: mailPlusMonthlyFirstConfig, audience, cycle: CYCLE.YEARLY });

                expect(getRecommendedCards()).toEqual(controlRecommended);
                expect(
                    Array.from(document.querySelectorAll('.plan-selection-plan')).map((card) =>
                        card.getAttribute('data-testid')
                    )
                ).toEqual(controlCards);
                expect(screen.queryByTestId('cycle-recommended-label')).not.toBeInTheDocument();
                expect(getCycleButton('12 months')).toHaveAttribute('aria-pressed', 'true');
                expect(screen.getByTestId('plan-selection-header-controls')).toBeInTheDocument();
                expect(screen.queryAllByText('+')).toHaveLength(0);
                document.querySelectorAll('[data-testid^="price-"]').forEach((price) => {
                    expect(price).toHaveAttribute('data-coupon', '');
                });
            }
        );
    });
});
