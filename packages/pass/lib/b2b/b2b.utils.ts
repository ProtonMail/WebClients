import { PLANS } from '@proton/payments/core/constants';

import type { PassPlanResponse } from '../../types/api/pass';
import { PlanType } from '../../types/api/pass';
import type { B2BEvent, B2BEventName } from '../../types/data/b2b';

export const isB2BEvent =
    <T extends B2BEventName>(name: T) =>
    (event: B2BEvent): event is B2BEvent<T> =>
        event.name === name;

/** Pass Essentials and Pass Basic are reported as Plus, so Pass plans are also matched by name */
export const isPassB2BPlan = (plan: PassPlanResponse) =>
    plan.Type === PlanType.BUSINESS ||
    plan.InternalName === PLANS.PASS_PRO ||
    plan.InternalName === PLANS.PASS_BASIC ||
    plan.InternalName === PLANS.PASS_BUSINESS;
