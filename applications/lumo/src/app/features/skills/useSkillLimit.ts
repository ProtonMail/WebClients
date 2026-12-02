import { useState } from 'react';

import { c } from 'ttag';

import { useNotifications } from '@proton/app-context/useNotifications';
import { useModalStateObject } from '@proton/components/components/modalTwo/useModalState';
import type { LumoTierPlan } from '@proton/payments/core/subscription/lumo-purchase-rules';

import { useLumoPlan } from '../../hooks/useLumoPlan';
import { useLumoSelector } from '../../redux/hooks';
import { useLimitUpgrade } from '../plan/useLimitUpgrade';
import { useLumoLimits } from '../plan/useLumoLimits';
import { isSkillPlugin } from './skillBundle';
import { type SkillLimitBlock, countActiveSkills, getSkillLimitBlock, getSkillWeight } from './skillEntitlements';
import type { Skill } from './types';

/** How the user can get more: buy Lumo Plus, ask their organization's admin, or nothing to buy. */
export type SkillUpgradePath = 'checkout' | 'admin' | 'none';

export type SkillLimitModalState = {
    block: SkillLimitBlock;
    maxActiveSkills: number;
    upgradePath: SkillUpgradePath;
    /** With `LumoPlans2026` on: the plan the popup sells when `upgradePath` is `checkout`. */
    upgradePlan?: LumoTierPlan;
};

export function useSkillLimit() {
    const plan = useLumoPlan();
    const { skills, status } = useLumoSelector((state) => state.skills);
    const { createNotification } = useNotifications();
    const skillLimitModal = useModalStateObject();
    const [block, setBlock] = useState<SkillLimitBlock>('limit');

    let legacyPath: SkillUpgradePath = 'none';
    if (plan.canShowLumoUpsellFree || plan.canShowLumoUpsellB2C || plan.canShowLumoUpsellB2B) {
        legacyPath = 'checkout';
    } else if (plan.canShowTalkToAdminLumoUpsell && !plan.hasLumoPlus) {
        legacyPath = 'admin';
    }
    const upgrade = useLimitUpgrade(legacyPath);
    const upgradePath = upgrade.path;

    const { limits, isLoading: isPlanLimitsLoading } = useLumoLimits();
    // With LumoPlans2026 on, the popup also needs the offer, so it never shows "Got it" before the offer is known.
    const isLimitsLoading = isPlanLimitsLoading || upgrade.isLoading;
    const skillList = Object.values(skills);
    const activeSkillCount = countActiveSkills(skillList);
    const isReady = !isLimitsLoading && status === 'ready';

    const check = (added: number, isSkillSet: boolean) => {
        if (isLimitsLoading) {
            // translator: Notification when an action is blocked while subscription details are loading.
            createNotification({ text: c('collider_2025:Info').t`Checking your plan, try again in a moment.` });
            return false;
        }
        if (status !== 'ready') {
            // translator: Notification when an action is blocked while skills status are loading.
            createNotification({ text: c('collider_2025:Info').t`Checking your skills, try again in a moment.` });
            return false;
        }
        const reason = getSkillLimitBlock(limits, activeSkillCount, added, isSkillSet);
        if (!reason) return true;
        setBlock(reason);
        skillLimitModal.openModal(true);
        return false;
    };

    return {
        /** `added` is how many skills will be turned on, counting each skill of a skill set. */
        checkCanAddSkills: (added = 1, isSkillSet = false) => check(added, isSkillSet),
        checkCanEnableSkill: (skill: Skill) => check(getSkillWeight(skill), isSkillPlugin(skill)),
        /** Turning on a skill inside a skill set that is itself off adds nothing yet. */
        checkCanEnableSubSkill: (skill: Skill) => !skill.enabled || check(1, true),
        skillLimitModal,
        skillLimitModalState: {
            block,
            maxActiveSkills: limits.maxActiveSkills,
            upgradePath,
            upgradePlan: upgrade.plan,
        } as SkillLimitModalState,
        openUpgradeModal: (reason: SkillLimitBlock = 'skill-sets') => {
            setBlock(reason);
            skillLimitModal.openModal(true);
        },
        canAddSkillSets: !isLimitsLoading && limits.skillSets,
        activeSkillCount,
        maxActiveSkills: limits.maxActiveSkills,
        isOverLimit: isReady && activeSkillCount > limits.maxActiveSkills,
        /** Skill sets left on from a plan that included them. */
        hasUnavailableSkillSets: isReady && !limits.skillSets && skillList.some((s) => s.enabled && isSkillPlugin(s)),
        upgradePath,
    };
}
