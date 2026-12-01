import isDeepEqual from 'lodash/isEqual';

import { isPlan } from '@proton/shared/lib/payments/plan/helpers';
import type { Plan } from '@proton/shared/lib/payments/plan/interface';

import type { ADDON_NAMES, CYCLE, PLANS } from '../../constants';
import type { FreeSubscription, PlanIDs } from '../../interface';
import type { Subscription } from '../interface';

type MaybeFreeSubscription = Subscription | FreeSubscription | null | undefined;

export function getPlanIDs(subscription: MaybeFreeSubscription): PlanIDs {
    return (subscription?.Plans || []).reduce<PlanIDs>((acc, { Name, Quantity }) => {
        acc[Name] = (acc[Name] || 0) + Quantity;
        return acc;
    }, {});
}

export const toPlanIDs = (selectedPlan: PLANS | ADDON_NAMES | PlanIDs | Plan): PlanIDs => {
    if (isPlan(selectedPlan)) {
        return { [selectedPlan.Name]: 1 };
    }

    if (typeof selectedPlan === 'string') {
        return { [selectedPlan]: 1 };
    }

    return selectedPlan;
};

export function isSubscriptionUnchanged(
    subscription: Subscription | FreeSubscription | null | undefined,
    planIds: PlanIDs,
    cycle?: CYCLE
): boolean {
    const subscriptionPlanIds = getPlanIDs(subscription);

    const planIdsUnchanged = isDeepEqual(subscriptionPlanIds, planIds);
    // Cycle is optional, so if it is not provided, we assume it is unchanged
    const cycleUnchanged = !cycle || cycle === subscription?.Cycle;

    return planIdsUnchanged && cycleUnchanged;
}
