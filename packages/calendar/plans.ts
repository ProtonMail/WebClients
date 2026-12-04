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

export const getShouldCalendarPreventSubscripitionChange = async ({
    user,
    api,
    getCalendars,
    newPlan,
    plans,
}: {
    user: UserModel;
    api: Api;
    getCalendars: () => Promise<CalendarWithOwnMembers[] | undefined>;
    newPlan: PlanIDs;
    plans: Plan[];
}) => {
    const userBuysPassLifetime = (newPlan[PLANS.PASS_LIFETIME] ?? 0) > 0;
    const newPlanHasPaidMail = planHasPaidMail(newPlan, plans);

    // if user buys pass lifetime, then they will still keep their current plan. So if they already have
    // paid mail, then they will keep it.
    const userDoesntCancelMail = user.hasPaidMail && userBuysPassLifetime;

    if (!user.hasPaidMail || newPlanHasPaidMail || userDoesntCancelMail) {
        // We only prevent subscription change when downgrading the paid-mail condition
        return false;
    }
    const calendars = (await getCalendars().catch(noop)) || [];

    const hasSharedCalendars = await getHasSharedCalendars({ calendars, api, catchErrors: true });

    return calendars.length > MAX_CALENDARS_FREE || hasSharedCalendars;
};
