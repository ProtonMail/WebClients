import { PLANS } from '@proton/payments/core/constants';
import type { LumoTierPlan } from '@proton/payments/core/subscription/lumo-purchase-rules';

import type { LumoTier } from './lumoTier';

/**
 * What a user can do to get more from Lumo, the one answer every upsell follows:
 * - `checkout`: the Upgrade button opens checkout for `plan`;
 * - `ask-admin`: organization members without a Lumo seat ask their admin for one;
 * - `none`: nothing to buy, the upsell shows "Got it".
 */
export type LumoOffer = { kind: 'checkout'; plan: LumoTierPlan } | { kind: 'ask-admin' } | { kind: 'none' };

/** Users without a Lumo seat are sold Lumo Plus, never Basic. */
const NO_SEAT_OFFER_PLAN: LumoTierPlan = PLANS.LUMO;

const NO_OFFER: LumoOffer = { kind: 'none' };

interface BuyableLumoPlansInput {
    /** `LumoPlans2026`: Basic and Ultra are on sale. */
    isLumoPlans2026: boolean;
    /** The native mobile apps show their own purchase screens, and can't sell Ultra. */
    isNativeMobileApp: boolean;
    /** From `getTierUpgrades`. */
    tierUpgrades: LumoTierPlan[];
}

/**
 * The Lumo plans the user can buy here, lowest first. With `LumoPlans2026` off only Lumo Plus is on sale; the native
 * mobile apps can't sell Ultra.
 */
export const getBuyableLumoPlans = ({
    isLumoPlans2026,
    isNativeMobileApp,
    tierUpgrades,
}: BuyableLumoPlansInput): LumoTierPlan[] => {
    return tierUpgrades.filter((plan) => {
        if (!isLumoPlans2026 && plan !== PLANS.LUMO) {
            return false;
        }
        return !(isNativeMobileApp && plan === PLANS.LUMO_ULTRA);
    });
};

interface LumoOfferInput {
    tier: LumoTier;
    /** No Lumo seat, and can buy one: free users, users on another plan, organization admins. */
    canBuyLumoSeat: boolean;
    /** Organization members without a Lumo seat, who get one from their admin. */
    canAskAdminForSeat: boolean;
    /** Can pay, and isn't delinquent. */
    canPay: boolean;
    /** From `getBuyableLumoPlans`. */
    buyablePlans: LumoTierPlan[];
}

/**
 * The offer for a user. Users without a seat are offered Lumo Plus;
 * Basic and Plus subscribers the next plan they can buy; everyone else nothing.
 */
export const getLumoOffer = ({
    tier,
    canBuyLumoSeat,
    canAskAdminForSeat,
    canPay,
    buyablePlans,
}: LumoOfferInput): LumoOffer => {
    if (canBuyLumoSeat) {
        return { kind: 'checkout', plan: NO_SEAT_OFFER_PLAN };
    }
    if (canAskAdminForSeat) {
        return { kind: 'ask-admin' };
    }
    if (!canPay || (tier !== 'basic' && tier !== 'plus')) {
        return NO_OFFER;
    }

    const [nextPlan] = buyablePlans;
    return nextPlan ? { kind: 'checkout', plan: nextPlan } : NO_OFFER;
};
