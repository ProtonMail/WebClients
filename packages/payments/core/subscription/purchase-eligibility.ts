import { hasFreePlanIDs, isMultiUserPersonalPlan } from '@proton/shared/lib/payments/plan/helpers';
import type { Plan } from '@proton/shared/lib/payments/plan/interface';

import type { ADDON_NAMES, CYCLE, PLANS } from '../constants';
import type { EntitlementCatalog } from '../entitlements/interface';
import { type ProductFlag, productFlags } from '../entitlements/product-flags';
import { createEntitlementResolverForSelection } from '../entitlements/resolver';
import type { PlanIDs } from '../interface';
import { getWebSubscriptions, isManagedExternally } from './helpers/external-management';
import { isSubscriptionUnchanged, toPlanIDs } from './helpers/plan-ids';
import { getIsVariableCycleOffer, isUpcomingSubscriptionUnpaid } from './helpers/upcoming-term';
import type { Subscription, SubscriptionCheckForbiddenReason } from './interface';
import {
    canRunAlongside,
    canSelectB2CLumoPlan,
    hasStoreB2CLumoSubscription,
    isB2CLumoPlan,
    isForbiddenForStoreLumoSubscriber,
    isStoreB2CLumoSubscription,
} from './lumo-purchase-rules';
import type { MultiSubscriptionContext } from './multi-subscription-context';

export function canModify({
    subscriptions,
    entitlementCatalog,
}: Pick<MultiSubscriptionContext, 'subscriptions' | 'entitlementCatalog'>): boolean {
    if (subscriptions.length === 0 || subscriptions.some((subscription) => !isManagedExternally(subscription))) {
        return true;
    }

    const [onlySubscription, ...otherSubscriptions] = subscriptions;
    return otherSubscriptions.length === 0 && isStoreB2CLumoSubscription({ entitlementCatalog }, onlySubscription);
}

export function isCheckoutBlockedByStoreSubscriptions(
    multiSubscriptionContext: MultiSubscriptionContext,
    requestedPlanName: PLANS | ADDON_NAMES | undefined
): boolean {
    return (
        !canModify(multiSubscriptionContext) &&
        !(canSelectB2CLumoPlan(multiSubscriptionContext) && isB2CLumoPlan(multiSubscriptionContext, requestedPlanName))
    );
}

type SubscriptionActions =
    | {
          canModify: true;
          cantModifyReason: undefined;
      }
    | {
          canModify: false;
          cantModifyReason: 'subscription_managed_externally';
      };

export function getAvailableSubscriptionActions(
    multiSubscriptionContext: MultiSubscriptionContext
): SubscriptionActions {
    if (canModify(multiSubscriptionContext)) {
        return { canModify: true, cantModifyReason: undefined };
    }

    return { canModify: false, cantModifyReason: 'subscription_managed_externally' };
}

export type PurchaseOutcome =
    | { type: 'new-subscription' }
    | { type: 'replaces'; subscription: Subscription }
    | { type: 'refused' };

const refused: PurchaseOutcome = { type: 'refused' };

export const getGrantedProductFlags = (
    entitlementCatalog: EntitlementCatalog | undefined,
    selection: Subscription | PlanIDs
): ProductFlag[] => {
    const entitlements = createEntitlementResolverForSelection(entitlementCatalog, selection);
    return productFlags.filter((flag) => entitlements.hasEntitlement(flag));
};

const sharesAProduct = (
    entitlementCatalog: EntitlementCatalog | undefined,
    subscription: Subscription,
    planIDs: PlanIDs
): boolean => {
    const purchasedProducts = getGrantedProductFlags(entitlementCatalog, planIDs);
    return getGrantedProductFlags(entitlementCatalog, subscription).some((flag) => purchasedProducts.includes(flag));
};

const getOnlyWebSubscription = (subscriptions: Subscription[]): Subscription | undefined => {
    const webSubscriptions = getWebSubscriptions(subscriptions);
    return webSubscriptions.length === 1 ? webSubscriptions[0] : undefined;
};

type CheckoutOutcome = PurchaseOutcome | { type: 'managed-externally' };

interface CheckoutOptions {
    outcome: CheckoutOutcome;
    subscription: Subscription | undefined;
    checkCycle: (cycle: CYCLE) => SubscriptionCheckForbiddenReason;
}

const resolvePurchaseOutcome = (context: MultiSubscriptionContext, planIDs: PlanIDs): CheckoutOutcome => {
    const { subscriptions, entitlementCatalog } = context;
    if (subscriptions.length === 0 || canRunAlongside(context, planIDs)) {
        return { type: 'new-subscription' } as const;
    }

    const subscriptionsSharingAProduct = subscriptions.filter((subscription) =>
        sharesAProduct(entitlementCatalog, subscription, planIDs)
    );
    if (subscriptionsSharingAProduct.length > 1) {
        return refused;
    }

    const replacedSubscription = subscriptionsSharingAProduct[0] ?? getOnlyWebSubscription(subscriptions);
    if (replacedSubscription && isManagedExternally(replacedSubscription)) {
        return { type: 'managed-externally' } as const;
    }
    if (!replacedSubscription) {
        return refused;
    }

    const remainingSubscriptions = subscriptions.filter((subscription) => subscription !== replacedSubscription);
    const allowedNextToTheRemainingSubscriptions =
        remainingSubscriptions.length === 0 ||
        (!context.lumoMultiSubscriptions && remainingSubscriptions.every(isManagedExternally)) ||
        canRunAlongside({ ...context, subscriptions: remainingSubscriptions }, planIDs);
    if (!allowedNextToTheRemainingSubscriptions) {
        return refused;
    }

    return { type: 'replaces', subscription: replacedSubscription } as const;
};

const isRefusedCheckoutOutcome = (outcome: CheckoutOutcome): outcome is { type: 'refused' | 'managed-externally' } =>
    outcome.type === 'refused' || outcome.type === 'managed-externally';

export const getPurchaseOutcome = (context: MultiSubscriptionContext, planIDs: PlanIDs): PurchaseOutcome => {
    const outcome = resolvePurchaseOutcome(context, planIDs);
    return isRefusedCheckoutOutcome(outcome) ? refused : outcome;
};

export const getChangedSubscription = (
    context: MultiSubscriptionContext,
    planIDs: PlanIDs
): Subscription | undefined => {
    const outcome = getPurchaseOutcome(context, planIDs);
    return outcome.type === 'replaces' ? outcome.subscription : undefined;
};

export const getChangedSubscriptionTerm = (
    context: MultiSubscriptionContext,
    planIDs: PlanIDs
): Subscription | undefined => {
    const changedSubscription = getChangedSubscription(context, planIDs);
    return changedSubscription?.UpcomingSubscription ?? changedSubscription;
};

export const getSubscriptionChangedByPlan = (
    context: MultiSubscriptionContext,
    planName: keyof PlanIDs
): Subscription | undefined => getChangedSubscription(context, { [planName]: 1 });

function isModificationForbidden(
    multiSubscriptionContext: MultiSubscriptionContext,
    selectedPlan: PLANS | ADDON_NAMES | PlanIDs | Plan,
    purchaseOutcome?: CheckoutOutcome
) {
    if (multiSubscriptionContext.lumoMultiSubscriptions) {
        return (
            isForbiddenForStoreLumoSubscriber(multiSubscriptionContext, selectedPlan) ||
            isRefusedCheckoutOutcome(
                purchaseOutcome ?? resolvePurchaseOutcome(multiSubscriptionContext, toPlanIDs(selectedPlan))
            )
        );
    }

    return hasStoreB2CLumoSubscription(multiSubscriptionContext) && isMultiUserPersonalPlan(selectedPlan);
}

/**
 * In some cases it's completely forbidden to buy a plan, given the current subscription and the selected plan.
 */
export function isForbiddenModification(
    multiSubscriptionContext: MultiSubscriptionContext,
    selectedPlan: PLANS | ADDON_NAMES | PlanIDs | Plan
) {
    return isModificationForbidden(multiSubscriptionContext, selectedPlan);
}

type SubscriptionCheckForbiddenEstimationParameters = {
    planIDs: PlanIDs;
    cycle: CYCLE;
    coupon?: string;
    Codes?: string[];
};

function getCheckForbiddenReasonForSubscription(
    subscription: Subscription,
    estimationParameters: SubscriptionCheckForbiddenEstimationParameters
): SubscriptionCheckForbiddenReason {
    /**
     * Consider the table with possible cases:
     *
     * | Scenario                       | selectedSameAsCurrent | selectedSameAsUpcoming |
     * |--------------------------------|-----------------------|------------------------|
     * | hasVariableCycleOffer          | check forbidden (1*)  | check forbidden        |
     * | hasUpcomingPrepaidSubscription | check forbidden (1*)  | check forbidden        |
     * | hasNoUpcomingSubscription      | check forbidden (1*)  | n/a                    |
     * | hasScheduledUnpaidDowncycling  | check allowed         | check forbidden        |
     * | hasUnpaidSameTermRenewal       | check forbidden (1*)  | check forbidden (1*)   |
     *
     * (1*) - unless a NEW coupon/code is provided — one that differs from the coupon already applied to the active
     *  subscription (or more than one code). In that case the check is allowed so the backend can validate the coupon
     *  and return the discounted price. Re-supplying the coupon the subscription already has does not count as new and
     *  stays "check forbidden". See P2-1927 and P2-2106.
     *
     * Please do not join this multi-line comment with others, I keep it separated to prevent some auto-formatting
     * tools from breaking this table.
     */
    /**
     * "check forbidden" means that the /check endpoint will return an error. "check allowed" means that the /check
     * endpoint will work as expected.
     *
     * Two branches short-circuit before the table above is reached:
     *   - A free plan selection (`hasFreePlanIDs`) is always forbidden with reason 'paid-plan-required'. The /check
     *     endpoint only estimates paid plans, so there's nothing to estimate for a free plan.
     *   - No subscription at all (a new or free user) is always allowed.
     *
     * hasVariableCycleOffer - when user has an automatic scheduled unpaid subscription. For example, when user
     * subscribes to vpn2024 24m then the backend will create a scheduled 12m subscription.
     *
     * hasUpcomingPrepaidSubscription - when user manually created a scheduled subscription and paid for it. This can
     * happen when user subscribes to a higher cycle. For example, if user has 1m bundle2022 and subscribes to 12m
     * bundle2022, then we will charge user immediately for 12m subscription, and it will start only when the 1m ends.
     *
     * hasNoUpcomingSubscription - the simplest case. Just subscription.
     *
     * hasScheduledUnpaidDowncycling - this is a special case for some addons like Scribe. If user has a B2B plan with
     * scribe addons and they want to decrease the number of scribes then it creates a scheduled subscription with lower
     * number of scribes.
     *
     * hasUnpaidSameTermRenewal - the backend scheduled an unpaid upcoming subscription with the same plans and cycle
     * as the current one, for example to renew vpn2024 12m at a newer price point (P2-3035). Selecting that plan and
     * cycle matches both the current and the upcoming subscription, and a NEW coupon lets the user re-subscribe.
     *
     * The five cases described above are handled by:
     * `(forbiddenWithoutNewCoupon && !hasNewCoupon) || forbiddenEvenWithNewCoupon`, where
     * `forbiddenWithoutNewCoupon = (selectedSameAsCurrent && !hasScheduledUnpaidModification) ||
     * selectedSameAsUnpaidSameTermRenewal` and `forbiddenEvenWithNewCoupon = selectedSameAsUpcoming &&
     * !selectedSameAsUnpaidSameTermRenewal`. When it matches, the function returns reason 'already-subscribed'.
     *
     * The `!hasNewCoupon` part allows the /check call when a NEW coupon or promo code is present, even if the plan and
     * cycle are the same as the current subscription. This is needed so the backend can validate the coupon and return
     * the discounted price. In that case the function returns `{ forbidden: false, reason: 'possibly-invalid-coupon' }`
     * (see {@link isDangerouslyAllowedSubscriptionEstimation}). A coupon counts as new only when it differs from the
     * coupon already applied to the subscription (or when more than one code is supplied) — re-supplying the existing
     * coupon stays 'already-subscribed', see P2-2106. The coupon exception intentionally does not apply to
     * `selectedSameAsUpcoming`, except when the selection is also the current subscription
     * (`selectedSameAsUnpaidSameTermRenewal`).
     *
     * The condition `selectedSameAsCurrentIgnorringCycle && managedExternally` is a special case for multi-subs. If
     * user has a mobile subscription (for example, Lumo) and selects the same plan on web (any cycle) then the check is
     * forbidden (reason 'already-subscribed-externally'). Users must not be able to modify the subscription that's
     * managed externally. In some cases, they should be allowed to create a new one, and we call it multi-subs.
     *
     * P2-634 is the relevant ticket.
     *
     * Additionally, some modification can be forbidden according to the `isForbiddenModification` function (reason
     * 'offer-not-available'). At the time of writing this comment, it was forbidden to buy multi-user personal plans
     * (Duo, Family, etc) while having an externally managed Lumo subscription.
     *
     */

    const { planIDs, cycle } = estimationParameters;

    const selectedSameAsCurrentIgnorringCycle = isSubscriptionUnchanged(subscription, planIDs);

    const managedExternally = isManagedExternally(subscription);

    if (selectedSameAsCurrentIgnorringCycle && managedExternally) {
        return { forbidden: true, reason: 'already-subscribed-externally' };
    }

    const codes: string[] = (() => {
        if (estimationParameters.Codes) {
            return estimationParameters.Codes;
        }

        if (estimationParameters.coupon) {
            return [estimationParameters.coupon];
        }

        return [];
    })();

    const upcoming = subscription.UpcomingSubscription;
    const hasUpcomingSubscription = !!upcoming;
    const selectedSameAsUpcoming = hasUpcomingSubscription ? isSubscriptionUnchanged(upcoming, planIDs, cycle) : false;

    const selectedSameAsCurrent = isSubscriptionUnchanged(subscription, planIDs, cycle);

    const variableCycleOffer = getIsVariableCycleOffer(subscription);

    const hasScheduledUnpaidModification =
        hasUpcomingSubscription && !variableCycleOffer && isUpcomingSubscriptionUnpaid(subscription);

    const selectedSameAsUnpaidSameTermRenewal =
        selectedSameAsCurrent && selectedSameAsUpcoming && isUpcomingSubscriptionUnpaid(subscription);

    const forbiddenWithoutNewCoupon =
        (selectedSameAsCurrent && !hasScheduledUnpaidModification) || selectedSameAsUnpaidSameTermRenewal;
    const forbiddenEvenWithNewCoupon = selectedSameAsUpcoming && !selectedSameAsUnpaidSameTermRenewal;
    const hasNewCoupon = !!codes.length && (codes.length >= 2 || codes[0] !== subscription.CouponCode);
    if ((forbiddenWithoutNewCoupon && !hasNewCoupon) || forbiddenEvenWithNewCoupon) {
        return { forbidden: true, reason: 'already-subscribed' };
    }

    /**
     * See comments for {@link isDangerouslyAllowedSubscriptionEstimation} for more details.
     */
    if (forbiddenWithoutNewCoupon && hasNewCoupon) {
        return { forbidden: false, reason: 'possibly-invalid-coupon' };
    }

    return { forbidden: false };
}

function getSubscriptionCheckForbiddenReason(
    multiSubscriptionContext: MultiSubscriptionContext,
    estimationParameters: SubscriptionCheckForbiddenEstimationParameters,
    purchaseOutcome?: CheckoutOutcome
): SubscriptionCheckForbiddenReason {
    const { planIDs } = estimationParameters;

    if (hasFreePlanIDs(planIDs)) {
        return {
            forbidden: true,
            reason: 'paid-plan-required',
        };
    }

    if (isModificationForbidden(multiSubscriptionContext, planIDs, purchaseOutcome)) {
        return { forbidden: true, reason: 'offer-not-available' };
    }

    const reasons = multiSubscriptionContext.subscriptions.map((subscription) =>
        getCheckForbiddenReasonForSubscription(subscription, estimationParameters)
    );

    return (
        reasons.find(({ forbidden }) => forbidden) ??
        reasons.find(({ reason }) => reason === 'possibly-invalid-coupon') ?? { forbidden: false }
    );
}

export function isSubscriptionCheckForbiddenWithReason(
    multiSubscriptionContext: MultiSubscriptionContext,
    estimationParameters: SubscriptionCheckForbiddenEstimationParameters
): SubscriptionCheckForbiddenReason {
    return getSubscriptionCheckForbiddenReason(multiSubscriptionContext, estimationParameters);
}

export const getCheckoutOptions = (context: MultiSubscriptionContext, planIDs: PlanIDs): CheckoutOptions => {
    const outcome = resolvePurchaseOutcome(context, planIDs);
    return {
        outcome,
        subscription: outcome.type === 'replaces' ? outcome.subscription : undefined,
        checkCycle: (cycle: CYCLE) => getSubscriptionCheckForbiddenReason(context, { planIDs, cycle }, outcome),
    };
};

/**
 * Ticket P2-1927. We now allow subscription estimation calls when user selects the same plan+cycle as the existing
 * subscription, but only if a coupon is provided. This, however, has dangers: if coupon is valid, then
 * `subscription/check` endpoint will return the correct estimation as usual. If coupon is invalid, then the endpoint
 * will throw an error. In this case, it's the job of the consumer to handle the error.
 */
export function isDangerouslyAllowedSubscriptionEstimation(
    ...args: Parameters<typeof isSubscriptionCheckForbiddenWithReason>
): boolean {
    const { forbidden, reason } = isSubscriptionCheckForbiddenWithReason(...args);
    return !forbidden && reason === 'possibly-invalid-coupon';
}

export function isSubscriptionCheckForbidden(
    multiSubscriptionContext: MultiSubscriptionContext,
    estimationParameters: SubscriptionCheckForbiddenEstimationParameters
): boolean {
    return isSubscriptionCheckForbiddenWithReason(multiSubscriptionContext, estimationParameters).forbidden;
}

export const isPlanOffered = (context: MultiSubscriptionContext, planIDs: PlanIDs, cycles: CYCLE[]): boolean =>
    context.subscriptions.length === 0 ||
    cycles.some((cycle) => !isSubscriptionCheckForbidden(context, { planIDs, cycle }));

export const canPurchasePlan = (context: MultiSubscriptionContext, planName: PLANS, cycles: CYCLE[]): boolean =>
    !isCheckoutBlockedByStoreSubscriptions(context, planName) && isPlanOffered(context, { [planName]: 1 }, cycles);
