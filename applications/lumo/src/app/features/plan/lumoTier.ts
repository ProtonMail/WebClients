import { PLANS } from '@proton/payments/core/constants';
import type { EntitlementCatalog } from '@proton/payments/core/entitlements/interface';
import { isManagedExternally } from '@proton/payments/core/subscription/helpers/external-management';
import type { Subscription } from '@proton/payments/core/subscription/interface';
import {
    LUMO_TIER_PLANS,
    type LumoTierPlan,
    getLumoTierUpgrades,
    isLumoTierPlan,
    shouldReplaceB2CLumoPlanWithAddon,
} from '@proton/payments/core/subscription/lumo-purchase-rules';
import type { MultiSubscriptionContext } from '@proton/payments/core/subscription/multi-subscription-context';
import {
    getPurchaseOutcome,
    isCheckoutBlockedByStoreSubscriptions,
    isForbiddenModification,
} from '@proton/payments/core/subscription/purchase-eligibility';
import { getPlanName } from '@proton/shared/lib/payments/subscription/helpers/plan-info';
import { hasLumoBasic, hasLumoUltra } from '@proton/shared/lib/payments/subscription/helpers/plan-matching';

/**
 * Which Lumo tier the user is on, for labels and upsells. Limits don't come from the tier: they come from the
 * entitlements (see `getLumoLimits`).
 *
 * `plus` covers Lumo Plus, the Lumo add-ons sold as Lumo Plus, and any other Lumo seat that isn't a business seat.
 */
export type LumoTier = 'guest' | 'free' | 'basic' | 'plus' | 'ultra' | 'business' | 'visionary';

interface LumoTierInput {
    isGuest: boolean;
    hasLumoSeat: boolean;
    hasLumoB2B: boolean;
    isVisionary: boolean;
    /** Every subscription of the user: Lumo can be a second subscription next to another plan. */
    subscriptions: Subscription[];
}

export const getLumoTier = ({
    isGuest,
    hasLumoSeat,
    hasLumoB2B,
    isVisionary,
    subscriptions,
}: LumoTierInput): LumoTier => {
    if (isGuest) {
        return 'guest';
    }
    if (isVisionary) {
        return 'visionary';
    }
    if (hasLumoB2B) {
        return 'business';
    }
    if (subscriptions.some(hasLumoUltra)) {
        return 'ultra';
    }
    if (subscriptions.some(hasLumoBasic)) {
        return 'basic';
    }
    return hasLumoSeat ? 'plus' : 'free';
};

/** A card in the plan table or the Settings nudge: a Lumo plan, or the free plan (shown only as the current one). */
export type LumoPlanCard = 'free' | LumoTierPlan;

export const CURRENT_PLAN_CARD: Partial<Record<LumoTier, LumoPlanCard>> = {
    free: 'free',
    basic: PLANS.LUMO_BASIC,
    plus: PLANS.LUMO,
    ultra: PLANS.LUMO_ULTRA,
};

/** The Lumo plans above a web subscription to Lumo Basic, Plus or Ultra alone, or `[]` for any other subscription. */
const getUpgradesOfStandaloneLumo = (subscription: Subscription): LumoTierPlan[] => {
    const planName = getPlanName(subscription);
    if (isManagedExternally(subscription) || planName === undefined || !isLumoTierPlan(planName)) {
        return [];
    }
    return LUMO_TIER_PLANS.slice(LUMO_TIER_PLANS.indexOf(planName) + 1);
};

/**
 * Whether checkout for `plan` really sells it to this user: Payments accepts the purchase, doesn't turn it into the
 * Lumo add-on, and either starts a new subscription or replaces the user's Lumo subscription. A Lumo plan must never
 * replace another plan, such as Mail Plus or Proton Unlimited.
 */
const canBuyNextToCurrentPlans = (context: MultiSubscriptionContext, plan: LumoTierPlan): boolean => {
    if (
        isCheckoutBlockedByStoreSubscriptions(context, plan) ||
        isForbiddenModification(context, plan) ||
        shouldReplaceB2CLumoPlanWithAddon(context, plan)
    ) {
        return false;
    }
    const outcome = getPurchaseOutcome(context, { [plan]: 1 });
    if (outcome.type === 'new-subscription') {
        return true;
    }
    if (outcome.type === 'refused') {
        return false;
    }
    const replacedPlan = getPlanName(outcome.subscription);
    return replacedPlan !== undefined && isLumoTierPlan(replacedPlan);
};

interface TierUpgradesInput {
    /** Every subscription of the user (`toSubscriptionList`). */
    subscriptions: Subscription[];
    /** `LumoMultiSubscriptions`: a Lumo plan can be bought as a second subscription next to another plan. */
    lumoMultiSubscriptions: boolean;
    /** Needed for the multi-subscription rules; without it the single-subscription rules apply. */
    entitlementCatalog: EntitlementCatalog | undefined;
}

/**
 * The Lumo plans a user can move up to on the web, lowest first; `[]` when there is nothing to buy.
 *
 * With `LumoMultiSubscriptions` on (and the entitlement catalog loaded), Payments' purchase rules decide:
 * - no Lumo plan yet, next to a one-person plan such as Mail Plus or Unlimited: every Lumo plan, as a new subscription;
 * - a web Lumo subscription, alone or next to another plan: the plans above it;
 * - nothing for a Lumo add-on (checkout would sell the add-on again), App Store or Google Play subscriptions,
 *   Visionary, family and business plans.
 *
 * Otherwise, Lumo can't be a second subscription:
 * - no subscription: every Lumo plan;
 * - a web subscription to Lumo Basic, Plus or Ultra alone: the plans above it;
 * - anyone else: nothing, a Lumo plan would replace their plan. Users without a Lumo seat are still offered Lumo Plus
 *   (`getLumoOffer`): Payments sells them the add-on at checkout.
 */
export const getTierUpgrades = ({
    subscriptions,
    lumoMultiSubscriptions,
    entitlementCatalog,
}: TierUpgradesInput): LumoTierPlan[] => {
    if (subscriptions.length === 0) {
        return [...LUMO_TIER_PLANS];
    }
    if (!lumoMultiSubscriptions || !entitlementCatalog) {
        return subscriptions.length === 1 ? getUpgradesOfStandaloneLumo(subscriptions[0]) : [];
    }

    const context: MultiSubscriptionContext = { lumoMultiSubscriptions: true, subscriptions, entitlementCatalog };
    return getLumoTierUpgrades(context).filter((plan) => {
        return canBuyNextToCurrentPlans(context, plan);
    });
};
