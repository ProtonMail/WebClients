import type { OfferConfig } from '@proton/components/containers/offers/interface';
import { type ADDON_NAMES, COUPON_CODES, CYCLE, PLANS } from '@proton/payments/core/constants';
import type { FreeSubscription } from '@proton/payments/core/interface';
import { getHas2025OfferCoupon, getIsB2BAudienceFromSubscription } from '@proton/payments/core/subscription/helpers';
import type { Subscription } from '@proton/payments/core/subscription/interface';
import type { MultiSubscriptionContext } from '@proton/payments/core/subscription/multi-subscription-context';
import { isForbiddenModification } from '@proton/payments/core/subscription/purchase-eligibility';
import { isFreeSubscription } from '@proton/payments/core/type-guards';
import type { User, UserModel } from '@proton/shared/lib/interfaces/User';
import { isPlanEnabled } from '@proton/shared/lib/payments/plan/helpers';
import type { Plan, PlansMap } from '@proton/shared/lib/payments/plan/interface';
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

const getSafePlan = (plansMap: PlansMap, planName: PLANS | ADDON_NAMES) => {
    const plan = plansMap?.[planName];
    if (!plan) {
        throw new Error('Missing plan');
    }
    return plan;
};

const getUpsellOffer = ({
    plan: planName,
    plansMap,
    discount,
}: {
    plan: PLANS;
    plansMap: PlansMap;
    discount: number;
}): Eligibility => {
    const plan = getSafePlan(plansMap, planName);
    return {
        type: 'upsell',
        discount,
        planCombination: {
            plan,
            cycle: CYCLE.YEARLY,
            coupon: COUPON_CODES.BLACK_FRIDAY_2025_BUNDLE,
        },
    };
};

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
    plansMap,
    eligibleBlackFridayConfigs,
    multiSubscriptionContext,
}: {
    user: UserModel;
    subscription: Subscription | FreeSubscription | undefined;
    multiSubscriptionContext: MultiSubscriptionContext;
    offer: { plan: Plan; cycle: CYCLE; coupon?: string };
    plansMap: PlansMap;
    eligibleBlackFridayConfigs: OfferConfig[];
}): Eligibility => {
    if (!user.canPay) {
        return { type: 'sub-user' };
    }

    const latest = subscription?.UpcomingSubscription ?? subscription;
    const latestPlan = latest ? getPlan(latest) : undefined;

    const okResult = (): Eligibility => ({ type: 'pass-through' });

    if (getHas2025OfferCoupon(offer.coupon)) {
        if (
            eligibleBlackFridayConfigs.some((config) => {
                return config.deals.some((deal) => {
                    return deal.cycle === offer.cycle && deal.planIDs[offer.plan.Name];
                });
            })
        ) {
            return okResult();
        }

        const upsells: Combination[] = [
            // 1M,3M VPN -> 1Y,2Y VPN OK
            {
                latest: {
                    plan: [PLANS.FREE, PLANS.VPN, PLANS.VPN2024],
                    cycles: [CYCLE.MONTHLY, CYCLE.THREE],
                },
                target: {
                    plan: [PLANS.VPN2024],
                    cycles: [CYCLE.YEARLY, CYCLE.TWO_YEARS],
                },
                result: okResult,
            },
            // Pass -> Pass family OK
            {
                latest: {
                    plan: [PLANS.PASS],
                    cycles: [CYCLE.MONTHLY, CYCLE.YEARLY, CYCLE.TWO_YEARS],
                },
                target: {
                    plan: [PLANS.PASS_FAMILY],
                    cycles: [CYCLE.MONTHLY, CYCLE.YEARLY, CYCLE.TWO_YEARS],
                },
                result: okResult,
            },
            // Plus plan or free -> bundle, duo, family OK
            {
                latest: {
                    plan: [PLANS.FREE, PLANS.VPN, PLANS.VPN2024, PLANS.MAIL, PLANS.PASS, PLANS.DRIVE, PLANS.LUMO],
                    cycles: [CYCLE.MONTHLY, CYCLE.YEARLY, CYCLE.TWO_YEARS],
                },
                target: {
                    plan: [PLANS.BUNDLE, PLANS.DUO, PLANS.FAMILY],
                    cycles: [CYCLE.MONTHLY, CYCLE.YEARLY, CYCLE.TWO_YEARS],
                },
                result: okResult,
            },
            // Bundle -> duo, family OK
            {
                latest: {
                    plan: [PLANS.BUNDLE],
                    cycles: [CYCLE.MONTHLY, CYCLE.YEARLY, CYCLE.TWO_YEARS],
                },
                target: {
                    plan: [PLANS.DUO, PLANS.FAMILY],
                    cycles: [CYCLE.MONTHLY, CYCLE.YEARLY, CYCLE.TWO_YEARS],
                },
                result: okResult,
            },
            // Pass family & duo -> family OK
            {
                latest: {
                    plan: [PLANS.DUO, PLANS.PASS_FAMILY],
                    cycles: [CYCLE.MONTHLY, CYCLE.YEARLY, CYCLE.TWO_YEARS],
                },
                target: {
                    plan: [PLANS.FAMILY],
                    cycles: [CYCLE.MONTHLY, CYCLE.YEARLY, CYCLE.TWO_YEARS],
                },
                result: okResult,
            },
            // Bundle -> anything else, upsell to Duo
            {
                latest: {
                    plan: [PLANS.BUNDLE],
                    cycles: [CYCLE.MONTHLY, CYCLE.YEARLY, CYCLE.TWO_YEARS],
                },
                target: true,
                result: () => getUpsellOffer({ plan: PLANS.DUO, plansMap, discount: 50 }),
            },
            // Plus plan -> anything else upsell to bundle
            {
                latest: {
                    plan: [PLANS.VPN, PLANS.VPN2024, PLANS.MAIL, PLANS.PASS, PLANS.DRIVE, PLANS.LUMO],
                    cycles: [CYCLE.MONTHLY, CYCLE.YEARLY, CYCLE.TWO_YEARS],
                },
                target: true,
                result: () => getUpsellOffer({ plan: PLANS.BUNDLE, plansMap, discount: 50 }),
            },
            // Pass family & duo -> anything else upsell to family
            {
                latest: {
                    plan: [PLANS.DUO, PLANS.PASS_FAMILY],
                    cycles: [CYCLE.MONTHLY, CYCLE.YEARLY, CYCLE.TWO_YEARS],
                },
                target: true,
                result: () => getUpsellOffer({ plan: PLANS.FAMILY, plansMap, discount: 50 }),
            },
        ];

        const combinations: Combination[] = upsells;

        const combination = combinations.find((combination) => {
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
