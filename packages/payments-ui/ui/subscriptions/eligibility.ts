import type { OfferConfig } from '@proton/offers/interface';
import { type ADDON_NAMES, type CYCLE, PLANS } from '@proton/payments/core/constants';
import { getIsB2BAudienceFromSubscription } from '@proton/payments/core/subscription/helpers';
import type { Subscription } from '@proton/payments/core/subscription/interface';
import type { MultiSubscriptionContext } from '@proton/payments/core/subscription/multi-subscription-context';
import { getPurchaseOutcome, isForbiddenModification } from '@proton/payments/core/subscription/purchase-eligibility';
import type { User, UserModel } from '@proton/shared/lib/interfaces/User';
import { isPlanEnabled } from '@proton/shared/lib/payments/plan/helpers';
import type { Plan } from '@proton/shared/lib/payments/plan/interface';
import { getPlan, getPlanName } from '@proton/shared/lib/payments/subscription/helpers/plan-info';
import { hasPassLifetime } from '@proton/shared/lib/user/helpers';

export interface Combination {
    latest: {
        plan: (PLANS | ADDON_NAMES)[];
        cycles: CYCLE[];
    };
    target:
        | true
        | {
              plan: (PLANS | ADDON_NAMES)[];
              cycles: CYCLE[];
          };
    result: () => Eligibility;
}

export interface PlanCombination {
    plan: Plan;
    coupon?: string;
    cycle: CYCLE;
}

export type Eligibility =
    | {
          type: 'upsell';
          planCombination: PlanCombination;
          discount: number;
      }
    | {
          type: 'sub-user';
      }
    | {
          type: 'subscribed';
      }
    | {
          type: 'bf-applied';
      }
    | {
          type: 'pass-through';
      }
    | {
          type: 'not-eligible';
      };

const blackFridayCoupons: Set<string> = new Set();

const blackFridayUpsells: Combination[] = [];

const blocksPassLifetime = (subscription: Subscription) =>
    getIsB2BAudienceFromSubscription(subscription) || getPlanName(subscription) === PLANS.PASS_FAMILY;

export const canBuyPassLifetime = (user: User | undefined, subscriptions: Subscription[]) =>
    !subscriptions.some(blocksPassLifetime) && (!user || !hasPassLifetime(user));

const FREE_START = 'free';

const getTermChangedByOffer = (
    multiSubscriptionContext: MultiSubscriptionContext,
    offerPlan: Plan
): Subscription | typeof FREE_START | undefined => {
    const outcome = getPurchaseOutcome(multiSubscriptionContext, { [offerPlan.Name]: 1 });
    if (outcome.type === 'new-subscription') {
        return FREE_START;
    }
    if (outcome.type === 'replaces') {
        return outcome.subscription.UpcomingSubscription ?? outcome.subscription;
    }
    return undefined;
};

export const findBlackFridayUpsell = (
    multiSubscriptionContext: MultiSubscriptionContext,
    offer: { plan: Plan; cycle: CYCLE },
    upsells: Combination[]
): Combination | undefined => {
    const latest = getTermChangedByOffer(multiSubscriptionContext, offer.plan);
    if (!latest) {
        return undefined;
    }
    const latestTerm = latest === FREE_START ? undefined : latest;
    const latestPlan = getPlan(latestTerm);

    return upsells.find((combination) => {
        const correctFree = combination.latest.plan.includes(PLANS.FREE) && latest === FREE_START;
        const correctPlan = correctFree || combination.latest.plan.includes(latestPlan?.Name as any);
        const correctCycle = correctFree ? true : combination.latest.cycles.includes(latestTerm?.Cycle as any);
        return (
            (combination.target === true ||
                (combination.target.plan.includes(offer.plan.Name) &&
                    combination.target.cycles.includes(offer.cycle))) &&
            correctPlan &&
            correctCycle
        );
    });
};

export const getEligibility = ({
    user,
    offer,
    eligibleBlackFridayConfigs,
    multiSubscriptionContext,
}: {
    user: UserModel;
    multiSubscriptionContext: MultiSubscriptionContext;
    offer: { plan: Plan; cycle: CYCLE; coupon?: string };
    eligibleBlackFridayConfigs: OfferConfig[];
}): Eligibility => {
    if (!user.canPay) {
        return { type: 'sub-user' };
    }

    const okResult = (): Eligibility => ({ type: 'pass-through' });

    if (blackFridayCoupons.has(offer.coupon?.toUpperCase() ?? '')) {
        if (
            eligibleBlackFridayConfigs.some((config) => {
                return config.deals.some((deal) => {
                    return deal.cycle === offer.cycle && deal.planIDs[offer.plan.Name];
                });
            })
        ) {
            return okResult();
        }

        const combination = findBlackFridayUpsell(multiSubscriptionContext, offer, blackFridayUpsells);

        if (combination) {
            return combination.result();
        }

        return { type: 'not-eligible' };
    }

    if (offer.plan.Name === PLANS.PASS_LIFETIME) {
        const isEligiblePlan = canBuyPassLifetime(user, multiSubscriptionContext.subscriptions);

        if (isEligiblePlan) {
            return okResult();
        }

        return { type: 'not-eligible' };
    }

    if (isForbiddenModification(multiSubscriptionContext, offer.plan)) {
        return { type: 'not-eligible' };
    }

    return isPlanEnabled(offer.plan) ? okResult() : { type: 'not-eligible' };
};
