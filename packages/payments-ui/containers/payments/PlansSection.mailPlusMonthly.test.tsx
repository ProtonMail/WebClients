import type { ReactNode } from 'react';
import { MemoryRouter } from 'react-router-dom';

import { act, fireEvent, render, screen } from '@testing-library/react';

import { COUPON_CODES, CYCLE, FREE_SUBSCRIPTION, PLANS } from '@proton/payments/core/constants';
import { FREE_PLAN } from '@proton/payments/core/subscription/freePlans';
import { getLongTestPlans } from '@proton/payments/testing/data-plans';
import { APPS } from '@proton/shared/lib/constants';
import { Audience } from '@proton/shared/lib/interfaces/Subscription';
import { buildUser } from '@proton/shared/testing/buildUser';

import PlansSection from './PlansSection';
import { getUpgradePageMailPlusMonthlyConfig } from './subscription/helpers/getUpgradePageMailPlusMonthly';
import { useUpgradePageMailPlusMonthlyExperiment } from './subscription/helpers/useUpgradePageMailPlusMonthlyExperiment';

const mockOpenSubscriptionModal = vi.fn();
const mockPlanSelectionProps = vi.fn();

vi.mock('@proton/components/containers/payments/subscription/PlanSelection', () => ({
    __esModule: true,
    default: (props: any) => {
        mockPlanSelectionProps(props);
        return (
            <div>
                <span data-testid="cycle">{props.cycle}</span>
                <span data-testid="audience">{props.audience}</span>
                <button type="button" onClick={() => props.onChangePlanIDs({ mail2022: 1 }, 1, 'USD')}>
                    Mail Plus 1 month
                </button>
                <button type="button" onClick={() => props.onChangePlanIDs({ mail2022: 1 }, 12, 'USD')}>
                    Mail Plus 12 months
                </button>
                <button type="button" onClick={() => props.onChangePlanIDs({ bundle2022: 1 }, 1, 'USD')}>
                    Unlimited 1 month
                </button>
                <button type="button" onClick={() => props.onChangeAudience('b2c')}>
                    Individuals
                </button>
                <button type="button" onClick={() => props.onChangeAudience('family')}>
                    Families
                </button>
                <button type="button" onClick={() => props.onChangeAudience('b2b')}>
                    Businesses
                </button>
                <button type="button" onClick={() => props.onChangeCycle(1)}>
                    Pick 1 month
                </button>
                <button type="button" onClick={() => props.onChangeCycle(12)}>
                    Pick 12 months
                </button>
            </div>
        );
    },
}));

vi.mock('@proton/payments-hooks/subscription/subscriptionModalContext', () => ({
    useSubscriptionModal: () => [mockOpenSubscriptionModal, false],
}));

vi.mock('@proton/components/containers/payments/subscription/UpsellModalTelemetryProvider', () => ({
    UpsellModalTelemetryProvider: ({ children }: { children: ReactNode }) => children,
}));

vi.mock('../../ui/context/PaymentContext', () => ({
    PaymentsContextProvider: ({ children }: { children: ReactNode }) => children,
}));

vi.mock('./plansSectionTelemetry', () => ({
    usePlansSectionTelemetry: () => ({
        sendPageLoad: vi.fn(),
        sendCtaClick: vi.fn(),
        sendSubscriptionSuccess: vi.fn(),
    }),
}));

vi.mock('@proton/payments/telemetry/telemetry', () => ({
    checkoutTelemetry: { reportInitialization: vi.fn() },
}));

vi.mock('@proton/components/hooks/useLoad', () => ({
    __esModule: true,
    default: vi.fn(),
}));

vi.mock('@proton/components/containers/desktop/useHasInboxDesktopInAppPayments', () => ({
    useHasInboxDesktopInAppPayments: () => false,
}));

vi.mock('@proton/account/user/hooks', () => ({
    useUser: () => [buildUser({ Subscribed: 0, isFree: true, isPaid: false })],
}));

vi.mock('@proton/account/subscription/hooks', () => ({
    useSubscription: () => [FREE_SUBSCRIPTION, false],
}));

vi.mock('@proton/account/entitlementCatalog/hooks', () => ({
    useEntitlementCatalog: () => [undefined, false],
}));

vi.mock('@proton/account/organization/hooks', () => ({
    useOrganization: () => [undefined, false],
}));

vi.mock('@proton/account/plans/hooks', () => ({
    usePlans: () => [{ plans: getLongTestPlans(), freePlan: FREE_PLAN }, false],
}));

vi.mock('@proton/account/paymentStatus/hooks', () => ({
    usePaymentStatus: () => [{ CountryCode: 'CH', VendorStates: {} }, false],
}));

vi.mock('@proton/app-context/useApi', () => ({
    useApi: () => vi.fn(),
}));

vi.mock('@proton/app-context/useConfig', () => ({
    useConfig: () => ({ APP_NAME: 'proton-account' }),
}));

vi.mock('@proton/payments-hooks/react-extensions/useMultiSubscriptionContext', async () => {
    const { buildMultiSubscriptionContext } = await import('@proton/payments/testing/buildMultiSubscriptionContext');
    const freeUserContext = buildMultiSubscriptionContext([]);
    return { useMultiSubscriptionContext: () => freeUserContext };
});

vi.mock('@proton/payments-hooks/react-extensions/usePaymentsApi', () => ({
    usePaymentsApi: () => ({ paymentsApi: {} }),
}));

vi.mock('@proton/payments-hooks/client-extensions/useAutomaticCurrency', () => ({
    useAutomaticCurrency: () => ['USD', false],
}));

vi.mock('./subscription/helpers/useUpgradePageMailPlusMonthlyExperiment', () => ({
    useUpgradePageMailPlusMonthlyExperiment: vi.fn(),
}));

const setup = ({
    isMailPlusMonthlyFirst = false,
    hasHadSubscription = false,
    loading = false,
    search = '',
}: {
    isMailPlusMonthlyFirst?: boolean;
    hasHadSubscription?: boolean;
    loading?: boolean;
    search?: string;
} = {}) => {
    vi.mocked(useUpgradePageMailPlusMonthlyExperiment).mockImplementation((args) => ({
        loading,
        config: getUpgradePageMailPlusMonthlyConfig({ isMailPlusMonthlyFirst, hasHadSubscription, ...args }),
    }));

    return render(
        <MemoryRouter initialEntries={[`/mail/upgrade${search}`]}>
            <PlansSection app={APPS.PROTONMAIL} />
        </MemoryRouter>
    );
};

const assignMailPlusMonthlyFirst = (rerender: ReturnType<typeof render>['rerender'], search = '') => {
    vi.mocked(useUpgradePageMailPlusMonthlyExperiment).mockImplementation((args) => ({
        loading: false,
        config: getUpgradePageMailPlusMonthlyConfig({
            isMailPlusMonthlyFirst: true,
            hasHadSubscription: false,
            ...args,
        }),
    }));
    rerender(
        <MemoryRouter initialEntries={[`/mail/upgrade${search}`]}>
            <PlansSection app={APPS.PROTONMAIL} />
        </MemoryRouter>
    );
};

const getLastPlanSelectionProps = () => mockPlanSelectionProps.mock.lastCall?.[0];
const getCycle = () => Number(screen.getByTestId('cycle').textContent);
const getLastModalCall = () => mockOpenSubscriptionModal.mock.lastCall?.[0];

beforeEach(() => {
    vi.clearAllMocks();
});

describe('PlansSection', () => {
    describe('when the experiment config is undefined (Control, flag off, outside the audience)', () => {
        it("keeps today's cycle, props and checkout call", () => {
            setup();

            expect(getCycle()).toBe(CYCLE.YEARLY);
            expect(getLastPlanSelectionProps().mailPlusMonthlyExperiment).toBeUndefined();

            fireEvent.click(screen.getByText('Mail Plus 1 month'));
            expect(mockOpenSubscriptionModal).toHaveBeenCalledTimes(1);
            expect(getLastModalCall()).not.toHaveProperty('coupon');
            expect(getLastModalCall()).toMatchObject({ planIDs: { [PLANS.MAIL]: 1 }, cycle: CYCLE.MONTHLY });
        });

        it('still overwrites the link cycle with 12 months as today', () => {
            setup({ search: '?cycle=1' });

            expect(getCycle()).toBe(CYCLE.YEARLY);
        });

        it('keeps the selected cycle when switching tabs as today', () => {
            setup();

            fireEvent.click(screen.getByText('Pick 1 month'));
            fireEvent.click(screen.getByText('Families'));
            expect(getCycle()).toBe(CYCLE.MONTHLY);
            fireEvent.click(screen.getByText('Individuals'));
            expect(getCycle()).toBe(CYCLE.MONTHLY);
        });
    });

    describe('in the Mail Plus monthly variant', () => {
        it('selects 1 month when a free user opens the page with no plan or cycle in the link', () => {
            setup({ isMailPlusMonthlyFirst: true });

            expect(getCycle()).toBe(CYCLE.MONTHLY);
            expect(getLastPlanSelectionProps().mailPlusMonthlyExperiment).toEqual({
                recommendMailPlusMonthly: true,
                promoCoupon: COUPON_CODES.TRYMAILPLUS0724,
                initialCycle: CYCLE.MONTHLY,
            });
        });

        it('shows the loader while the previous subscription loads', () => {
            setup({ isMailPlusMonthlyFirst: true, loading: true });

            expect(screen.queryByTestId('cycle')).not.toBeInTheDocument();
        });

        it('opens checkout with coupon TRYMAILPLUS0724 when an eligible user picks Mail Plus on 1 month', () => {
            setup({ isMailPlusMonthlyFirst: true });

            fireEvent.click(screen.getByText('Mail Plus 1 month'));
            expect(getLastModalCall()).toMatchObject({
                planIDs: { [PLANS.MAIL]: 1 },
                cycle: CYCLE.MONTHLY,
                coupon: COUPON_CODES.TRYMAILPLUS0724,
            });
        });

        it('opens checkout without a coupon for Unlimited or for 12 months', () => {
            setup({ isMailPlusMonthlyFirst: true });

            fireEvent.click(screen.getByText('Unlimited 1 month'));
            expect(getLastModalCall()).not.toHaveProperty('coupon');

            fireEvent.click(screen.getByText('Mail Plus 12 months'));
            expect(getLastModalCall()).not.toHaveProperty('coupon');
        });

        it('opens checkout without a coupon for a user who had a subscription before', () => {
            setup({ isMailPlusMonthlyFirst: true, hasHadSubscription: true });

            expect(getCycle()).toBe(CYCLE.MONTHLY);
            fireEvent.click(screen.getByText('Mail Plus 1 month'));
            expect(getLastModalCall()).not.toHaveProperty('coupon');
        });

        it('selects 12 months when the user switches to Families or Business without picking a billing period, and 1 month again when they switch back', () => {
            setup({ isMailPlusMonthlyFirst: true });

            fireEvent.click(screen.getByText('Families'));
            expect(screen.getByTestId('audience')).toHaveTextContent(Audience.FAMILY);
            expect(getCycle()).toBe(CYCLE.YEARLY);

            fireEvent.click(screen.getByText('Businesses'));
            expect(getCycle()).toBe(CYCLE.YEARLY);

            fireEvent.click(screen.getByText('Individuals'));
            expect(getCycle()).toBe(CYCLE.MONTHLY);
        });

        it("keeps the user's picked billing period when switching tabs", () => {
            setup({ isMailPlusMonthlyFirst: true });

            fireEvent.click(screen.getByText('Pick 1 month'));
            fireEvent.click(screen.getByText('Families'));
            expect(getCycle()).toBe(CYCLE.MONTHLY);

            fireEvent.click(screen.getByText('Pick 12 months'));
            fireEvent.click(screen.getByText('Individuals'));
            expect(getCycle()).toBe(CYCLE.YEARLY);
        });

        it("opens on 12 months like Control and doesn't recommend Mail Plus monthly when the link picks a cycle", () => {
            setup({ isMailPlusMonthlyFirst: true, search: '?cycle=1' });

            expect(getCycle()).toBe(CYCLE.YEARLY);
            expect(getLastPlanSelectionProps().mailPlusMonthlyExperiment.recommendMailPlusMonthly).toBe(false);

            fireEvent.click(screen.getByText('Families'));
            fireEvent.click(screen.getByText('Individuals'));
            expect(getCycle()).toBe(CYCLE.YEARLY);
        });

        it("keeps today's 12 months and Unlimited recommendation when the link picks a plan", () => {
            setup({ isMailPlusMonthlyFirst: true, search: `?plan=${PLANS.BUNDLE}` });

            expect(getCycle()).toBe(CYCLE.YEARLY);
            expect(getLastPlanSelectionProps().mailPlusMonthlyExperiment.recommendMailPlusMonthly).toBe(false);
        });

        it('keeps 12 months when the link opens the Families tab, and selects 1 month on Individual', () => {
            setup({ isMailPlusMonthlyFirst: true, search: '?audience=family' });

            expect(screen.getByTestId('audience')).toHaveTextContent(Audience.FAMILY);
            expect(getCycle()).toBe(CYCLE.YEARLY);

            fireEvent.click(screen.getByText('Individuals'));
            expect(getCycle()).toBe(CYCLE.MONTHLY);
        });

        describe('when the variant arrives after the page was already shown', () => {
            it('selects 1 month on Individual when the user has not interacted', () => {
                const { rerender } = setup();
                expect(getCycle()).toBe(CYCLE.YEARLY);

                assignMailPlusMonthlyFirst(rerender);
                expect(getCycle()).toBe(CYCLE.MONTHLY);
            });

            it('keeps the default billing period on the Families tab the user switched to', () => {
                const { rerender } = setup();
                fireEvent.click(screen.getByText('Families'));

                assignMailPlusMonthlyFirst(rerender);
                expect(screen.getByTestId('audience')).toHaveTextContent(Audience.FAMILY);
                expect(getCycle()).toBe(CYCLE.YEARLY);

                fireEvent.click(screen.getByText('Individuals'));
                expect(getCycle()).toBe(CYCLE.MONTHLY);
            });

            it('selects 1 month on Individual when the user opened a Families link and switched tab before the variant arrived', () => {
                const { rerender } = setup({ search: '?audience=family' });
                fireEvent.click(screen.getByText('Individuals'));
                expect(getCycle()).toBe(CYCLE.YEARLY);

                assignMailPlusMonthlyFirst(rerender, '?audience=family');
                expect(getCycle()).toBe(CYCLE.MONTHLY);
            });

            it('keeps the product the user selected', () => {
                const { rerender } = setup();
                const initialProductPlans = getLastPlanSelectionProps().selectedProductPlans;
                act(() => {
                    getLastPlanSelectionProps().onChangeSelectedProductPlans({
                        ...initialProductPlans,
                        [Audience.B2C]: PLANS.DRIVE,
                    });
                });
                expect(getLastPlanSelectionProps().selectedProductPlans[Audience.B2C]).toBe(PLANS.DRIVE);

                assignMailPlusMonthlyFirst(rerender);
                expect(getLastPlanSelectionProps().selectedProductPlans[Audience.B2C]).toBe(PLANS.DRIVE);
            });

            it('keeps a billing period the user already picked', () => {
                const { rerender } = setup();
                fireEvent.click(screen.getByText('Pick 12 months'));
                fireEvent.click(screen.getByText('Pick 1 month'));
                fireEvent.click(screen.getByText('Pick 12 months'));

                assignMailPlusMonthlyFirst(rerender);
                expect(getCycle()).toBe(CYCLE.YEARLY);
            });
        });
    });
});
