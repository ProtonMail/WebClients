import { renderHook } from '@testing-library/react';

import { useEntitlementCatalog, useEntitlementCatalogWhen } from '@proton/account/entitlementCatalog/hooks';
import { ADDON_NAMES, CYCLE, FREE_SUBSCRIPTION, PLANS } from '@proton/payments/core/constants';
import type { Subscription } from '@proton/payments/core/subscription/interface';
import { SelectedPlan } from '@proton/payments/core/subscription/selected-plan';
import {
    buildLumoSubscription,
    multiSubscriptionTestCatalog,
} from '@proton/payments/testing/buildMultiSubscriptionContext';
import { buildSubscription } from '@proton/payments/testing/buildSubscription';
import { getTestPlans } from '@proton/payments/testing/data-plans';
import { getSubscriptionState } from '@proton/payments/testing/redux-state';
import { APPS } from '@proton/shared/lib/constants';
import type { Plan } from '@proton/shared/lib/payments/plan/interface';
import { mockUseFlag } from '@proton/unleash/testing/mockUseFlag';

import { hookWrapper } from '../../../../../testing/hocs/helpers';
import { withApi } from '../../../../../testing/with-api';
import { withConfig } from '../../../../../testing/with-config';
import { withReduxStore } from '../../../../../testing/with-redux-store';
import { useSubscriptionPriceComparison } from './helper';

vi.mock('@proton/account/entitlementCatalog/hooks', async () => ({
    ...(await vi.importActual('@proton/account/entitlementCatalog/hooks')),
    useEntitlementCatalog: vi.fn(),
    useEntitlementCatalogWhen: vi.fn(),
}));

beforeEach(() => {
    vi.mocked(useEntitlementCatalog).mockReturnValue([multiSubscriptionTestCatalog, false]);
    vi.mocked(useEntitlementCatalogWhen).mockReturnValue({
        entitlementCatalog: multiSubscriptionTestCatalog,
        isLoading: false,
    });
    mockUseFlag().mockImplementation((name) => name === 'LumoMultiSubscriptions');
});

const getWrapper = (plans?: Plan[], subscriptions: Subscription[] = []) => {
    const [first, ...others] = subscriptions;
    return hookWrapper(
        withApi(),
        withConfig(),
        withReduxStore({
            plans,
            preloadedState: first
                ? { subscription: getSubscriptionState({ ...first, SecondarySubscriptions: others }) }
                : undefined,
        })
    );
};

describe('useSubscriptionPriceComparison', () => {
    it('should return default values when provided a free subscription', () => {
        const { result } = renderHook(() => useSubscriptionPriceComparison(APPS.PROTONMAIL, FREE_SUBSCRIPTION), {
            wrapper: getWrapper(getTestPlans()),
        });

        expect(result.current).toEqual({
            priceDifference: 0,
            priceDifferenceCheapestCycle: 0,
            cheapestMonthlyPrice: 0,
            priceFallbackPerMonth: 0,
            totalSavings: 0,
            showPriceDifference: false,
            showPriceDifferenceCheapest: false,
            showSavings: false,
        });
    });

    it('should return default values when plans map is loading', () => {
        const subscription = buildSubscription(
            new SelectedPlan(
                {
                    [PLANS.MAIL]: 1,
                },
                getTestPlans('USD'),
                CYCLE.MONTHLY,
                'USD'
            )
        );

        const loadingWrapper = hookWrapper(
            withApi(),
            withConfig(),
            withReduxStore({
                preloadedState: {
                    plans: { value: undefined, error: undefined, meta: { fetchedAt: 0, fetchedEphemeral: undefined } },
                },
            })
        );

        const { result } = renderHook(() => useSubscriptionPriceComparison(APPS.PROTONMAIL, subscription), {
            wrapper: loadingWrapper,
        });

        expect(result.current).toEqual({
            priceDifference: 0,
            priceDifferenceCheapestCycle: 0,
            cheapestMonthlyPrice: 0,
            priceFallbackPerMonth: 0,
            totalSavings: 0,
            showPriceDifference: false,
            showPriceDifferenceCheapest: false,
            showSavings: false,
        });
    });

    it('should calculate price difference when subscription and compareWithPlan are provided', () => {
        const subscription = buildSubscription(
            new SelectedPlan(
                {
                    [PLANS.MAIL]: 1,
                },
                getTestPlans('USD'),
                CYCLE.MONTHLY,
                'USD'
            )
        );

        const { result } = renderHook(
            () => useSubscriptionPriceComparison(APPS.PROTONMAIL, subscription, PLANS.BUNDLE),
            {
                wrapper: getWrapper(getTestPlans(), [subscription]),
            }
        );

        expect(result.current).toEqual({
            priceDifference: 800,
            priceDifferenceCheapestCycle: 0,
            priceFallbackPerMonth: 799,
            cheapestMonthlyPrice: 799,
            totalSavings: 0,
            showPriceDifference: true,
            showPriceDifferenceCheapest: false,
            showSavings: false,
        });
    });

    it('should return default values when the compared plan has no price in any allowed cycle', () => {
        const subscription = buildSubscription(
            new SelectedPlan({ [PLANS.MAIL]: 1 }, getTestPlans('USD'), CYCLE.MONTHLY, 'USD')
        );
        const plansWithUnpricedBundle = getTestPlans().map((plan) =>
            plan.Name === PLANS.BUNDLE ? { ...plan, Pricing: {}, DefaultPricing: {} } : plan
        );

        const { result } = renderHook(
            () => useSubscriptionPriceComparison(APPS.PROTONMAIL, subscription, PLANS.BUNDLE),
            {
                wrapper: getWrapper(plansWithUnpricedBundle, [subscription]),
            }
        );

        expect(result.current).toEqual({
            priceDifference: 0,
            priceDifferenceCheapestCycle: 0,
            cheapestMonthlyPrice: 0,
            priceFallbackPerMonth: 0,
            totalSavings: 0,
            showPriceDifference: false,
            showPriceDifferenceCheapest: false,
            showSavings: false,
        });
    });

    it('should calculate price difference when app is Pass subscription and compareWithPlan are provided', () => {
        const subscription = buildSubscription(
            new SelectedPlan(
                {
                    [PLANS.MAIL]: 1,
                },
                getTestPlans('USD'),
                CYCLE.MONTHLY,
                'USD'
            )
        );

        const { result } = renderHook(
            () => useSubscriptionPriceComparison(APPS.PROTONPASS, subscription, PLANS.BUNDLE),
            {
                wrapper: getWrapper(getTestPlans(), [subscription]),
            }
        );

        expect(result.current).toEqual({
            priceDifference: 800,
            priceDifferenceCheapestCycle: 0,
            priceFallbackPerMonth: 999,
            cheapestMonthlyPrice: 999,
            totalSavings: 0,
            showPriceDifference: true,
            showPriceDifferenceCheapest: false,
            showSavings: false,
        });
    });

    it('should calculate cheapest cycle pricing and potential savings', () => {
        // Create a subscription with a higher monthly price than standard pricing
        const subscription = buildSubscription(
            new SelectedPlan(
                {
                    [PLANS.MAIL]: 1,
                },
                getTestPlans('USD'),
                CYCLE.MONTHLY,
                'USD'
            ),
            {
                Amount: 1099, // Higher than standard pricing to show savings
            }
        );

        const { result } = renderHook(() => useSubscriptionPriceComparison(APPS.PROTONMAIL, subscription), {
            wrapper: getWrapper(getTestPlans(), [subscription]),
        });

        // We expect to show savings because yearly/biyearly cycle is typically cheaper per month
        expect(result.current).toEqual({
            priceDifference: 0,
            priceDifferenceCheapestCycle: 750,
            priceFallbackPerMonth: 349,
            cheapestMonthlyPrice: 349,
            totalSavings: 18000,
            showPriceDifference: false,
            showPriceDifferenceCheapest: true,
            showSavings: true,
        });
    });

    it('should calculate cheapest cycle pricing and potential savings for Pass', () => {
        // Create a subscription with a higher monthly price than standard pricing
        const subscription = buildSubscription(
            new SelectedPlan(
                {
                    [PLANS.MAIL]: 1,
                },
                getTestPlans('USD'),
                CYCLE.MONTHLY,
                'USD'
            ),
            {
                Amount: 1099, // Higher than standard pricing to show savings
            }
        );

        const { result } = renderHook(() => useSubscriptionPriceComparison(APPS.PROTONPASS, subscription), {
            wrapper: getWrapper(getTestPlans(), [subscription]),
        });

        // We expect to show savings because yearly/biyearly cycle is typically cheaper per month
        expect(result.current).toEqual({
            priceDifference: 0,
            priceDifferenceCheapestCycle: 700,
            priceFallbackPerMonth: 399,
            cheapestMonthlyPrice: 399,
            totalSavings: 8400,
            showPriceDifference: false,
            showPriceDifferenceCheapest: true,
            showSavings: true,
        });
    });

    it('should use upcoming subscription if available', () => {
        const upcomingSubscription = buildSubscription(
            new SelectedPlan(
                {
                    [PLANS.MAIL]: 1,
                },
                getTestPlans('USD'),
                CYCLE.YEARLY,
                'USD'
            )
        );

        const subscription = buildSubscription(
            new SelectedPlan(
                {
                    [PLANS.MAIL]: 1,
                },
                getTestPlans('USD'),
                CYCLE.TWO_YEARS,
                'USD'
            ),
            {
                UpcomingSubscription: upcomingSubscription,
            }
        );

        const { result } = renderHook(
            () => useSubscriptionPriceComparison(APPS.PROTONMAIL, subscription, PLANS.VPN2024),
            {
                wrapper: getWrapper(getTestPlans(), [subscription]),
            }
        );

        // The hook should use the upcoming subscription (MAIL two years)
        // rather than the current subscription (MAIL yearly)
        expect(result.current).toEqual({
            priceDifference: 150,
            priceDifferenceCheapestCycle: 0,
            priceFallbackPerMonth: 499,
            cheapestMonthlyPrice: 499,
            totalSavings: 0,
            showPriceDifference: true,
            showPriceDifferenceCheapest: false,
            showSavings: false,
        });
    });

    it('should handle when compareWithPlan is not provided', () => {
        const subscription = buildSubscription(
            new SelectedPlan(
                {
                    [PLANS.MAIL]: 1,
                },
                getTestPlans('USD'),
                CYCLE.MONTHLY,
                'USD'
            )
        );

        const { result } = renderHook(() => useSubscriptionPriceComparison(APPS.PROTONMAIL, subscription), {
            wrapper: getWrapper(getTestPlans(), [subscription]),
        });

        // In this case, the hook should use the current plan name (MAIL) as the compare plan
        expect(result.current).toEqual({
            priceDifference: 0,
            priceDifferenceCheapestCycle: 150,
            priceFallbackPerMonth: 349,
            cheapestMonthlyPrice: 349,
            totalSavings: 3600,
            showPriceDifference: false,
            showPriceDifferenceCheapest: true,
            showSavings: true,
        });
    });

    it('should return default values when compareWithPlan is not found in plansMap', () => {
        const subscription = buildSubscription(
            new SelectedPlan(
                {
                    [PLANS.MAIL]: 1,
                },
                getTestPlans('USD'),
                CYCLE.MONTHLY,
                'USD'
            )
        );

        // Pass a non-existent plan name
        const { result } = renderHook(
            () => useSubscriptionPriceComparison(APPS.PROTONMAIL, subscription, 'NON_EXISTENT_PLAN' as any),
            {
                wrapper: getWrapper(getTestPlans(), [subscription]),
            }
        );

        expect(result.current).toEqual({
            priceDifference: 0,
            priceDifferenceCheapestCycle: 0,
            cheapestMonthlyPrice: 0,
            priceFallbackPerMonth: 0,
            totalSavings: 0,
            showPriceDifference: false,
            showPriceDifferenceCheapest: false,
            showSavings: false,
        });
    });

    it('should handle different currency subscriptions', () => {
        const subscription = buildSubscription(
            new SelectedPlan(
                {
                    [PLANS.MAIL]: 1,
                },
                getTestPlans('EUR'),
                CYCLE.MONTHLY,
                'EUR'
            )
        );

        const { result } = renderHook(() => useSubscriptionPriceComparison(APPS.PROTONMAIL, subscription), {
            wrapper: getWrapper(getTestPlans('EUR'), [subscription]),
        });

        expect(result.current).toEqual({
            priceDifference: 0,
            priceDifferenceCheapestCycle: 150,
            priceFallbackPerMonth: 349,
            cheapestMonthlyPrice: 349,
            totalSavings: 3600,
            showPriceDifference: false,
            showPriceDifferenceCheapest: true,
            showSavings: true,
        });
    });

    it('should handle different cycle lengths', () => {
        const yearlySubscription = buildSubscription(
            new SelectedPlan(
                {
                    [PLANS.MAIL]: 1,
                },
                getTestPlans('USD'),
                CYCLE.YEARLY,
                'USD'
            )
        );

        const { result } = renderHook(() => useSubscriptionPriceComparison(APPS.PROTONMAIL, yearlySubscription), {
            wrapper: getWrapper(getTestPlans(), [yearlySubscription]),
        });

        expect(result.current).toEqual({
            priceDifference: 0,
            priceDifferenceCheapestCycle: 50,
            priceFallbackPerMonth: 349,
            cheapestMonthlyPrice: 349,
            totalSavings: 1200,
            showPriceDifference: false,
            showPriceDifferenceCheapest: true,
            showSavings: true,
        });
    });

    it('should surface cheaper standard cycles for a subscription on an uncommon cycle (downcycling allowed)', () => {
        const subscription = buildSubscription(
            new SelectedPlan(
                {
                    [PLANS.VPN2024]: 1,
                },
                getTestPlans('USD'),
                CYCLE.THIRTY, // Using a less common cycle
                'USD'
            )
        );

        const { result } = renderHook(() => useSubscriptionPriceComparison(APPS.PROTONMAIL, subscription), {
            wrapper: getWrapper(getTestPlans(), [subscription]),
        });

        expect(result.current).toEqual({
            priceDifference: 0,
            priceDifferenceCheapestCycle: 500,
            priceFallbackPerMonth: 499,
            cheapestMonthlyPrice: 499,
            totalSavings: 12000,
            showPriceDifference: false,
            showPriceDifferenceCheapest: true,
            showSavings: true,
        });
    });

    it('should return default values when the current plan has no pricing in the plans map', () => {
        const subscription = buildSubscription(
            new SelectedPlan(
                {
                    [PLANS.MAIL]: 1,
                },
                getTestPlans('USD'),
                CYCLE.MONTHLY,
                'USD'
            )
        );

        const plansWithoutCurrentPlan = getTestPlans('USD').filter((plan) => plan.Name !== PLANS.MAIL);

        const { result } = renderHook(() => useSubscriptionPriceComparison(APPS.PROTONMAIL, subscription), {
            wrapper: getWrapper(plansWithoutCurrentPlan, [subscription]),
        });

        expect(result.current).toEqual({
            priceDifference: 0,
            priceDifferenceCheapestCycle: 0,
            priceFallbackPerMonth: 0,
            cheapestMonthlyPrice: 0,
            totalSavings: 0,
            showPriceDifference: false,
            showPriceDifferenceCheapest: false,
            showSavings: false,
        });
    });

    it('should compare between different plan types', () => {
        const subscription = buildSubscription(
            new SelectedPlan(
                {
                    [PLANS.MAIL]: 1,
                },
                getTestPlans('USD'),
                CYCLE.MONTHLY,
                'USD'
            )
        );

        // Compare with a different plan type (VPN)
        const { result } = renderHook(
            () => useSubscriptionPriceComparison(APPS.PROTONMAIL, subscription, PLANS.VPN2024),
            {
                wrapper: getWrapper(getTestPlans(), [subscription]),
            }
        );

        expect(result.current).toEqual({
            priceDifference: 500,
            priceDifferenceCheapestCycle: 0,
            priceFallbackPerMonth: 499,
            cheapestMonthlyPrice: 499,
            totalSavings: 0,
            showPriceDifference: true,
            showPriceDifferenceCheapest: false,
            showSavings: false,
        });
    });

    it('should calculate price difference correctly for mail plus with lumo addon', () => {
        const subscription = buildSubscription(
            new SelectedPlan(
                {
                    [PLANS.MAIL]: 1,
                    [ADDON_NAMES.MEET_MAIL]: 1,
                },
                getTestPlans('USD'),
                CYCLE.MONTHLY,
                'USD'
            )
        );

        const { result } = renderHook(() => useSubscriptionPriceComparison(APPS.PROTONMAIL, subscription), {
            wrapper: getWrapper(getTestPlans(), [subscription]),
        });

        expect(result.current).toEqual({
            priceDifference: 0,
            priceDifferenceCheapestCycle: 350,
            cheapestMonthlyPrice: 1148,
            priceFallbackPerMonth: 1148,
            totalSavings: 8400,
            showPriceDifference: false,
            showPriceDifferenceCheapest: true,
            showSavings: true,
        });
    });

    it('recomputes when the compared plan changes', () => {
        const subscription = buildSubscription(
            new SelectedPlan({ [PLANS.MAIL]: 1 }, getTestPlans('USD'), CYCLE.MONTHLY, 'USD')
        );

        const { result, rerender } = renderHook(
            ({ compareWithPlan }: { compareWithPlan: PLANS }) =>
                useSubscriptionPriceComparison(APPS.PROTONMAIL, subscription, compareWithPlan),
            { wrapper: getWrapper(getTestPlans(), [subscription]), initialProps: { compareWithPlan: PLANS.BUNDLE } }
        );
        expect(result.current.priceDifference).toBe(800);

        rerender({ compareWithPlan: PLANS.VPN2024 });

        expect(result.current.priceDifference).toBe(500);
    });

    describe('with several subscriptions', () => {
        const mailPlusMonthly = buildSubscription(
            new SelectedPlan({ [PLANS.MAIL]: 1 }, getTestPlans('USD'), CYCLE.MONTHLY, 'USD'),
            { ID: 'mail-plus' }
        );
        const vpnPlusMonthly = buildSubscription(
            new SelectedPlan({ [PLANS.VPN2024]: 1 }, getTestPlans('USD'), CYCLE.MONTHLY, 'USD'),
            { ID: 'vpn-plus' }
        );
        const lumoPlusMonthly = buildLumoSubscription(PLANS.LUMO, {
            ID: 'lumo-plus',
            Cycle: CYCLE.MONTHLY,
            Currency: 'USD',
        });

        it('compares with the only subscription the plan replaces', () => {
            const { result } = renderHook(
                () => useSubscriptionPriceComparison(APPS.PROTONMAIL, mailPlusMonthly, PLANS.BUNDLE),
                { wrapper: getWrapper(getTestPlans('USD'), [lumoPlusMonthly, mailPlusMonthly]) }
            );

            expect(result.current).toMatchObject({ priceDifference: 800, showPriceDifference: true });
        });

        it.each([
            {
                holder: 'Mail Plus + VPN Plus, which Unlimited would both replace',
                subscription: mailPlusMonthly,
                others: [vpnPlusMonthly],
            },
            { holder: 'Lumo Plus only, next to which Unlimited is added', subscription: lumoPlusMonthly, others: [] },
        ])('shows only the price of the compared plan to $holder', ({ subscription, others }) => {
            const { result } = renderHook(
                () => useSubscriptionPriceComparison(APPS.PROTONMAIL, subscription, PLANS.BUNDLE),
                { wrapper: getWrapper(getTestPlans('USD'), [subscription, ...others]) }
            );

            expect(result.current).toMatchObject({
                priceDifference: 0,
                priceDifferenceCheapestCycle: 0,
                cheapestMonthlyPrice: 799,
                showPriceDifference: false,
                showPriceDifferenceCheapest: false,
            });
        });

        it('keeps the savings of a longer cycle of each subscription', () => {
            const { result } = renderHook(() => useSubscriptionPriceComparison(APPS.PROTONMAIL, vpnPlusMonthly), {
                wrapper: getWrapper(getTestPlans('USD'), [mailPlusMonthly, vpnPlusMonthly]),
            });

            expect(result.current).toMatchObject({ totalSavings: 12000, showSavings: true });
        });
    });
});
