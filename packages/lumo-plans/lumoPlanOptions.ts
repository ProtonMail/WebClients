import { PLANS } from '@proton/payments/core/constants';
import type { LumoTierPlan } from '@proton/payments/core/subscription/lumo-purchase-rules';

import type { LumoOffer } from './lumoOffer';
import { CURRENT_PLAN_CARD, type LumoPlanCard, type LumoTier } from './lumoTier';

/** The plan Lumo highlights as "Recommended" (Figma, Payments page). */
const RECOMMENDED_LUMO_PLAN: LumoTierPlan = PLANS.LUMO;

/** How many plans the Settings "Upgrade your plan" nudge shows. */
const SETTINGS_CARD_COUNT = 2;

/**
 * What an upsell's Upgrade button does:
 * - `plan-cards`: open the plan cards (`planTable`).
 * - `lumo-plus`: no cards; keep the Lumo Plus upsell from before (users on another plan, who get Lumo Plus as an
 *   add-on, and everyone while `LumoPlans2026` is off).
 * - `admin`: organization members without a Lumo seat ask their admin.
 * - `none`: nothing to buy, show "Got it".
 */
type LumoUpgradeAction = 'plan-cards' | 'lumo-plus' | 'admin' | 'none';

export interface LumoPlanOptions {
    /** `LumoPlans2026` is on. When off, there are no cards: keep the upsells from before the Lumo 2026 plans. */
    isEnabled: boolean;
    /** Waiting for the plan or the plans to buy; the lists are empty and `upgradeAction` is `none` meanwhile. */
    isLoading: boolean;
    upgradeAction: LumoUpgradeAction;
    /** The user's plan, for the "Current plan" pill. `undefined` for plans the cards don't cover (business, Visionary). */
    currentPlan?: LumoPlanCard;
    /**
     * Plan table, opened from the entry points (sidebar Upgrade, limit cards, feature gates): the current plan first,
     * then every plan the user can buy. Empty unless `upgradeAction` is `plan-cards`.
     */
    planTable: LumoPlanCard[];
    /** Settings "Upgrade your plan": the highest plans the user can buy, at most two, lowest first. */
    settingsCards: LumoTierPlan[];
    /** The "Recommended" badge, when that plan is on offer. */
    recommended?: LumoTierPlan;
}

interface LumoPlanOptionsInput {
    isLumoPlans2026: boolean;
    isLoading: boolean;
    tier: LumoTier;
    /** `useLumoPlan().offer`; `undefined` while loading. */
    offer: LumoOffer | undefined;
    /** `useLumoPlan().buyableLumoPlans`; `undefined` while loading. */
    buyablePlans: LumoTierPlan[] | undefined;
}

const getActionWithoutCards = (offer: LumoOffer): LumoUpgradeAction => {
    if (offer.kind === 'checkout') {
        return 'lumo-plus';
    }
    return offer.kind === 'ask-admin' ? 'admin' : 'none';
};

/** The plans to show on the Lumo 2026 purchase screens (Figma, Payments page: plan table and Settings cards). */
export const getLumoPlanOptions = ({
    isLumoPlans2026,
    isLoading,
    tier,
    offer,
    buyablePlans,
}: LumoPlanOptionsInput): LumoPlanOptions => {
    const currentPlan = CURRENT_PLAN_CARD[tier];
    if (isLoading || offer === undefined || buyablePlans === undefined) {
        return {
            isEnabled: isLumoPlans2026,
            isLoading: true,
            upgradeAction: 'none',
            currentPlan,
            planTable: [],
            settingsCards: [],
        };
    }

    const cards = isLumoPlans2026 && offer.kind === 'checkout' ? buyablePlans : [];
    if (cards.length === 0) {
        return {
            isEnabled: isLumoPlans2026,
            isLoading: false,
            upgradeAction: getActionWithoutCards(offer),
            currentPlan,
            planTable: [],
            settingsCards: [],
        };
    }

    return {
        isEnabled: true,
        isLoading: false,
        upgradeAction: 'plan-cards',
        currentPlan,
        planTable: currentPlan ? [currentPlan, ...cards] : cards,
        // The highest plans on offer: a free user sees Plus next to Ultra, Basic stays in the plan table.
        settingsCards: cards.slice(-SETTINGS_CARD_COUNT),
        recommended: cards.includes(RECOMMENDED_LUMO_PLAN) ? RECOMMENDED_LUMO_PLAN : undefined,
    };
};
