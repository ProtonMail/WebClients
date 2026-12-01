import { differenceInDays, differenceInMonths, fromUnixTime } from 'date-fns';
import { c, msgid } from 'ttag';

import type { CYCLE } from '@proton/payments/core/constants';
import type { Currency, PlanIDs } from '@proton/payments/core/interface';
import { computeOptimisticSubscriptionMode } from '@proton/payments/core/optimisticSubscriptionMode';
import type { Subscription, SubscriptionEstimation } from '@proton/payments/core/subscription/interface';
import type { MultiSubscriptionContext } from '@proton/payments/core/subscription/multi-subscription-context';
import type { PlanToCheck } from '@proton/payments/core/subscription/plan-to-check';
import { getPlanToCheck } from '@proton/payments/core/subscription/plan-to-check';
import { isSubscriptionCheckForbidden } from '@proton/payments/core/subscription/purchase-eligibility';
import { isPaidSubscription } from '@proton/payments/core/type-guards';
import type { OrganizationExtended } from '@proton/shared/lib/interfaces/Organization';
import type { UserModel } from '@proton/shared/lib/interfaces/User';
import type { PlansMap } from '@proton/shared/lib/payments/plan/interface';
import { SubscriptionMode } from '@proton/shared/lib/payments/subscription/constants';

const getMonthsText = (n: number) => {
    return c('Checkout row').ngettext(msgid`${n} month`, `${n} months`, n);
};

const getDaysText = (n: number) => {
    return c('Checkout row').ngettext(msgid`${n} day`, `${n} days`, n);
};

export function getDisplayName(organization: OrganizationExtended | undefined, user: UserModel | undefined) {
    return (
        organization?.DisplayName ||
        organization?.Name ||
        organization?.Email ||
        user?.DisplayName ||
        user?.Name ||
        user?.Email
    );
}

export async function runAdditionalCycleChecks(
    allowedCycles: CYCLE[],
    checkResult: SubscriptionEstimation,
    subscription: Subscription | undefined,
    planIDs: PlanIDs,
    plansMap: PlansMap,
    currency: Currency,
    coupon: string | undefined,
    checkMultiplePlans: (planToCheck: PlanToCheck[]) => Promise<SubscriptionEstimation[]>,
    multiSubscriptionContext: MultiSubscriptionContext
) {
    const additionalCycles = allowedCycles
        .filter((cycle) => cycle !== checkResult.Cycle)
        .filter(
            (cycle) =>
                !isSubscriptionCheckForbidden(multiSubscriptionContext, {
                    planIDs,
                    cycle,
                })
        );

    const additionalCyclesHaveCustomBilling =
        isPaidSubscription(subscription) &&
        additionalCycles.some((cycle) => {
            const optimisticSubscriptionMode = computeOptimisticSubscriptionMode(
                {
                    planIDs: checkResult.requestData.Plans,
                    cycle,
                    currency: checkResult.requestData.Currency,
                    plansMap,
                },
                subscription
            );

            return optimisticSubscriptionMode === SubscriptionMode.CustomBillings;
        });
    const currentCycleHasCustomBilling = checkResult.SubscriptionMode === SubscriptionMode.CustomBillings;

    const additionalPayloads = additionalCycles.map((cycle) =>
        getPlanToCheck({
            planIDs,
            cycle,
            currency,
            coupon: coupon ?? checkResult.Coupon?.Code,
        })
    );
    const noCoupons = additionalPayloads.every((payload) => !payload.coupon || payload.coupon.length === 0);
    if (currentCycleHasCustomBilling || additionalCyclesHaveCustomBilling || noCoupons) {
        return [];
    }

    return checkMultiplePlans(additionalPayloads);
}

export const getTrialPeriodText = (subscription: Subscription) => {
    if (subscription.IsTrial) {
        const startDate = fromUnixTime(subscription.PeriodStart);
        const endDate = fromUnixTime(subscription.PeriodEnd);
        const periodInDays = differenceInDays(endDate, startDate);
        const periodInMonths = differenceInMonths(endDate, startDate);
        if (periodInMonths) {
            return getMonthsText(periodInMonths);
        }
        return getDaysText(periodInDays);
    }
};
