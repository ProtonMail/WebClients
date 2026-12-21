import { CYCLE, PLANS } from '@proton/payments/core/constants';
import { isManagedExternally } from '@proton/payments/core/subscription/helpers/external-management';
import { getPlanIDs } from '@proton/payments/core/subscription/helpers/plan-ids';
import type { Subscription } from '@proton/payments/core/subscription/interface';
import { LUMO_TIER_PLANS } from '@proton/payments/core/subscription/lumo-purchase-rules';
import type { LumoTierPlan } from '@proton/payments/core/subscription/lumo-purchase-rules';
import { Renew } from '@proton/shared/lib/payments/subscription/constants';
import { getPlanName } from '@proton/shared/lib/payments/subscription/helpers/plan-info';

export interface LumoSubscription {
    tier: LumoTierPlan;
    subscription: Subscription;
}

/** An active personal tier can be managed in Settings even when there is no higher tier. */
export const getCurrentLumoSubscription = (
    subscriptions: readonly Subscription[] = []
): LumoSubscription | undefined => {
    const personalPlans = subscriptions.flatMap((subscription) => {
        const tier = LUMO_TIER_PLANS.find((plan) => plan === getPlanName(subscription));
        return tier ? [{ tier, subscription }] : [];
    });
    return personalPlans.length === 1 ? personalPlans[0] : undefined;
};

/** A monthly subscription that renews, isn't a trial and has no change pending can move to yearly billing. */
export const canSwitchToYearly = ({ subscription }: LumoSubscription) => {
    return (
        subscription.Cycle === CYCLE.MONTHLY &&
        subscription.Renew === Renew.Enabled &&
        !subscription.IsTrial &&
        !subscription.UpcomingSubscription
    );
};

/** The subscriber already scheduled yearly billing for their tier, starting at the next renewal. */
export const isYearlySwitchScheduled = ({ tier, subscription }: LumoSubscription) => {
    const upcoming = subscription.UpcomingSubscription;
    return upcoming?.Cycle === CYCLE.YEARLY && Boolean(getPlanIDs(upcoming)[tier]);
};

export type AccountPlanCardsLayout =
    /** Store purchases and subscribers with nothing left to buy: the subscription alone, no prices to load. */
    | { type: 'summary' }
    | {
          type: 'cards';
          /** The subscriber's own plan is the first card, to switch it to yearly billing ("Your plan"). */
          showsCurrentPlan: boolean;
          /** The plan cards, at most two. */
          tiles: LumoTierPlan[];
          /** Adds the business plans tile after the cards. */
          showsBusiness: boolean;
      };

/** Plus and Ultra subscribers billed monthly see their own plan first, with "Switch to yearly". */
const showsCurrentPlanCard = ({ tier, subscription }: LumoSubscription) => {
    return (tier === PLANS.LUMO || tier === PLANS.LUMO_ULTRA) && subscription.Cycle === CYCLE.MONTHLY;
};

/**
 * The Settings subscription panel. `upgrades` are the highest plans on sale above the current one, lowest first.
 *
 * | Current | Billed monthly                         | Billed yearly            |
 * | ------- | -------------------------------------- | ------------------------ |
 * | Free    | Plus, Ultra                            | -                        |
 * | Basic   | Plus, Ultra                            | Plus, Ultra              |
 * | Plus    | Plus (switch to yearly), Ultra         | Ultra                    |
 * | Ultra   | Ultra (switch to yearly), business     | business                 |
 *
 * Store purchases (App Store, Google Play) show the subscription alone.
 */
export const getAccountPlanCardsLayout = (
    current: LumoSubscription | undefined,
    upgrades: LumoTierPlan[]
): AccountPlanCardsLayout => {
    if (current && isManagedExternally(current.subscription)) {
        return { type: 'summary' };
    }
    const currentPlanTile = current && showsCurrentPlanCard(current) ? [current.tier] : [];
    const tiles = [...currentPlanTile, ...upgrades].slice(0, 2);
    // Ultra is the top personal plan: the business plans are what's left.
    const showsBusiness = current?.tier === PLANS.LUMO_ULTRA;
    if (current && tiles.length === 0 && !showsBusiness) {
        return { type: 'summary' };
    }
    return { type: 'cards', showsCurrentPlan: currentPlanTile.length > 0, tiles, showsBusiness };
};
