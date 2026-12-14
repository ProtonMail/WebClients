import { getPlanIDs } from '@proton/payments/core/subscription/helpers/plan-ids';
import type { MultiSubscriptionContext } from '@proton/payments/core/subscription/multi-subscription-context';
import { getPurchaseOutcome } from '@proton/payments/core/subscription/purchase-eligibility';
import { MAX_CALENDARS_FREE } from '@proton/shared/lib/calendar/constants';
import { hasBit } from '@proton/shared/lib/helpers/bitset';
import type { Api } from '@proton/shared/lib/interfaces/Api';
import type { UserModel } from '@proton/shared/lib/interfaces/User';
import type { CalendarWithOwnMembers } from '@proton/shared/lib/interfaces/calendar/Calendar';
import { PLANS, PLAN_SERVICES, PLAN_TYPES } from '@proton/shared/lib/payments/constants';
import type { PlanIDs } from '@proton/shared/lib/payments/interface';
import type { Plan } from '@proton/shared/lib/payments/plan/interface';
import noop from '@proton/utils/noop';

import getHasSharedCalendars from './sharing/getHasSharedCalendars';

export const planHasPaidMail = (planIDs: PlanIDs, plans: Plan[]) => {
    const newPlanName = Object.keys(planIDs).find((planName) =>
        plans.find((plan) => plan.Type === PLAN_TYPES.PLAN && plan.Name === planName)
    );
    const newPlan = plans.find((plan) => plan.Name === newPlanName);

    return hasBit(newPlan?.Services, PLAN_SERVICES.MAIL);
};

const purchaseKeepsTheSubscriptionsWithPaidMail = (
    newPlan: PlanIDs,
    plans: Plan[],
    multiSubscriptionContext: MultiSubscriptionContext
) => {
    const userBuysPassLifetime = (newPlan[PLANS.PASS_LIFETIME] ?? 0) > 0;
    if (userBuysPassLifetime) {
        return true;
    }

    const outcome = getPurchaseOutcome(multiSubscriptionContext, newPlan);
    if (outcome.type === 'new-subscription') {
        return true;
    }

    return outcome.type === 'replaces' && !planHasPaidMail(getPlanIDs(outcome.subscription), plans);
};

export const getShouldCalendarPreventSubscripitionChange = async ({
    user,
    api,
    getCalendars,
    newPlan,
    plans,
    multiSubscriptionContext,
}: {
    user: UserModel;
    api: Api;
    getCalendars: () => Promise<CalendarWithOwnMembers[] | undefined>;
    newPlan: PlanIDs;
    plans: Plan[];
    multiSubscriptionContext: MultiSubscriptionContext;
}) => {
    if (
        !user.hasPaidMail ||
        planHasPaidMail(newPlan, plans) ||
        purchaseKeepsTheSubscriptionsWithPaidMail(newPlan, plans, multiSubscriptionContext)
    ) {
        return false;
    }
    const calendars = (await getCalendars().catch(noop)) || [];

    const hasSharedCalendars = await getHasSharedCalendars({ calendars, api, catchErrors: true });

    return calendars.length > MAX_CALENDARS_FREE || hasSharedCalendars;
};
