import { PLANS } from '@proton/payments/core/constants';
import { isManagedExternally } from '@proton/payments/core/subscription/helpers/external-management';
import type { Subscription } from '@proton/payments/core/subscription/interface';
import {
    LUMO_TIER_PLANS,
    type LumoTierPlan,
    isLumoTierPlan,
} from '@proton/payments/core/subscription/lumo-purchase-rules';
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
 * The Lumo plans a subscriber can move up to on the web, lowest first; `[]` when there is nothing to buy.
 *
 * - No subscription: every Lumo plan.
 * - A web subscription to Lumo Basic, Plus or Ultra alone: the plans above it.
 * - Anyone else (another plan, a `1lumo-*` add-on, Visionary, business, an App Store or Google Play subscription):
 *   nothing, a Lumo plan would replace their plan. Users without a Lumo seat are still offered Lumo Plus
 *   (`getLumoOffer`): Payments decides at checkout whether that is an add-on or a new subscription.
 *
 * Multi-subscriptions (`LumoMultiSubscriptions`, Lumo as a second subscription next to another plan) are not handled
 * yet: until they are, add-on holders get no offer.
 *
 * @param subscriptions every subscription of the user (`toSubscriptionList`).
 */
export const getTierUpgrades = (subscriptions: Subscription[]): LumoTierPlan[] => {
    if (subscriptions.length === 0) {
        return [...LUMO_TIER_PLANS];
    }
    return subscriptions.length === 1 ? getUpgradesOfStandaloneLumo(subscriptions[0]) : [];
};
