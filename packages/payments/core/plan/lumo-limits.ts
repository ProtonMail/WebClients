import { PLANS } from '../constants';

export type LumoApiPlan = PLANS.LUMO_ULTRA | PLANS.LUMO_BUSINESS | PLANS.BUNDLE_BIZ_2025 | PLANS.VISIONARY;

export interface LumoMonthlyApiCredit {
    credits: number;
    perUser: boolean;
}

export const LUMO_MONTHLY_API_CREDIT: Record<LumoApiPlan, LumoMonthlyApiCredit> = {
    [PLANS.LUMO_ULTRA]: { credits: 50, perUser: false },
    [PLANS.LUMO_BUSINESS]: { credits: 15, perUser: true },
    [PLANS.BUNDLE_BIZ_2025]: { credits: 15, perUser: true },
    [PLANS.VISIONARY]: { credits: 15, perUser: false },
};
