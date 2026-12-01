import { PLANS } from '@proton/payments/core/constants';

import type { PassPlanResponse } from '../../types/api/pass';
import { PlanType } from '../../types/api/pass';
import { isPassB2BPlan } from './b2b.utils';

const plan = (Type: PlanType, InternalName: string) => ({ Type, InternalName }) as PassPlanResponse;

describe('isPassB2BPlan', () => {
    test('matches business plans', () => {
        expect(isPassB2BPlan(plan(PlanType.BUSINESS, PLANS.PASS_BUSINESS))).toBe(true);
    });

    test('matches Pass Essentials and Pass Basic, which are reported as Plus', () => {
        expect(isPassB2BPlan(plan(PlanType.PLUS, PLANS.PASS_PRO))).toBe(true);
        expect(isPassB2BPlan(plan(PlanType.PLUS, PLANS.PASS_BASIC))).toBe(true);
        expect(isPassB2BPlan(plan(PlanType.FREE, PLANS.PASS_PRO))).toBe(true);
    });

    test('matches Pass Professional by name when reported as Plus', () => {
        expect(isPassB2BPlan(plan(PlanType.PLUS, PLANS.PASS_BUSINESS))).toBe(true);
    });

    test('does not match consumer plans', () => {
        expect(isPassB2BPlan(plan(PlanType.PLUS, PLANS.PASS))).toBe(false);
        expect(isPassB2BPlan(plan(PlanType.FREE, PLANS.FREE))).toBe(false);
        expect(isPassB2BPlan(plan(PlanType.FREE, PLANS.MAIL))).toBe(false);
        expect(isPassB2BPlan(plan(PlanType.PLUS, PLANS.BUNDLE))).toBe(false);
    });

    test('does not match B2B plans without Pass', () => {
        expect(isPassB2BPlan(plan(PlanType.FREE, PLANS.MAIL_PRO))).toBe(false);
    });
});
