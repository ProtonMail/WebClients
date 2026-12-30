import { useMemo } from 'react';

import { useMultiSubscriptionContext } from '@proton/payments-hooks/react-extensions/useMultiSubscriptionContext';
import { usePreferredPlansMap } from '@proton/payments-hooks/ui/hooks/usePreferredPlansMap';
import { CYCLE, type PLANS } from '@proton/payments/core/constants';
import type { FreeSubscription, PlanIDs } from '@proton/payments/core/interface';
import { getPrice } from '@proton/payments/core/price-helpers';
import { getAllowedCycles } from '@proton/payments/core/subscription/allowed-cycles';
import { getMaximumCycleForApp, getPlan, getPlanIDs } from '@proton/payments/core/subscription/helpers';
import type { FullPlansMap, Subscription } from '@proton/payments/core/subscription/interface';
import type { MultiSubscriptionContext } from '@proton/payments/core/subscription/multi-subscription-context';
import { getChangedSubscription } from '@proton/payments/core/subscription/purchase-eligibility';
import { SUBSCRIPTION_STEPS } from '@proton/payments/core/subscription/subscription-modal-constants';
import { isFreeSubscription } from '@proton/payments/core/type-guards';
import type { APP_NAMES, DASHBOARD_UPSELL_PATHS } from '@proton/shared/lib/constants';

import {
    type GetPlanUpsellArgs,
    type MaybeUpsell,
    defaultUpsellCycleB2C,
    getUpsell,
} from '../../helpers/dashboard-upsells';

const noPriceComparison = {
    priceDifference: 0,
    priceDifferenceCheapestCycle: 0,
    cheapestMonthlyPrice: 0,
    priceFallbackPerMonth: 0,
    totalSavings: 0,
    showPriceDifference: false,
    showPriceDifferenceCheapest: false,
    showSavings: false,
};

interface SubscriptionPriceComparisonArgs {
    app: APP_NAMES;
    subscription: Subscription | FreeSubscription | undefined;
    plansMap: FullPlansMap;
    compareWithPlan?: PLANS;
    multiSubscriptionContext: MultiSubscriptionContext;
}

const getCheapestMonthlyPrice = (pricingOptions: Record<number, number>) =>
    Object.entries(pricingOptions).reduce(
        (best, [cycle, price]) => {
            const monthlyPrice = price / Number(cycle);
            return monthlyPrice < best.monthlyPrice ? { cycle: Number(cycle), monthlyPrice } : best;
        },
        { cycle: 1, monthlyPrice: Infinity }
    );

const getSubscriptionPriceComparison = ({
    app,
    subscription,
    plansMap,
    compareWithPlan,
    multiSubscriptionContext,
}: SubscriptionPriceComparisonArgs) => {
    const currentPlan = getPlan(subscription);

    if (!subscription || isFreeSubscription(subscription) || !currentPlan) {
        return noPriceComparison;
    }

    if (compareWithPlan && !plansMap[compareWithPlan]) {
        return noPriceComparison;
    }

    const planIDs: PlanIDs = compareWithPlan ? { [compareWithPlan]: 1 } : getPlanIDs(subscription);

    const allowedCycles = getAllowedCycles({
        plansMap,
        subscription,
        currency: subscription.Currency,
        planIDs,
        maximumCycle: getMaximumCycleForApp(app),
    });

    const pricingOptions: Record<number, number> = Object.fromEntries(
        allowedCycles.map((cycle) => [cycle, getPrice(planIDs, cycle, plansMap)]).filter(([, price]) => price > 0)
    );

    if (Object.keys(pricingOptions).length === 0) {
        return noPriceComparison;
    }

    const currentCycle = subscription.Cycle;
    const amount = subscription.IsTrial ? currentPlan.Amount : subscription.Amount;
    const pricesAreComparable =
        !compareWithPlan || getChangedSubscription(multiSubscriptionContext, planIDs)?.ID === subscription.ID;

    const sameCyclePrice = pricingOptions[currentCycle];
    const sameCycleMonthlyPrice = sameCyclePrice ? sameCyclePrice / currentCycle : undefined;
    const subscriptionMonthlyPrice = amount / currentCycle;
    const priceDifference =
        sameCycleMonthlyPrice !== undefined && pricesAreComparable
            ? Math.max(0, sameCycleMonthlyPrice - subscriptionMonthlyPrice)
            : 0;

    const cheapest = getCheapestMonthlyPrice(pricingOptions);
    const priceDifferenceCheapestCycle = pricesAreComparable
        ? Math.max(0, subscriptionMonthlyPrice - cheapest.monthlyPrice)
        : 0;
    const totalSavings = priceDifferenceCheapestCycle * cheapest.cycle;

    return {
        priceDifference,
        priceDifferenceCheapestCycle,
        priceFallbackPerMonth: cheapest.monthlyPrice,
        cheapestMonthlyPrice: cheapest.monthlyPrice,
        totalSavings,
        showPriceDifference: priceDifference > 0,
        showPriceDifferenceCheapest: priceDifferenceCheapestCycle > 0,
        showSavings: totalSavings > 0,
    };
};

export const useSubscriptionPriceComparison = (
    app: APP_NAMES,
    subscription: Subscription | FreeSubscription | undefined,
    compareWithPlan?: PLANS
) => {
    // We forbid currencyFallback because we want to compare against the same currency
    const { plansMap, plansMapLoading } = usePreferredPlansMap(false);
    const multiSubscriptionContext = useMultiSubscriptionContext();

    return useMemo(() => {
        if (plansMapLoading) {
            return noPriceComparison;
        }

        return getSubscriptionPriceComparison({
            app,
            subscription,
            plansMap,
            compareWithPlan,
            multiSubscriptionContext,
        });
    }, [app, subscription, compareWithPlan, plansMap, plansMapLoading, multiSubscriptionContext]);
};

type GetPlanUpsellV2Args = GetPlanUpsellArgs & {
    plan: PLANS;
    upsellPath: DASHBOARD_UPSELL_PATHS;
};

export const getDashboardUpsellV2 = ({ plan, openSubscriptionModal, ...rest }: GetPlanUpsellV2Args): MaybeUpsell => {
    return getUpsell({
        plan,
        features: [],
        title: rest.title,
        customCycle: rest.customCycle || defaultUpsellCycleB2C,
        description: '',
        onUpgrade: () =>
            openSubscriptionModal({
                cycle: rest.customCycle || defaultUpsellCycleB2C,
                plan,
                step: SUBSCRIPTION_STEPS.CHECKOUT,
                disablePlanSelection: true,
            }),
        ...rest,
    });
};

export const useCanSaveByExtendingPlan = (app: APP_NAMES, subscription: Subscription | undefined) => {
    const { showSavings } = useSubscriptionPriceComparison(app, subscription);
    return subscription?.Cycle === CYCLE.MONTHLY && showSavings;
};
