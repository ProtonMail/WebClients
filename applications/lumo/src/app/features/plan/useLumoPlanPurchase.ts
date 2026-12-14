import { useCallback, useEffect, useMemo } from 'react';

import { useAllSubscriptions } from '@proton/account/allSubscriptions/hooks';
import { selectPaymentStatus } from '@proton/account/paymentStatus';
import { useGetPaymentStatus } from '@proton/account/paymentStatus/hooks';
import { selectPlans } from '@proton/account/plans';
import { useGetPlans } from '@proton/account/plans/hooks';
import { useUser } from '@proton/account/user/hooks';
import { useApi } from '@proton/app-context/useApi';
import { useConfig } from '@proton/app-context/useConfig';
import { useSubscriptionModal } from '@proton/payments-hooks/subscription/subscriptionModalContext';
import { CYCLE } from '@proton/payments/core/constants';
import { isManagedExternally } from '@proton/payments/core/subscription/helpers/external-management';
import type { LumoTierPlan } from '@proton/payments/core/subscription/lumo-purchase-rules';
import { SUBSCRIPTION_STEPS } from '@proton/payments/core/subscription/subscription-modal-constants';
import { UPSELL_COMPONENT } from '@proton/shared/lib/constants';
import type { UPSELL_FEATURE } from '@proton/shared/lib/constants';
import { getUpsellRefFromApp } from '@proton/shared/lib/helpers/ref';
import { canPay, isDelinquent } from '@proton/shared/lib/user/helpers';

import { reloadUsageLimits } from '../../hooks/usePrefetchUsageLimits';
import { useLumoSelector } from '../../redux/hooks';
import { sendSubscriptionModalInitializedEvent, sendSubscriptionModalSubscribedEvent } from '../../util/telemetry';
import type { BillingCycle } from './lumoPricing';
import { getBillingCycles, getLumoTierPricing } from './lumoPricing';
import { getCurrentLumoSubscription } from './lumoSubscription';
import { useLumoPlanOptions } from './useLumoPlanOptions';

export interface PurchaseOptions {
    /** Upsell entry point, for the checkout's telemetry reference. */
    feature?: UPSELL_FEATURE;
    /** Called after any successful payment. */
    onSubscribed?: (tier: LumoTierPlan) => void;
    /** Called after a successful payment by a user who had no Lumo tier yet. */
    onFirstPurchase?: (tier: LumoTierPlan) => void;
}

/**
 * Loads the plans and payment status. Reads the store instead of the shared hooks, which throw when a request
 * failed, so the plan screens can show an error and retry.
 */
const usePlansAndPaymentStatus = () => {
    const { value: plans, error: plansError } = useLumoSelector(selectPlans);
    const { value: paymentStatus, error: paymentStatusError } = useLumoSelector(selectPaymentStatus);
    const getPlans = useGetPlans();
    const getPaymentStatus = useGetPaymentStatus();

    // Both requests run even when one fails; the store keeps each result or error for the checks below.
    const load = useCallback(() => {
        void Promise.allSettled([getPlans(), getPaymentStatus()]);
    }, [getPlans, getPaymentStatus]);
    useEffect(load, [load]);

    // An error only counts while there is no value: a failed refresh keeps the plans already loaded.
    const hasError = Boolean((!plans && plansError) || (!paymentStatus && paymentStatusError));
    return { plans, paymentStatus, hasError, isLoading: !hasError && (!plans || !paymentStatus), retry: load };
};

/**
 * Buying a Lumo tier: each tier's price, which tiers can be bought in which billing cycle, and the shared Payments
 * checkout. Which tiers to show comes from `useLumoPlanOptions`.
 *
 * A tier can be bought when it is on sale and has a price for the cycle:
 * - Tiers above the user's are on sale when `useLumoPlanOptions` lists them (the plan table).
 * - The user's own tier is on sale only as a switch to the other billing cycle, such as monthly to yearly.
 * - Nothing is on sale while plans, payment status or subscriptions are loading, or when they failed to load.
 */
export const useLumoPlanPurchase = () => {
    const { planTable, currentPlan, isLoading: optionsLoading } = useLumoPlanOptions();
    const { plans, paymentStatus, hasError, isLoading, retry } = usePlansAndPaymentStatus();
    const [user] = useUser();
    // Every subscription, not the primary one: a Lumo tier can sit next to another Proton plan.
    const [allSubscriptions, subscriptionsLoading] = useAllSubscriptions();
    const [openSubscriptionModal, checkoutLoading] = useSubscriptionModal();
    const { APP_NAME } = useConfig();
    const api = useApi();

    const subscriptions = useMemo(() => allSubscriptions ?? [], [allSubscriptions]);
    // Undefined without a personal Lumo tier, and when several subscriptions hold one: no tier is treated as theirs.
    const current = useMemo(() => getCurrentLumoSubscription(subscriptions), [subscriptions]);
    // Subscribers are priced in the currency they already pay in, so checkout never changes it.
    const { currency, plansByTier } = useMemo(
        () => getLumoTierPricing({ plans: plans?.plans ?? [], paymentStatus, user, subscriptions, current }),
        [plans, paymentStatus, user, subscriptions, current]
    );

    // On sale: the tiers above the user's, and their own tier as a switch to the other billing cycle.
    // The plan table starts with the user's plan for its "Current plan" pill. `currentPlan` comes from the Lumo plan
    // and `current` from the subscriptions; both are left out so the user's tier is never sold as an upgrade.
    const upgrades = planTable.filter(
        (plan): plan is LumoTierPlan => plan !== 'free' && plan !== currentPlan && plan !== current?.tier
    );
    // Switching cycles is a new payment for an existing subscription: the user must be able to pay, must not owe
    // anything, and must have bought on the web. App Store and Google Play subscriptions are managed in the store.
    const canSwitchCycle = Boolean(
        current && user && canPay(user) && !isDelinquent(user) && !isManagedExternally(current.subscription)
    );
    const isOnSale = (tier: LumoTierPlan) => upgrades.includes(tier) || (canSwitchCycle && tier === current?.tier);

    const getPlan = (tier: LumoTierPlan) => plansByTier.get(tier);
    // A plan without a price for the cycle, or with a 0 price, can't be checked out in it.
    const canBuy = (tier: LumoTierPlan, cycle: BillingCycle) =>
        isOnSale(tier) && (getPlan(tier)?.Pricing[cycle] ?? 0) > 0;

    // Monthly subscribers see monthly first; free users and yearly subscribers see yearly first.
    const cycles = getBillingCycles(current);
    /** The preferred cycle in which `tier` can be bought. */
    const getUpgradeCycle = (tier: LumoTierPlan) => cycles.find((cycle) => canBuy(tier, cycle));
    /** The cycle the plan screens open on: the preferred one in which any upgrade can be bought. */
    const cycle = cycles.find((candidate) => upgrades.some((tier) => canBuy(tier, candidate))) ?? cycles[0];

    const openCheckout = (tier: LumoTierPlan, billingCycle: BillingCycle, options: PurchaseOptions = {}) => {
        const plan = getPlan(tier);
        // Checked again on click: the button may have rendered before a guard changed, and only one checkout may open.
        // The subscriptions must be loaded to tell a first purchase from an upgrade.
        if (!plan || !canBuy(tier, billingCycle) || checkoutLoading || hasError || isLoading || subscriptionsLoading) {
            return;
        }
        const upsellRef = options.feature
            ? getUpsellRefFromApp({ app: APP_NAME, feature: options.feature, component: UPSELL_COMPONENT.BUTTON })
            : undefined;
        sendSubscriptionModalInitializedEvent(upsellRef);
        const isSwitchingCurrentPlanToOtherCycle = tier === current?.tier;
        // The plan was chosen on the Lumo plan cards, so the shared modal opens straight on its checkout with the plan
        // locked, and Lumo shows its own welcome instead of the modal's thank-you step.
        void openSubscriptionModal({
            step: SUBSCRIPTION_STEPS.CHECKOUT,
            plan: tier,
            cycle: billingCycle,
            currency: plan.Currency,
            disablePlanSelection: true,
            disableCycleSelector: isSwitchingCurrentPlanToOtherCycle,
            disableThanksStep: true,
            maximumCycle: CYCLE.YEARLY,
            upsellRef,
            onSubscribed: () => {
                sendSubscriptionModalSubscribedEvent(upsellRef);
                // The new plan has higher chat limits: load them now so a blocked composer opens up straight away.
                // The backend drops its cached plan on a plan change, so this already answers with the new limits.
                void reloadUsageLimits(api);
                options.onSubscribed?.(tier);
                // `current` is the subscription from before this payment.
                if (!current) {
                    options.onFirstPurchase?.(tier);
                }
            },
        });
    };

    return {
        /** The user's Lumo tier subscription, if any. */
        current,
        currency,
        cycle,
        /** Tiers above the user's that are on sale, lowest first. */
        upgrades,
        // Prices, the cycle and the first-purchase check all depend on the user's subscriptions.
        isLoading: optionsLoading || subscriptionsLoading || isLoading,
        hasError,
        retry,
        /** The checkout is opening. */
        checkoutLoading,
        getPlan,
        canBuy,
        getUpgradeCycle,
        openCheckout,
    };
};

export type LumoPlanPurchase = ReturnType<typeof useLumoPlanPurchase>;
