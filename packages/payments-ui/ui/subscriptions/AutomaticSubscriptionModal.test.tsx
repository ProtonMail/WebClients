import type { ReactNode } from 'react';

import { fireEvent, screen, waitFor } from '@testing-library/react';
import type { Mock, MockInstance } from 'vitest';

import { getModelState } from '@proton/account/testing/getModelState';
import { mockOrganizationApi } from '@proton/components/hooks/helpers/tests/vitest/useOrganization';
import { mockStatusApi } from '@proton/components/hooks/helpers/tests/vitest/usePaymentStatus';
import { mockPlansApi } from '@proton/components/hooks/helpers/tests/vitest/usePlans';
import { mockSubscriptionApi } from '@proton/components/hooks/helpers/tests/vitest/useSubscription';
import { mockDefaultBreakpoints } from '@proton/components/testing/mockUseActiveBreakpoint';
import { renderWithProviders } from '@proton/components/testing/renderWithProviders';
import { SubscriptionModalContext } from '@proton/payments-hooks/subscription/subscriptionModalContext';
import type { CheckSubscriptionData } from '@proton/payments/core/api/api';
import { getOptimisticCheckResult } from '@proton/payments/core/checkout';
import {
    ADDON_NAMES,
    ADDON_PREFIXES,
    ADDON_TOTAL_PARAM_NAMES,
    COUPON_CODES,
    CURRENCIES,
    CYCLE,
    DEFAULT_CYCLE,
    DEFAULT_PAYMENT_VENDOR_STATES,
    PLANS,
} from '@proton/payments/core/constants';
import type { EntitlementCatalog } from '@proton/payments/core/entitlements/interface';
import type { PaymentStatus } from '@proton/payments/core/interface';
import { FREE_PLAN } from '@proton/payments/core/subscription/freePlans';
import { GUARD_ERROR_CODES } from '@proton/payments/core/subscription/guard';
import { getPlanName } from '@proton/payments/core/subscription/helpers';
import type { Subscription, SubscriptionEstimation } from '@proton/payments/core/subscription/interface';
import { getPlansMap } from '@proton/payments/core/subscription/plans-map-wrapper';
import { getPurchaseOutcome } from '@proton/payments/core/subscription/purchase-eligibility';
import { extractSubscriptionSearchParams } from '@proton/payments/core/subscription/search-params';
import { SUBSCRIPTION_STEPS } from '@proton/payments/core/subscription/subscription-modal-constants';
import {
    buildLumoSubscription,
    buildMultiSubscriptionContext,
    buildMultiSubscriptionContextFromSubscription,
    multiSubscriptionTestCatalog,
} from '@proton/payments/testing/buildMultiSubscriptionContext';
import { buildSubscription } from '@proton/payments/testing/buildSubscription';
import { getLongTestPlans } from '@proton/payments/testing/data-plans';
import { getUserMock } from '@proton/payments/testing/data-user';
import { getPaymentStatusState, getSubscriptionState } from '@proton/payments/testing/redux-state';
import type { UserSettings } from '@proton/shared/lib/interfaces/UserSettings';
import { getAddonNameByPlan } from '@proton/shared/lib/payments/plan/helpers';
import { SubscriptionPlatform } from '@proton/shared/lib/payments/subscription/constants';
import { addApiMock, apiMock } from '@proton/test-api/vitest/api';
import { type FeatureFlag, MailFeatureFlag } from '@proton/unleash/Flags';
import * as useFlagModule from '@proton/unleash/useFlag';

import SubscriptionModalProvider from '../../containers/payments/subscription/SubscriptionModalProvider';
import { PaymentsContextProvider } from '../context/PaymentContext';
import { AutomaticSubscriptionModal, getParameters } from './AutomaticSubscriptionModal';
import { getEligibility } from './eligibility';

const userDefault = getUserMock({ Currency: 'CHF' });

const plans = getLongTestPlans();
const paymentStatus: PaymentStatus = {
    CountryCode: 'CH',
    State: null,
    VendorStates: DEFAULT_PAYMENT_VENDOR_STATES,
};

const callGetParameters = (search: string, overrides: { subscription?: any } = {}) => {
    const subscription =
        overrides.subscription ?? buildSubscription({ planName: PLANS.BUNDLE, currency: 'CHF', cycle: CYCLE.YEARLY });

    return getParameters({
        subscriptionSearchParams: extractSubscriptionSearchParams(search),
        plans,
        user: userDefault,
        paymentStatus,
        multiSubscriptionContext: buildMultiSubscriptionContextFromSubscription(subscription),
    });
};

describe('getParameters', () => {
    describe('Lumo links without a plan', () => {
        const unlimited = buildSubscription({ planName: PLANS.BUNDLE, currency: 'CHF', cycle: CYCLE.YEARLY });
        const family = buildSubscription({ planName: PLANS.FAMILY, currency: 'CHF', cycle: CYCLE.YEARLY });

        const callWithLumoMultiSubscriptions = (
            search: string,
            subscription: Subscription,
            lumoMultiSubscriptions = true
        ) =>
            getParameters({
                subscriptionSearchParams: extractSubscriptionSearchParams(search),
                plans,
                user: userDefault,
                paymentStatus,
                multiSubscriptionContext: buildMultiSubscriptionContext([subscription], lumoMultiSubscriptions),
            });

        it.each(['?totalLumo=1', '?addon=lumo'])(
            'opens the Lumo Plus checkout for an Unlimited subscriber with %s',
            (search) => {
                const { plan, totals, cycle, disablePlanSelection } = callWithLumoMultiSubscriptions(search, unlimited);

                expect(plan?.Name).toBe(PLANS.LUMO);
                expect(totals).toEqual({});
                expect(cycle).toBe(DEFAULT_CYCLE);
                expect(disablePlanSelection).toBe(false);
            }
        );

        it('adds the Lumo seats to Unlimited when LumoMultiSubscriptions is off', () => {
            const { plan, totals } = callWithLumoMultiSubscriptions('?totalLumo=1', unlimited, false);

            expect(plan?.Name).toBe(PLANS.BUNDLE);
            expect(totals).toEqual({ totalLumo: 1 });
        });

        it('adds the Lumo seats to a Family subscription', () => {
            const { plan, totals } = callWithLumoMultiSubscriptions('?totalLumo=1', family);

            expect(plan?.Name).toBe(PLANS.FAMILY);
            expect(totals).toEqual({ totalLumo: 1 });
        });

        it('opens nothing for a user without a subscription', () => {
            const { plan } = getParameters({
                subscriptionSearchParams: extractSubscriptionSearchParams('?totalLumo=1'),
                plans,
                user: userDefault,
                paymentStatus,
                multiSubscriptionContext: buildMultiSubscriptionContext([]),
            });

            expect(plan).toBeUndefined();
        });

        it('keeps an explicit plan with its Lumo count as given', () => {
            const { plan, totals } = callWithLumoMultiSubscriptions('?plan=bundle2022&totalLumo=1', unlimited);

            expect(plan?.Name).toBe(PLANS.BUNDLE);
            expect(totals).toEqual({ totalLumo: 1 });
        });
    });

    describe('plan resolution', () => {
        it('resolves the plan from the `plan` param', () => {
            const { plan } = callGetParameters('?plan=mail2022');
            expect(plan?.Name).toBe(PLANS.MAIL);
        });

        it('returns no plan when the `plan` param is missing', () => {
            const { plan } = callGetParameters('');
            expect(plan).toBeUndefined();
        });

        it('returns no plan when the `plan` param is unknown', () => {
            const { plan } = callGetParameters('?plan=does-not-exist');
            expect(plan).toBeUndefined();
        });

        it('falls back to the subscription plan when deprecated addon=lumo is set and no plan param', () => {
            const subscription = buildSubscription({ planName: PLANS.BUNDLE, currency: 'CHF', cycle: CYCLE.YEARLY });
            const { plan } = callGetParameters('?addon=lumo', { subscription });
            expect(plan?.Name).toBe(getPlanName(subscription));
        });

        it('falls back to the subscription plan when deprecated addon=meet is set and no plan param', () => {
            const subscription = buildSubscription({ planName: PLANS.BUNDLE, currency: 'CHF', cycle: CYCLE.YEARLY });
            const { plan } = callGetParameters('?addon=meet', { subscription });
            expect(plan?.Name).toBe(getPlanName(subscription));
        });

        it('falls back to the subscription plan when totalLumo is set without plan', () => {
            const subscription = buildSubscription({ planName: PLANS.BUNDLE, currency: 'CHF', cycle: CYCLE.YEARLY });
            const { plan } = callGetParameters('?totalLumo=1', { subscription });
            expect(plan?.Name).toBe(getPlanName(subscription));
        });

        it('falls back to the subscription plan when totalMeet is set without plan', () => {
            const subscription = buildSubscription({ planName: PLANS.BUNDLE, currency: 'CHF', cycle: CYCLE.YEARLY });
            const { plan } = callGetParameters('?totalMeet=1', { subscription });
            expect(plan?.Name).toBe(getPlanName(subscription));
        });
    });

    describe('cycle resolution', () => {
        it('uses a valid `cycle` param', () => {
            const { cycle } = callGetParameters('?plan=mail2022&cycle=24');
            expect(cycle).toBe(CYCLE.TWO_YEARS);
        });

        it('ignores an invalid `cycle` param and falls back to min(subscription.Cycle, DEFAULT_CYCLE)', () => {
            const subscription = buildSubscription({ planName: PLANS.BUNDLE, currency: 'CHF', cycle: CYCLE.MONTHLY });
            const { cycle } = callGetParameters('?plan=mail2022&cycle=7', { subscription });
            expect(cycle).toBe(CYCLE.MONTHLY);
        });

        it('caps the subscription cycle at DEFAULT_CYCLE when no `cycle` param', () => {
            const subscription = buildSubscription({ planName: PLANS.BUNDLE, currency: 'CHF', cycle: CYCLE.TWO_YEARS });
            const { cycle } = callGetParameters('?plan=mail2022', { subscription });
            expect(cycle).toBe(DEFAULT_CYCLE);
        });

        it.each(['lumo', 'meet'])(
            'keeps the two-year subscription cycle when addon=%s expands the subscription',
            (addon) => {
                const subscription = buildSubscription({
                    planName: PLANS.BUNDLE,
                    currency: 'CHF',
                    cycle: CYCLE.TWO_YEARS,
                });
                const { cycle } = callGetParameters(`?addon=${addon}`, { subscription });
                expect(cycle).toBe(CYCLE.TWO_YEARS);
            }
        );

        it('uses the `cycle` param over the subscription cycle when addon=lumo expands the subscription', () => {
            const subscription = buildSubscription({ planName: PLANS.BUNDLE, currency: 'CHF', cycle: CYCLE.TWO_YEARS });
            const { cycle } = callGetParameters('?addon=lumo&cycle=12', { subscription });
            expect(cycle).toBe(CYCLE.YEARLY);
        });

        it('parses minimumCycle and maximumCycle', () => {
            const { minimumCycle, maximumCycle } = callGetParameters('?plan=mail2022&minimumCycle=12&maximumCycle=24');
            expect(minimumCycle).toBe(CYCLE.YEARLY);
            expect(maximumCycle).toBe(CYCLE.TWO_YEARS);
        });

        it('drops an invalid minimumCycle/maximumCycle', () => {
            const { minimumCycle, maximumCycle } = callGetParameters('?plan=mail2022&minimumCycle=7&maximumCycle=99');
            expect(minimumCycle).toBeUndefined();
            expect(maximumCycle).toBeUndefined();
        });
    });

    describe('currency resolution', () => {
        it('returns a valid uppercased `currency` param', () => {
            const { preferredCurrency } = callGetParameters('?plan=mail2022&currency=eur');

            expect(preferredCurrency).toBe('EUR');
            expect(CURRENCIES).toContain(preferredCurrency);
        });

        it('returns fallback for an unsupported currency', () => {
            const { preferredCurrency } = callGetParameters('?plan=mail2022&currency=XYZ');

            expect(preferredCurrency).toBe('CHF');
        });
    });

    describe('step (target) resolution', () => {
        it('maps target=compare to PLAN_SELECTION', () => {
            const { step } = callGetParameters('?plan=mail2022&target=compare');
            expect(step).toBe(SUBSCRIPTION_STEPS.PLAN_SELECTION);
        });

        it('maps target=checkout to CHECKOUT', () => {
            const { step } = callGetParameters('?plan=mail2022&target=checkout');
            expect(step).toBe(SUBSCRIPTION_STEPS.CHECKOUT);
        });

        it('defaults to CHECKOUT when no/unknown target', () => {
            expect(callGetParameters('?plan=mail2022').step).toBe(SUBSCRIPTION_STEPS.CHECKOUT);
            expect(callGetParameters('?plan=mail2022&target=nope').step).toBe(SUBSCRIPTION_STEPS.CHECKOUT);
        });
    });

    describe('upsellRef', () => {
        it('passes upsellRef through', () => {
            expect(callGetParameters('?plan=mail2022&upsellRef=onboarding_banner').upsellRef).toBe('onboarding_banner');
        });

        it('is undefined when absent or empty', () => {
            expect(callGetParameters('?plan=mail2022').upsellRef).toBeUndefined();
            expect(callGetParameters('?plan=mail2022&upsellRef=').upsellRef).toBeUndefined();
        });
    });

    describe('offer', () => {
        it('passes the offer and the coupon through as given', () => {
            const { offer, coupon, totals } = callGetParameters('?plan=bundle2022&offer=demo&coupon=SAVE');
            expect(offer).toBe('demo');
            expect(coupon).toBe('SAVE');
            expect(totals).not.toHaveProperty('offer');
        });

        it.each([
            ['a coupon link', '?plan=mail2022&coupon=SAVE'],
            ['an old campaign link', '?plan=mail2022&type=offer'],
        ])('does not take %s for an offer', (_, search) => {
            expect(callGetParameters(search).offer).toBeUndefined();
        });
    });

    describe('coupon', () => {
        it('passes the coupon through', () => {
            expect(callGetParameters(`?plan=mail2022&coupon=${COUPON_CODES.BLACK_FRIDAY_2025}`).coupon).toBe(
                COUPON_CODES.BLACK_FRIDAY_2025
            );
        });

        it('is undefined when absent', () => {
            expect(callGetParameters('?plan=mail2022').coupon).toBeUndefined();
        });
    });

    describe('disablePlanSelection', () => {
        it.each([
            ['fixedPlan', '?plan=mail2022&fixedPlan=true'],
            ['type=offer (deprecated)', '?plan=mail2022&type=offer'],
            ['edit=disable (deprecated)', '?plan=mail2022&edit=disable'],
        ])('is true for %s', (_label, search) => {
            expect(callGetParameters(search).disablePlanSelection).toBe(true);
        });

        it.each([
            ['deprecated addon=lumo', '?addon=lumo'],
            ['deprecated addon=meet', '?addon=meet'],
            ['totalLumo without plan', '?totalLumo=1'],
            ['totalMeet without plan', '?totalMeet=1'],
        ])('is true for %s', (_label, search) => {
            expect(callGetParameters(search).disablePlanSelection).toBe(true);
        });

        it('is false by default', () => {
            expect(callGetParameters('?plan=mail2022').disablePlanSelection).toBe(false);
        });
    });

    describe('disableCycleSelector', () => {
        it.each([
            ['fixedCycle', '?plan=mail2022&fixedCycle=true'],
            ['type=offer (deprecated)', '?plan=mail2022&type=offer'],
        ])('is true for %s', (_label, search) => {
            expect(callGetParameters(search).disableCycleSelector).toBe(true);
        });

        it.each([
            ['deprecated addon=lumo', '?addon=lumo'],
            ['deprecated addon=meet', '?addon=meet'],
            ['totalLumo without plan', '?totalLumo=1'],
            ['totalMeet without plan', '?totalMeet=1'],
        ])('is true for %s', (_label, search) => {
            expect(callGetParameters(search).disableCycleSelector).toBe(true);
        });

        it('fixedPlan without fixedCycle leaves the cycle selector enabled', () => {
            expect(callGetParameters('?plan=mail2022&fixedPlan=true').disableCycleSelector).toBe(false);
        });

        it('edit=enable keeps cycle selector enabled with type=offer (deprecated)', () => {
            expect(callGetParameters('?plan=mail2022&type=offer&edit=enable').disableCycleSelector).toBe(false);
        });

        it('is false by default', () => {
            expect(callGetParameters('?plan=mail2022').disableCycleSelector).toBe(false);
        });
    });

    describe('totalX params', () => {
        it.each(Object.values(ADDON_TOTAL_PARAM_NAMES).filter((addon) => addon !== 'Lumo' && addon !== 'Meet'))(
            'total%s is ignored when missing plan',
            (addon) => {
                const result = callGetParameters(`?total${addon}=1`);

                expect(result.totals).not.toHaveProperty(`total${addon}`);
            }
        );

        it.each([
            ['totalLumo', 'Lumo'],
            ['totalMeet', 'Meet'],
        ])('reads %s without plan for subscription expansion', (param) => {
            const result = callGetParameters(`?${param}=1`);

            expect(result.totals).toHaveProperty(param, 1);
        });

        it.each([
            ['totalLumo', 'Lumo'],
            ['totalMeet', 'Meet'],
        ])('ignores %s without a value even when plan is defined', (param) => {
            const result = callGetParameters(`?plan=mail2022&${param}`);

            expect(result.totals).not.toHaveProperty(param);
        });

        it.each(Object.values(ADDON_TOTAL_PARAM_NAMES))('total%s is present when plan defined', (addon) => {
            const result = callGetParameters(`?plan=mail2022&total${addon}=1`);

            expect(result.totals).toHaveProperty(`total${addon}`);
        });

        describe('validation and clamping', () => {
            it('drops non-numeric values', () => {
                const result = callGetParameters('?plan=mail2022&totalMember=abc&totalIp=xyz');
                expect(result.totals).toEqual({});
            });

            it('drops zero values', () => {
                const result = callGetParameters('?plan=mail2022&totalMember=0&totalIp=0');
                expect(result.totals).toEqual({});
            });

            it('drops negative values', () => {
                const result = callGetParameters('?plan=mail2022&totalMember=-5&totalIp=-3');
                expect(result.totals).toEqual({});
            });

            it('keeps valid values while dropping invalid ones', () => {
                const result = callGetParameters(
                    '?plan=mail2022&totalMember=5&totalIp=abc&totalDomain=0&totalScribe=-2&totalLumo=3'
                );
                expect(result.totals).toEqual({
                    totalMember: 5,
                    totalLumo: 3,
                });
            });

            it('threat floating number values as integer correctly', () => {
                const result = callGetParameters('?plan=mail2022&totalMember=5.5&totalIp=3.7');
                expect(result.totals).toEqual({
                    totalMember: 5,
                    totalIp: 3,
                });
            });
        });
    });

    describe('next to several subscriptions', () => {
        const webMailPlus = buildSubscription({ planName: PLANS.MAIL, currency: 'CHF', cycle: CYCLE.YEARLY });
        const webLumoPlus = buildLumoSubscription(PLANS.LUMO, { Cycle: CYCLE.MONTHLY, Currency: 'CHF' });

        const callWithSubscriptions = (
            search: string,
            loadedSubscription: Subscription,
            otherSubscription: Subscription
        ) =>
            getParameters({
                subscriptionSearchParams: extractSubscriptionSearchParams(search),
                plans,
                user: userDefault,
                paymentStatus,
                multiSubscriptionContext: buildMultiSubscriptionContext([loadedSubscription, otherSubscription]),
            });

        it('defaults the Lumo Plus checkout to the monthly cycle of Lumo Plus, not the yearly cycle of Mail Plus', () => {
            const { plan, cycle } = callWithSubscriptions('?plan=lumo2024', webMailPlus, webLumoPlus);

            expect(plan?.Name).toBe(PLANS.LUMO);
            expect(cycle).toBe(CYCLE.MONTHLY);
        });

        it('defaults the Mail Plus checkout to the yearly cycle of Mail Plus when Lumo Plus is loaded', () => {
            const { plan, cycle } = callWithSubscriptions('?plan=mail2022', webLumoPlus, webMailPlus);

            expect(plan?.Name).toBe(PLANS.MAIL);
            expect(cycle).toBe(CYCLE.YEARLY);
        });

        it('uses the default cycle when the requested plan would change an App Store subscription', () => {
            const webMailPlusMonthly = buildSubscription({
                planName: PLANS.MAIL,
                currency: 'CHF',
                cycle: CYCLE.MONTHLY,
            });
            const iosLumoPlus = buildLumoSubscription(PLANS.LUMO, {
                Cycle: CYCLE.MONTHLY,
                Currency: 'CHF',
                External: SubscriptionPlatform.iOS,
            });
            const multiSubscriptionContext = buildMultiSubscriptionContext([webMailPlusMonthly, iosLumoPlus]);

            const { plan, cycle } = getParameters({
                subscriptionSearchParams: extractSubscriptionSearchParams('?plan=lumo2024'),
                plans,
                user: userDefault,
                paymentStatus,
                multiSubscriptionContext,
            });

            expect(getPurchaseOutcome(multiSubscriptionContext, { [PLANS.LUMO]: 1 })).toEqual({ type: 'refused' });
            expect(plan?.Name).toBe(PLANS.LUMO);
            expect(cycle).toBe(DEFAULT_CYCLE);
        });

        it('expands Mail Plus with Lumo seats, not the loaded Lumo Plus', () => {
            const { plan, cycle, subscriptionToExpand } = callWithSubscriptions(
                '?totalLumo=1',
                webLumoPlus,
                webMailPlus
            );

            expect(subscriptionToExpand).toBe(webMailPlus);
            expect(plan?.Name).toBe(PLANS.MAIL);
            expect(cycle).toBe(CYCLE.YEARLY);
        });

        it('keeps the Lumo seats on Mail Plus when Lumo Plus is already held', () => {
            const { plan } = callWithSubscriptions('?totalLumo=1', webMailPlus, webLumoPlus);

            expect(plan?.Name).toBe(PLANS.MAIL);
        });

        it('expands the web Lumo Plus with Meet, not the App Store Mail Plus', () => {
            const iosMailPlus = buildSubscription(
                { planName: PLANS.MAIL, currency: 'CHF', cycle: CYCLE.YEARLY },
                { External: SubscriptionPlatform.iOS }
            );

            const { plan, cycle, subscriptionToExpand } = callWithSubscriptions(
                '?totalMeet=1',
                iosMailPlus,
                webLumoPlus
            );

            expect(subscriptionToExpand).toBe(webLumoPlus);
            expect(plan?.Name).toBe(PLANS.LUMO);
            expect(cycle).toBe(CYCLE.MONTHLY);
        });
    });
});

vi.mock('@proton/components/hooks/useModals', () => ({
    default: vi.fn().mockReturnValue({ createModal: vi.fn() }),
}));
vi.mock('@proton/atoms/Portal/Portal', () => ({
    __esModule: true,
    Portal: vi.fn(({ children }) => <>{children}</>),
}));
vi.mock('@proton/payments-ui/ui/subscriptions/eligibility');
vi.mock('@proton/components/containers/desktop/useRedirectToAccountApp', () => ({
    useRedirectToAccountApp: () => () => false,
}));
vi.mock('@proton/components/hooks/assistant/useAssistantFeatureEnabled', () => ({
    __esModule: true,
    default: vi.fn(() => ({ paymentsEnabled: false, enabled: false })),
}));
vi.mock('@proton/unleash/useVariant', () => ({
    useVariant: vi.fn(() => ({ name: 'disabled' })),
}));
vi.mock('@proton/features/useFeature', () => ({ default: () => ({}) }));
vi.mock('@proton/components/hooks/useActiveBreakpoint', () => ({
    __esModule: true,
    default: () => mockDefaultBreakpoints,
}));

const mockOpenSubscriptionModal = vi.fn();

const mockedGetEligibility = getEligibility as Mock;

const renderModal = (search: string, subscriptionOverride?: Subscription, entitlementCatalog?: EntitlementCatalog) => {
    const subscription =
        subscriptionOverride ?? buildSubscription({ planName: PLANS.BUNDLE, currency: 'CHF', cycle: CYCLE.YEARLY });

    return renderWithProviders(
        <SubscriptionModalContext.Provider value={[mockOpenSubscriptionModal, false, true]}>
            <AutomaticSubscriptionModal />
        </SubscriptionModalContext.Provider>,
        {
            // Starts the router at this URL so the component reads `search` from useLocation on first render.
            initialUrl: `/${search}`,
            preloadedState: {
                user: getModelState(userDefault),
                subscription: getSubscriptionState(subscription),
                paymentStatus: getPaymentStatusState(paymentStatus),
                plans: getModelState({ plans, freePlan: FREE_PLAN }),
                ...(entitlementCatalog && { entitlementCatalog: getModelState(entitlementCatalog) }),
            },
        }
    );
};

describe('<AutomaticSubscriptionModal />', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockedGetEligibility.mockReturnValue({ type: 'pass-through' });
    });

    it('opens the subscription modal with the mapped props on pass-through', async () => {
        renderModal(`?plan=mail2022&cycle=24&coupon=${COUPON_CODES.BLACK_FRIDAY_2025}&currency=eur&target=checkout`);

        await waitFor(() => expect(mockOpenSubscriptionModal).toHaveBeenCalledTimes(1));

        expect(mockOpenSubscriptionModal).toHaveBeenCalledWith(
            expect.objectContaining({
                plan: PLANS.MAIL,
                cycle: CYCLE.TWO_YEARS,
                coupon: COUPON_CODES.BLACK_FRIDAY_2025,
                currency: 'EUR',
                step: SUBSCRIPTION_STEPS.CHECKOUT,
                disablePlanSelection: false,
                disableCycleSelector: false,
            })
        );
    });

    it('opens the subscription modal with the offer and the coupon when PaymentsOffers is on', async () => {
        vi.spyOn(useFlagModule, 'useFlag').mockImplementation((flag) => flag === 'PaymentsOffers');

        renderModal('?plan=bundle2022&offer=demo&coupon=SAVE');

        await waitFor(() => expect(mockOpenSubscriptionModal).toHaveBeenCalledTimes(1));

        expect(mockOpenSubscriptionModal.mock.calls[0][0]).toMatchObject({ offer: 'demo', coupon: 'SAVE' });
    });

    it('opens the subscription modal with the coupon and without the offer when PaymentsOffers is off', async () => {
        vi.spyOn(useFlagModule, 'useFlag').mockReturnValue(false);

        renderModal('?plan=bundle2022&offer=demo&coupon=SAVE');

        await waitFor(() => expect(mockOpenSubscriptionModal).toHaveBeenCalledTimes(1));

        expect(mockOpenSubscriptionModal.mock.calls[0][0]).toMatchObject({ offer: undefined, coupon: 'SAVE' });
    });

    it('does not open the modal when no plan resolves', async () => {
        renderModal('?plan=does-not-exist');
        await new Promise((r) => setTimeout(r, 0));
        expect(mockOpenSubscriptionModal).not.toHaveBeenCalled();
    });

    it('does not open the modal when not eligible', async () => {
        mockedGetEligibility.mockReturnValue({ type: 'not-eligible' });
        renderModal('?plan=mail2022');
        await screen.findByText(/this offer is not available/i);
        expect(mockOpenSubscriptionModal).not.toHaveBeenCalled();
    });

    it('does not open the modal directly on bf-applied', async () => {
        mockedGetEligibility.mockReturnValue({ type: 'bf-applied' });
        renderModal('?plan=mail2022');
        await screen.findByText(/successfully updated with this promotion/i);
        expect(mockOpenSubscriptionModal).not.toHaveBeenCalled();
    });

    it('opens the modal with the upsell plan combination only after confirmation', async () => {
        mockedGetEligibility.mockReturnValue({
            type: 'upsell',
            discount: 20,
            planCombination: { plan: { Name: PLANS.BUNDLE, Title: 'Proton Unlimited' }, cycle: CYCLE.YEARLY },
        });
        renderModal('?plan=mail2022');

        const getDeal = await screen.findByText(/get the deal/i);
        expect(mockOpenSubscriptionModal).not.toHaveBeenCalled();

        fireEvent.click(getDeal);
        await waitFor(() => expect(mockOpenSubscriptionModal).toHaveBeenCalledTimes(1));
        expect(mockOpenSubscriptionModal).toHaveBeenCalledWith(
            expect.objectContaining({ plan: PLANS.BUNDLE, cycle: CYCLE.YEARLY })
        );
    });

    it('passes upsellRef to the subscription modal', async () => {
        renderModal('?plan=mail2022&upsellRef=onboarding_banner');

        await waitFor(() => expect(mockOpenSubscriptionModal).toHaveBeenCalledTimes(1));
        expect(mockOpenSubscriptionModal).toHaveBeenCalledWith(
            expect.objectContaining({ upsellRef: 'onboarding_banner' })
        );
    });

    it('keeps plan transition checks enabled when opening checkout from URL', async () => {
        renderModal('?plan=mail2022&target=checkout');

        await waitFor(() => expect(mockOpenSubscriptionModal).toHaveBeenCalledTimes(1));
        const props = mockOpenSubscriptionModal.mock.calls[0][0];
        expect(props.step).toBe(SUBSCRIPTION_STEPS.CHECKOUT);
        expect(props).not.toHaveProperty('skipPlanTransitionChecks');
    });

    it('opens subscription expansion checkout for totalLumo without plan', async () => {
        renderModal('?totalLumo=1');

        await waitFor(() => expect(mockOpenSubscriptionModal).toHaveBeenCalledTimes(1));
        const props = mockOpenSubscriptionModal.mock.calls[0][0];
        expect(props.plan).toBeUndefined();
        expect(props.planIDs).toBeDefined();
        expect(typeof props.onSubscribed).toBe('function');
    });

    it('opens the Lumo Plus checkout for totalLumo without plan when Lumo Plus can run next to Unlimited', async () => {
        vi.spyOn(useFlagModule, 'useFlag').mockImplementation((flag) => flag === 'LumoMultiSubscriptions');
        renderModal('?totalLumo=1', undefined, multiSubscriptionTestCatalog);

        await waitFor(() => expect(mockOpenSubscriptionModal).toHaveBeenCalledTimes(1));
        const props = mockOpenSubscriptionModal.mock.calls[0][0];
        expect(props.plan).toBe(PLANS.LUMO);
        expect(props.planIDs).toBeUndefined();
        expect(props.cycle).toBe(DEFAULT_CYCLE);
        expect(props.onSubscribed).toBeUndefined();
    });

    it('adds the Lumo seats to Mail Plus when Lumo Plus is the loaded subscription', async () => {
        const webMailPlus = buildSubscription({ planName: PLANS.MAIL, currency: 'CHF', cycle: CYCLE.YEARLY });
        const webLumoPlus = buildLumoSubscription(PLANS.LUMO, { Cycle: CYCLE.MONTHLY, Currency: 'CHF' });
        renderModal('?totalLumo=1', { ...webLumoPlus, SecondarySubscriptions: [webMailPlus] });

        await waitFor(() => expect(mockOpenSubscriptionModal).toHaveBeenCalledTimes(1));
        const props = mockOpenSubscriptionModal.mock.calls[0][0];
        expect(props.planIDs).toEqual({ [PLANS.MAIL]: 1, [ADDON_NAMES.LUMO_MAIL]: 1 });
        expect(props.cycle).toBe(CYCLE.YEARLY);
    });

    it('still supports deprecated addon=lumo for backward compatibility', async () => {
        renderModal('?addon=lumo');

        await waitFor(() => expect(mockOpenSubscriptionModal).toHaveBeenCalledTimes(1));
        const props = mockOpenSubscriptionModal.mock.calls[0][0];
        expect(props.plan).toBeUndefined();
        expect(props.planIDs).toBeDefined();
        expect(typeof props.onSubscribed).toBe('function');
    });

    describe('total* addon params', () => {
        const memberAddonName = getAddonNameByPlan(ADDON_PREFIXES.MEMBER, PLANS.BUNDLE_PRO_2024) as string;
        const ipAddonName = getAddonNameByPlan(ADDON_PREFIXES.IP, PLANS.BUNDLE_PRO_2024) as string;
        const domainAddonName = getAddonNameByPlan(ADDON_PREFIXES.DOMAIN, PLANS.BUNDLE_PRO_2024) as string;
        const scribeAddonName = getAddonNameByPlan(ADDON_PREFIXES.SCRIBE, PLANS.BUNDLE_PRO_2024) as string;
        const lumoAddonName = getAddonNameByPlan(ADDON_PREFIXES.LUMO, PLANS.BUNDLE_PRO_2024) as string;

        it('applies totalMember/totalIp/totalDomain/totalScribe/totalLumo by adding the matching addons and clearing plan', async () => {
            renderModal('?plan=bundlepro2024&totalMember=5&totalIp=3&totalDomain=20&totalScribe=3&totalLumo=2');

            await waitFor(() => expect(mockOpenSubscriptionModal).toHaveBeenCalledTimes(1));
            const props = mockOpenSubscriptionModal.mock.calls[0][0];

            expect(props.plan).toBeUndefined();
            expect(props.planIDs).toEqual({
                [PLANS.BUNDLE_PRO_2024]: 1,
                [memberAddonName]: 4,
                [ipAddonName]: 3,
                [domainAddonName]: 5,
                [scribeAddonName]: 3,
                [lumoAddonName]: 2,
            });
        });

        describe('with ScribeToLumo on', () => {
            let useFlagSpy: MockInstance;

            beforeEach(() => {
                useFlagSpy = vi.spyOn(useFlagModule, 'useFlag');
                useFlagSpy.mockImplementation((flag) => flag === MailFeatureFlag.ScribeToLumo);
            });

            afterEach(() => {
                useFlagSpy.mockRestore();
            });

            it('ignores totalScribe and still applies the other totalX params', async () => {
                renderModal('?plan=bundlepro2024&totalMember=5&totalScribe=3&totalLumo=2');

                await waitFor(() => expect(mockOpenSubscriptionModal).toHaveBeenCalledTimes(1));
                const props = mockOpenSubscriptionModal.mock.calls[0][0];

                expect(props.plan).toBeUndefined();
                expect(props.planIDs).toEqual({
                    [PLANS.BUNDLE_PRO_2024]: 1,
                    [memberAddonName]: 4,
                    [lumoAddonName]: 2,
                });
            });
        });

        it('applies totalMeet by adding the meet addon and clearing plan', async () => {
            renderModal('?plan=mailpro2022&totalMeet=1');

            await waitFor(() => expect(mockOpenSubscriptionModal).toHaveBeenCalledTimes(1));
            const props = mockOpenSubscriptionModal.mock.calls[0][0];

            const meetAddonName = getAddonNameByPlan(ADDON_PREFIXES.MEET, PLANS.MAIL_PRO) as string;

            expect(props.plan).toBeUndefined();
            expect(props.planIDs).toEqual({
                [PLANS.MAIL_PRO]: 1,
                [meetAddonName]: 1,
            });
        });

        it('only applies the totalX params that are present, ignoring the rest', async () => {
            renderModal('?plan=bundlepro2024&totalScribe=1&addon=lumo');

            await waitFor(() => expect(mockOpenSubscriptionModal).toHaveBeenCalledTimes(1));
            const props = mockOpenSubscriptionModal.mock.calls[0][0];

            expect(props.plan).toBeUndefined();
            expect(props.planIDs).toEqual({
                [PLANS.BUNDLE_PRO_2024]: 1,
                [scribeAddonName]: 1,
            });
        });

        it('ignores invalid totalX params (zero, negative, non-numeric)', async () => {
            renderModal('?plan=bundlepro2024&totalMember=0&totalIp=-5&totalDomain=abc&totalScribe=1');

            await waitFor(() => expect(mockOpenSubscriptionModal).toHaveBeenCalledTimes(1));
            const props = mockOpenSubscriptionModal.mock.calls[0][0];

            expect(props.plan).toBeUndefined();
            expect(props.planIDs).toEqual({
                [PLANS.BUNDLE_PRO_2024]: 1,
                [scribeAddonName]: 1,
            });
        });

        it('handles mixed valid and invalid totalX params', async () => {
            renderModal(
                '?plan=bundlepro2024&totalMember=5&totalIp=abc&totalDomain=20&totalScribe=0&totalLumo=-2&totalMeet=4'
            );

            await waitFor(() => expect(mockOpenSubscriptionModal).toHaveBeenCalledTimes(1));
            const props = mockOpenSubscriptionModal.mock.calls[0][0];

            expect(props.plan).toBeUndefined();
            // Should apply totalMember=5 and totalDomain=20
            // totalIp=abc (invalid), totalScribe=0 (invalid), totalLumo=-2 (invalid), totalMeet=4 (unsupported by plan)

            expect(props.planIDs).toEqual({
                [PLANS.BUNDLE_PRO_2024]: 1,
                [memberAddonName]: 4,
                [domainAddonName]: 5,
            });
        });

        it('clamps per-seat addons to member total when exceeding', async () => {
            renderModal('?plan=bundlepro2024&totalLumo=5');

            await waitFor(() => expect(mockOpenSubscriptionModal).toHaveBeenCalledTimes(1));
            const props = mockOpenSubscriptionModal.mock.calls[0][0];

            expect(props.plan).toBeUndefined();
            expect(props.planIDs[PLANS.BUNDLE_PRO_2024]).toBe(1);
            expect(props.planIDs[lumoAddonName]).toBeDefined();
            expect(props.planIDs[lumoAddonName]).toBe(1);
        });

        it('allows explicit member count with matching lumo count', async () => {
            renderModal('?plan=bundlepro2024&totalMember=5&totalLumo=5');

            await waitFor(() => expect(mockOpenSubscriptionModal).toHaveBeenCalledTimes(1));
            const props = mockOpenSubscriptionModal.mock.calls[0][0];

            expect(props.plan).toBeUndefined();
            expect(props.planIDs).toEqual({
                [PLANS.BUNDLE_PRO_2024]: 1,
                [memberAddonName]: 4,
                [lumoAddonName]: 5,
            });
        });

        it('use lumo instead of scribe params and balance', async () => {
            renderModal('?plan=bundlepro2024&totalMember=5&totalLumo=5&totalScribe=5');

            await waitFor(() => expect(mockOpenSubscriptionModal).toHaveBeenCalledTimes(1));
            const props = mockOpenSubscriptionModal.mock.calls[0][0];

            expect(props.plan).toBeUndefined();
            expect(props.planIDs).toEqual({
                [PLANS.BUNDLE_PRO_2024]: 1,
                [memberAddonName]: 4,
                [lumoAddonName]: 5,
            });
        });
        it('cap lumo and scribe params and balance', async () => {
            renderModal('?plan=bundlepro2024&totalMember=5&totalLumo=2&totalScribe=5');

            await waitFor(() => expect(mockOpenSubscriptionModal).toHaveBeenCalledTimes(1));
            const props = mockOpenSubscriptionModal.mock.calls[0][0];

            expect(props.plan).toBeUndefined();
            expect(props.planIDs).toEqual({
                [PLANS.BUNDLE_PRO_2024]: 1,
                [memberAddonName]: 4,
                [lumoAddonName]: 2,
                [scribeAddonName]: 3,
            });
        });

        describe('edge cases for vpnpro2023 and vpnbiz2023 member counts', () => {
            const vpnProMemberAddonName = getAddonNameByPlan(ADDON_PREFIXES.MEMBER, PLANS.VPN_PRO) as string;
            const vpnBizMemberAddonName = getAddonNameByPlan(ADDON_PREFIXES.MEMBER, PLANS.VPN_BUSINESS) as string;

            it('vpnpro2023: totalMember=1 clamps to base 2 without addons', async () => {
                renderModal('?plan=vpnpro2023&totalMember=1');

                await waitFor(() => expect(mockOpenSubscriptionModal).toHaveBeenCalledTimes(1));
                const props = mockOpenSubscriptionModal.mock.calls[0][0];

                expect(props.plan).toBeUndefined();
                expect(props.planIDs).toEqual({
                    [PLANS.VPN_PRO]: 1,
                });
            });

            it('vpnpro2023: totalMember=2 matches base without addons', async () => {
                renderModal('?plan=vpnpro2023&totalMember=2');

                await waitFor(() => expect(mockOpenSubscriptionModal).toHaveBeenCalledTimes(1));
                const props = mockOpenSubscriptionModal.mock.calls[0][0];

                expect(props.plan).toBeUndefined();
                expect(props.planIDs).toEqual({
                    [PLANS.VPN_PRO]: 1,
                });
            });

            it('vpnpro2023: totalMember=3 adds 1 member addon', async () => {
                renderModal('?plan=vpnpro2023&totalMember=3');

                await waitFor(() => expect(mockOpenSubscriptionModal).toHaveBeenCalledTimes(1));
                const props = mockOpenSubscriptionModal.mock.calls[0][0];

                expect(props.plan).toBeUndefined();
                expect(props.planIDs).toEqual({
                    [PLANS.VPN_PRO]: 1,
                    [vpnProMemberAddonName]: 1,
                });
            });

            it('vpnbiz2023: totalMember=1 clamps to base 2 without addons', async () => {
                renderModal('?plan=vpnbiz2023&totalMember=1');

                await waitFor(() => expect(mockOpenSubscriptionModal).toHaveBeenCalledTimes(1));
                const props = mockOpenSubscriptionModal.mock.calls[0][0];

                expect(props.plan).toBeUndefined();
                expect(props.planIDs).toEqual({
                    [PLANS.VPN_BUSINESS]: 1,
                });
            });

            it('vpnbiz2023: totalMember=2 matches base without addons', async () => {
                renderModal('?plan=vpnbiz2023&totalMember=2');

                await waitFor(() => expect(mockOpenSubscriptionModal).toHaveBeenCalledTimes(1));
                const props = mockOpenSubscriptionModal.mock.calls[0][0];

                expect(props.plan).toBeUndefined();
                expect(props.planIDs).toEqual({
                    [PLANS.VPN_BUSINESS]: 1,
                });
            });

            it('vpnbiz2023: totalMember=3 adds 1 member addon', async () => {
                renderModal('?plan=vpnbiz2023&totalMember=3');

                await waitFor(() => expect(mockOpenSubscriptionModal).toHaveBeenCalledTimes(1));
                const props = mockOpenSubscriptionModal.mock.calls[0][0];

                expect(props.plan).toBeUndefined();
                expect(props.planIDs).toEqual({
                    [PLANS.VPN_BUSINESS]: 1,
                    [vpnBizMemberAddonName]: 1,
                });
            });
        });

        describe('edge cases for vpnbiz2023 IP counts', () => {
            const ipAddonName = getAddonNameByPlan(ADDON_PREFIXES.IP, PLANS.VPN_BUSINESS) as string;

            it('vpnbiz2023: totalIp=1 without addons', async () => {
                renderModal('?plan=vpnbiz2023&totalIp=1');

                await waitFor(() => expect(mockOpenSubscriptionModal).toHaveBeenCalledTimes(1));
                const props = mockOpenSubscriptionModal.mock.calls[0][0];

                expect(props.plan).toBeUndefined();
                expect(props.planIDs).toEqual({
                    [PLANS.VPN_BUSINESS]: 1,
                });
            });

            it('vpnbiz2023: totalIp=3 adds 2 IP addons (base includes 1)', async () => {
                renderModal('?plan=vpnbiz2023&totalIp=3');

                await waitFor(() => expect(mockOpenSubscriptionModal).toHaveBeenCalledTimes(1));
                const props = mockOpenSubscriptionModal.mock.calls[0][0];

                expect(props.plan).toBeUndefined();
                expect(props.planIDs).toEqual({
                    [PLANS.VPN_BUSINESS]: 1,
                    [ipAddonName]: 2,
                });
            });
        });
    });
});

const driveSubscription = buildSubscription({
    planName: PLANS.DRIVE,
    currency: 'CHF',
    cycle: CYCLE.YEARLY,
});

const userSettingsPreloadedState = { userSettings: getModelState({} as UserSettings) };

function GuardTestHarness({ children }: { children: ReactNode }) {
    return (
        <PaymentsContextProvider>
            <SubscriptionModalProvider app="proton-account">{children}</SubscriptionModalProvider>
        </PaymentsContextProvider>
    );
}

function enableSepaFeatureFlag() {
    const sepaFlag: FeatureFlag = 'SepaPayments';

    const useFlagMock = vi.spyOn(useFlagModule, 'useFlag');
    useFlagMock.mockImplementation((flag) => flag === sepaFlag);
}

function renderAutomaticSubscriptionModal(search: string) {
    return renderWithProviders(
        <GuardTestHarness>
            <AutomaticSubscriptionModal />
        </GuardTestHarness>,
        {
            initialUrl: `/${search}`,
            preloadedState: {
                ...userSettingsPreloadedState,
                user: getModelState(userDefault),
                subscription: getSubscriptionState(driveSubscription),
                paymentStatus: getPaymentStatusState(paymentStatus),
                plans: getModelState({ plans, freePlan: FREE_PLAN }),
            },
        }
    );
}

describe('<AutomaticSubscriptionModal /> subscription guards', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockedGetEligibility.mockReturnValue({ type: 'pass-through' });
        mockSubscriptionApi({
            Code: 1000,
            Subscription: driveSubscription,
            UpcomingSubscription: null,
        });
        mockPlansApi();
        mockOrganizationApi();
        mockStatusApi();
        enableSepaFeatureFlag();
        vi.spyOn(global, 'fetch').mockResolvedValue({ ok: true } as Response);
    });

    it('does not send ValidateGuards while browsing plan selection from upsell URL', async () => {
        addApiMock(
            'payments/v5/subscription/check',
            ({ data }: { data: CheckSubscriptionData }) => ({
                ...getOptimisticCheckResult({
                    planIDs: data.Plans,
                    cycle: data.Cycle,
                    currency: data.Currency,
                    plansMap: getPlansMap(plans, data.Currency, false),
                }),
                AmountDue: 999,
            }),
            'post'
        );

        renderAutomaticSubscriptionModal('?plan=drive1tb2025&target=compare');

        await screen.findByTestId('b2c-plan');

        expect(apiMock).not.toHaveBeenCalledWith(
            expect.objectContaining({
                url: 'payments/v5/subscription/check',
                data: expect.objectContaining({ ValidateGuards: true }),
            })
        );
    });

    it('sends ValidateGuards once when upsell opens checkout with a settled selection', async () => {
        addApiMock(
            'payments/v5/subscription/check',
            ({ data }: { data: CheckSubscriptionData }) => ({
                ...getOptimisticCheckResult({
                    planIDs: data.Plans,
                    cycle: data.Cycle,
                    currency: data.Currency,
                    plansMap: getPlansMap(plans, data.Currency, false),
                }),
                AmountDue: 999,
            }),
            'post'
        );

        renderAutomaticSubscriptionModal('?plan=drive1tb2025&target=checkout&upsellRef=onboarding_banner');

        await waitFor(() => {
            expect(screen.getByTestId('subscription-amout-due')).toBeInTheDocument();
        });

        const guardChecks = apiMock.mock.calls.filter(
            ([request]) => request.url === 'payments/v5/subscription/check' && request.data?.ValidateGuards === true
        );
        expect(guardChecks).toHaveLength(1);
    });

    it('shows guard feedback near the CTA, keeps pricing visible, and disables Continue', async () => {
        addApiMock(
            'payments/v5/subscription/check',
            ({ data }: { data: CheckSubscriptionData }) => ({
                ...getOptimisticCheckResult({
                    planIDs: data.Plans,
                    cycle: data.Cycle,
                    currency: data.Currency,
                    plansMap: getPlansMap(plans, data.Currency, false),
                }),
                AmountDue: 999,
                GuardResult: 'Your plan doesn’t include enough storage.',
                GuardResultCode: GUARD_ERROR_CODES.TOO_LITTLE_SPACE,
            }),
            'post'
        );

        renderAutomaticSubscriptionModal('?plan=drive1tb2025&target=checkout&upsellRef=onboarding_banner');

        await waitFor(() => {
            expect(screen.getByTestId('subscription-amout-due')).toBeInTheDocument();
            expect(screen.getByText(/doesn’t include enough storage/i)).toBeInTheDocument();
        });

        expect(screen.getByTestId('price')).toBeInTheDocument();
        expect(screen.getByTestId('confirm')).toBeDisabled();
        expect(screen.getAllByTestId('plansModal')).toHaveLength(1);
    });

    it('clears stale guard feedback immediately when the billing cycle changes', async () => {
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
                    plansMap: getPlansMap(plans, data.Currency, false),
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

        renderAutomaticSubscriptionModal('?plan=drive1tb2025&target=checkout');

        await waitFor(() => {
            expect(screen.getByText(/doesn’t include enough storage/i)).toBeInTheDocument();
        });

        fireEvent.click(screen.getByTestId(`cycle-${CYCLE.MONTHLY}`).querySelector('button')!);

        await waitFor(() => {
            expect(screen.queryByText(/doesn’t include enough storage/i)).not.toBeInTheDocument();
        });
        expect(screen.getByTestId('confirm')).toBeEnabled();

        resolveSecondCheck!({
            ...getOptimisticCheckResult({
                planIDs: { [PLANS.DRIVE_1TB]: 1 },
                cycle: CYCLE.MONTHLY,
                currency: 'CHF',
                plansMap: getPlansMap(plans, 'CHF', false),
            }),
            AmountDue: 999,
            Coupon: null,
            SubscriptionMode: 0 as any,
            BaseRenewAmount: null,
            RenewCycle: null,
            requestData: {
                Plans: { [PLANS.DRIVE_1TB]: 1 },
                Currency: 'CHF',
                Cycle: CYCLE.MONTHLY,
            },
            GuardResult: [],
        });

        await waitFor(() => {
            expect(screen.getByTestId('confirm')).toBeEnabled();
        });
    });

    it('keeps Continue enabled after a check error and does not claim the purchase is allowed', async () => {
        addApiMock(
            'payments/v5/subscription/check',
            () => {
                throw { data: { Code: 2011, Error: 'Temporary failure' } };
            },
            'post'
        );

        renderAutomaticSubscriptionModal('?plan=drive1tb2025&target=checkout');

        await waitFor(() => {
            expect(screen.getByTestId('confirm')).toBeEnabled();
        });

        expect(screen.queryByText(/doesn’t include enough storage/i)).not.toBeInTheDocument();
    });

    // Race safety (only the latest in-flight check may commit) is covered by
    // useSubscriptionContainerInnerCheck "abort controller" tests; the cycle selector
    // ignores input while a check is loading, so rapid cycle clicks are not a realistic
    // integration surface here.
});
