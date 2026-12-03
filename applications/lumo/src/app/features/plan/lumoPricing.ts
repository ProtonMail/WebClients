import { getPreferredPlansMap } from '@proton/payments-hooks/ui/hooks/usePreferredPlansMap';
import { CYCLE } from '@proton/payments/core/constants';
import type { Currency, Cycle } from '@proton/payments/core/interface';
import type { Subscription } from '@proton/payments/core/subscription/interface';
import { LUMO_TIER_PLANS } from '@proton/payments/core/subscription/lumo-purchase-rules';
import type { LumoTierPlan } from '@proton/payments/core/subscription/lumo-purchase-rules';
import type { Plan } from '@proton/shared/lib/payments/plan/interface';

import type { LumoSubscription } from './lumoSubscription';

export type BillingCycle = CYCLE.MONTHLY | CYCLE.YEARLY;

type PricingInput = Pick<Parameters<typeof getPreferredPlansMap>[0], 'plans' | 'paymentStatus' | 'user'> & {
    /** Every subscription the user holds, not only the primary one. */
    subscriptions: Subscription[];
    /** Keeps prices in the currency the subscriber already pays in. */
    current?: LumoSubscription;
};

/** Each Lumo tier's plan, priced in the subscriber's currency, or else the user's preferred one. */
export const getLumoTierPricing = ({ plans, paymentStatus, user, subscriptions, current }: PricingInput) => {
    const input = {
        plans,
        paymentStatus,
        user,
        multiSubscriptionContext: { lumoMultiSubscriptions: false, subscriptions, entitlementCatalog: undefined },
    };
    const paramCurrency = current?.subscription.Currency;
    const getTierPlan = (tier: LumoTierPlan) =>
        getPreferredPlansMap({ ...input, currencyOverrides: { paramPlanName: tier, paramCurrency } }).plansMap[tier];

    return {
        currency: paramCurrency ?? getPreferredPlansMap(input).preferredCurrency,
        plansByTier: new Map(LUMO_TIER_PLANS.map((tier) => [tier, getTierPlan(tier)] as const)),
    };
};

/** Billing cycles to offer, preferred first: monthly for monthly subscribers, yearly for everyone else. */
export const getBillingCycles = (current?: LumoSubscription): readonly BillingCycle[] => {
    return current?.subscription.Cycle === CYCLE.MONTHLY
        ? [CYCLE.MONTHLY, CYCLE.YEARLY]
        : [CYCLE.YEARLY, CYCLE.MONTHLY];
};

/** What a plan card shows as its price. */
export interface TierCardPrice {
    /** Charged once per `cycle`, in the currency's minor units. `undefined` when the plan has no price. */
    amount?: number;
    /** Billing period in months. */
    cycle: Cycle;
    /** ISO currency used to format the price and any comparison amount. */
    currency: Currency;
    /** Yearly savings over paying monthly, in percent, with the monthly price it is measured against. */
    savings?: {
        /** Percentage saved compared with paying monthly. */
        percent: number;
        /** Monthly comparison price in the currency's minor units. */
        monthlyAmount: number;
    };
}

/** Whole percentage saved by paying `yearly` once instead of `monthly` twelve times, when there is a saving. */
export const getYearlySavings = (monthly?: number, yearly?: number) => {
    if (!monthly || yearly === undefined || yearly >= monthly * CYCLE.YEARLY) {
        return;
    }
    return Math.round((1 - yearly / (monthly * CYCLE.YEARLY)) * 100) || undefined;
};

/**
 * What a monthly subscriber saves by switching their tier to yearly billing, in percent. Switching cycles loses any
 * grandfathered price, so it compares the yearly price with their existing pre-tax renewal.
 */
export const getYearlySwitchSavings = ({ subscription }: LumoSubscription, plan: Plan | undefined) => {
    return getYearlySavings(subscription.BaseRenewAmount - subscription.RenewDiscount, plan?.Pricing[CYCLE.YEARLY]);
};

interface TierCardPriceInput {
    /** Omit for the Free plan. */
    tier?: LumoTierPlan;
    plan?: Plan;
    current?: LumoSubscription;
    /** The billing cycle the card is shown for. */
    cycle: BillingCycle;
    /** Fallback currency when the plan has no price. */
    currency: Currency;
}

/** The current plan shows what the user pays; other plans show their price for `cycle`, with yearly savings. */
export const getTierCardPrice = ({ tier, plan, current, cycle, currency }: TierCardPriceInput): TierCardPrice => {
    if (!tier) {
        return { amount: 0, cycle, currency };
    }
    if (current && current.tier === tier) {
        const { Amount, Cycle, Currency } = current.subscription;
        return { amount: Amount, cycle: Cycle, currency: Currency };
    }

    const monthlyAmount = plan?.Pricing[CYCLE.MONTHLY];
    const percent = cycle === CYCLE.YEARLY ? getYearlySavings(monthlyAmount, plan?.Pricing[CYCLE.YEARLY]) : undefined;
    return {
        amount: plan?.Pricing[cycle],
        cycle,
        currency: plan?.Currency ?? currency,
        savings: percent && monthlyAmount !== undefined ? { percent, monthlyAmount } : undefined,
    };
};
