import { EntitlementName } from '@proton/payments/core/entitlements/entitlement-names';
import { getEntitlementQuantityForMember } from '@proton/payments/core/entitlements/helpers';
import type { Entitlements } from '@proton/payments/core/entitlements/interface';

import { getScheduleLimit } from '../schedules/scheduleEntitlements';
import { SKILL_TIER_LIMITS, getSkillTier } from '../skills/skillEntitlements';

/**
 * Chargebee has no "unlimited" value: plans that have no limit are given the largest 32-bit integer
 * (Slim-API `docs/bu/payments/plans/lumo-2026-plans.md`).
 */
export const UNLIMITED_ENTITLEMENT_QUANTITY = 2147483647;

/** Projects a user without a Lumo seat can create. */
export const FREE_PROJECT_LIMIT = 1;

export interface LumoLimits {
    /** Skills that can be turned on at once; each skill of a skill set counts. */
    maxActiveSkills: number;
    /** Whether skill sets (plugins with several skills) can be added and turned on. */
    skillSets: boolean;
    /** Saved scheduled tasks, paused tasks included. */
    maxSchedules: number;
    maxProjects: number;
}

interface LumoLimitsInput {
    /** `undefined` until loaded, and when loading them failed. */
    entitlements: Entitlements | undefined;
    hasLumoPlus: boolean;
    hasLumoB2B: boolean;
    /** The `LumoPlans2026` flag. Off: the limits from before the Lumo 2026 plans, whatever the entitlements say. */
    isLumoPlans2026: boolean;
}

/**
 * Whether the limits come from the `lumo-*` entitlements: only with `LumoPlans2026` on, and only for users with a Lumo
 * seat. Free users have no `lumo-*` entitlements, so they keep the hard-coded free limits.
 */
export const usesLumoEntitlementLimits = ({
    isLumoPlans2026,
    hasLumoPlus,
}: Pick<LumoLimitsInput, 'isLumoPlans2026' | 'hasLumoPlus'>) => {
    return isLumoPlans2026 && hasLumoPlus;
};

/**
 * The member's limits. With `LumoPlans2026` on, each one comes from its `lumo-*` entitlement when the
 * member has it. Otherwise, and for each limit the member doesn't have, it comes from the limits of their tier before
 * the Lumo 2026 plans (any Lumo seat = Lumo Plus, a business seat = business, no seat = free): with the flag off, for
 * free users, for paid users until the entitlements are on Chargebee, and when the entitlements couldn't be loaded.
 */
export const getLumoLimits = ({
    entitlements,
    hasLumoPlus,
    hasLumoB2B,
    isLumoPlans2026,
}: LumoLimitsInput): LumoLimits => {
    const useEntitlements = usesLumoEntitlementLimits({ isLumoPlans2026, hasLumoPlus });
    const tierLimits = SKILL_TIER_LIMITS[getSkillTier({ hasLumoPlus, hasLumoB2B })];

    const fromEntitlement = (name: EntitlementName, fallback: number) => {
        const quantity = useEntitlements ? getEntitlementQuantityForMember(entitlements, name) : 0;
        return quantity > 0 ? quantity : fallback;
    };

    return {
        maxActiveSkills: fromEntitlement(EntitlementName.LumoMaxSkills, tierLimits.maxActiveSkills),
        skillSets: tierLimits.skillSets,
        maxSchedules: fromEntitlement(EntitlementName.LumoMaxSchedules, getScheduleLimit({ hasLumoPlus, hasLumoB2B })),
        maxProjects: fromEntitlement(
            EntitlementName.LumoMaxProjects,
            hasLumoPlus ? UNLIMITED_ENTITLEMENT_QUANTITY : FREE_PROJECT_LIMIT
        ),
    };
};
