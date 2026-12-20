import type { LumoTier } from '@proton/lumo-plans/lumoTier';
import { EntitlementName } from '@proton/payments/core/entitlements/entitlement-names';
import { getEntitlementQuantityForMember } from '@proton/payments/core/entitlements/helpers';
import type { Entitlements } from '@proton/payments/core/entitlements/interface';

import { SCHEDULE_TIER_LIMITS, getScheduleLimit } from '../schedules/scheduleEntitlements';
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

const FREE_LIMITS: LumoLimits = {
    maxActiveSkills: SKILL_TIER_LIMITS.free.maxActiveSkills,
    skillSets: false,
    maxSchedules: SCHEDULE_TIER_LIMITS.free,
    maxProjects: FREE_PROJECT_LIMIT,
};

/** The most skills turned on at once before the Lumo 2026 plans, kept where the plans allow unlimited skills. */
const MAX_ACTIVE_SKILLS = SKILL_TIER_LIMITS.plus.maxActiveSkills;

const unlimitedSkillsAndProjects = (maxSchedules: number): LumoLimits => ({
    maxActiveSkills: MAX_ACTIVE_SKILLS,
    skillSets: true,
    maxSchedules,
    maxProjects: UNLIMITED_ENTITLEMENT_QUANTITY,
});

/**
 * Each tier's limits with the Lumo 2026 plans (pricing matrix), used for any limit missing from the `lumo-*`
 * entitlements. Skill sets have no entitlement, so they always come from here.
 */
const LUMO_2026_TIER_LIMITS: Record<LumoTier, LumoLimits> = {
    guest: FREE_LIMITS,
    free: FREE_LIMITS,
    basic: { maxActiveSkills: 5, skillSets: false, maxSchedules: 3, maxProjects: 5 },
    plus: unlimitedSkillsAndProjects(10),
    ultra: unlimitedSkillsAndProjects(50),
    business: unlimitedSkillsAndProjects(50),
    visionary: unlimitedSkillsAndProjects(50),
};

interface LumoLimitsInput {
    /** `undefined` until loaded, and when loading them failed. */
    entitlements: Entitlements | undefined;
    tier: LumoTier;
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

/** Before the Lumo 2026 plans: any Lumo seat has the Lumo Plus limits, a business seat the business ones. */
const getLegacyLimits = ({ hasLumoPlus, hasLumoB2B }: Pick<LumoLimitsInput, 'hasLumoPlus' | 'hasLumoB2B'>) => {
    const skillLimits = SKILL_TIER_LIMITS[getSkillTier({ hasLumoPlus, hasLumoB2B })];
    return {
        maxActiveSkills: skillLimits.maxActiveSkills,
        skillSets: skillLimits.skillSets,
        maxSchedules: getScheduleLimit({ hasLumoPlus, hasLumoB2B }),
        maxProjects: hasLumoPlus ? UNLIMITED_ENTITLEMENT_QUANTITY : FREE_PROJECT_LIMIT,
    };
};

/**
 * The member's limits. With `LumoPlans2026` off, the limits from before the Lumo 2026 plans. With it on, each limit comes
 * from its `lumo-*` entitlement when the member has it, and otherwise from their tier's limits: for free users, for paid
 * users until the entitlements are on Chargebee, and when the entitlements couldn't be loaded.
 */
export const getLumoLimits = ({
    entitlements,
    tier,
    hasLumoPlus,
    hasLumoB2B,
    isLumoPlans2026,
}: LumoLimitsInput): LumoLimits => {
    if (!isLumoPlans2026) {
        return getLegacyLimits({ hasLumoPlus, hasLumoB2B });
    }

    const tierLimits = LUMO_2026_TIER_LIMITS[tier];
    const fromEntitlement = (name: EntitlementName, fallback: number) => {
        const quantity = hasLumoPlus ? getEntitlementQuantityForMember(entitlements, name) : 0;
        return quantity > 0 ? quantity : fallback;
    };

    return {
        maxActiveSkills: fromEntitlement(EntitlementName.LumoMaxSkills, tierLimits.maxActiveSkills),
        skillSets: tierLimits.skillSets,
        maxSchedules: fromEntitlement(EntitlementName.LumoMaxSchedules, tierLimits.maxSchedules),
        maxProjects: fromEntitlement(EntitlementName.LumoMaxProjects, tierLimits.maxProjects),
    };
};
