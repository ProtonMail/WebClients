import type { OfferConfig } from '@proton/offers/interface';
import { type ADDON_NAMES, type CYCLE, PLANS } from '@proton/payments/core/constants';
import type { FreeSubscription } from '@proton/payments/core/interface';
import { getIsB2BAudienceFromSubscription } from '@proton/payments/core/subscription/helpers';
import type { Subscription } from '@proton/payments/core/subscription/interface';
import type { MultiSubscriptionContext } from '@proton/payments/core/subscription/multi-subscription-context';
import { isForbiddenModification } from '@proton/payments/core/subscription/purchase-eligibility';
import { isFreeSubscription } from '@proton/payments/core/type-guards';
import type { User, UserModel } from '@proton/shared/lib/interfaces/User';
import { isPlanEnabled } from '@proton/shared/lib/payments/plan/helpers';
import type { Plan } from '@proton/shared/lib/payments/plan/interface';
import { getPlan } from '@proton/shared/lib/payments/subscription/helpers/plan-info';
import { hasPassLifetime } from '@proton/shared/lib/user/helpers';

interface Combination {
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

export const canBuyPassLifetime = (
    user: User | undefined,
    subscription: Subscription | FreeSubscription | undefined
) => {
    const currentPlan = getPlan(subscription);

    return (
        !getIsB2BAudienceFromSubscription(subscription) &&
        ![PLANS.PASS_FAMILY].includes(currentPlan?.Name as PLANS) &&
        (!user || !hasPassLifetime(user))
    );
};

export const getEligibility = ({
    user,
    offer,
    subscription,
    eligibleBlackFridayConfigs,
    multiSubscriptionContext,
}: {
    user: UserModel;
    subscription: Subscription | FreeSubscription | undefined;
    multiSubscriptionContext: MultiSubscriptionContext;
    offer: { plan: Plan; cycle: CYCLE; coupon?: string };
    eligibleBlackFridayConfigs: OfferConfig[];
}): Eligibility => {
    if (!user.canPay) {
        return { type: 'sub-user' };
    }

    const latest = subscription?.UpcomingSubscription ?? subscription;
    const latestPlan = latest ? getPlan(latest) : undefined;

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

        const combination = blackFridayUpsells.find((combination) => {
            const correctFree = combination.latest.plan.includes(PLANS.FREE) && isFreeSubscription(subscription);
            const correctPlan = correctFree || combination.latest.plan.includes(latestPlan?.Name as any);
            const correctCycle = correctFree ? true : combination.latest.cycles.includes(latest?.Cycle as any);
            return (
                (combination.target === true ||
                    (combination.target.plan.includes(offer.plan.Name) &&
                        combination.target.cycles.includes(offer.cycle))) &&
                correctPlan &&
                correctCycle
            );
        });

        if (combination) {
            return combination.result();
        }

        return { type: 'not-eligible' };
    }

    if (offer.plan.Name === PLANS.PASS_LIFETIME) {
        const isEligiblePlan = canBuyPassLifetime(user, subscription);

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
