import { c } from 'ttag';

import { useNotifications } from '@proton/app-context/useNotifications';
import { useModalStateObject } from '@proton/components/components/modalTwo/useModalState';
import type { LumoTierPlan } from '@proton/payments/core/subscription/lumo-purchase-rules';

import { useLumoPlan } from '../../hooks/useLumoPlan';
import { useLumoSelector } from '../../redux/hooks';
import { selectSchedules } from '../../redux/selectors';
import { useLimitUpgrade } from '../plan/useLimitUpgrade';
import { useLumoLimits } from '../plan/useLumoLimits';

export type ScheduleLimitModalState = {
    scheduleLimit: number;
    upgradePath: 'checkout' | 'admin' | 'none';
    /** With `LumoPlans2026` on: the plan the popup sells when `upgradePath` is `checkout`. */
    upgradePlan?: LumoTierPlan;
};

export function useScheduleLimit() {
    const plan = useLumoPlan();
    const {
        limits: { maxSchedules: scheduleLimit },
        isLoading: isPlanLimitsLoading,
    } = useLumoLimits();
    const schedules = useLumoSelector(selectSchedules);
    const { createNotification } = useNotifications();
    const scheduleLimitModal = useModalStateObject();

    const scheduleCount = Object.keys(schedules).length;

    let legacyPath: ScheduleLimitModalState['upgradePath'] = 'none';
    if (plan.canShowLumoUpsellFree || plan.canShowLumoUpsellB2C || plan.canShowLumoUpsellB2B) {
        legacyPath = 'checkout';
    } else if (plan.canShowTalkToAdminLumoUpsell && !plan.hasLumoPlus) {
        legacyPath = 'admin';
    }
    const upgrade = useLimitUpgrade(legacyPath);
    const upgradePath = upgrade.path;
    // With LumoPlans2026 on, the popup also needs the offer, so it never shows "Got it" before the offer is known.
    const isLimitsLoading = isPlanLimitsLoading || upgrade.isLoading;

    const canCreateSchedule = !isLimitsLoading && scheduleCount < scheduleLimit;

    const checkCanCreateSchedule = () => {
        if (canCreateSchedule) return true;

        if (isLimitsLoading) {
            // translator: Notification when creating or saving a new scheduled task is blocked while subscription details are loading.
            const message = c('collider_2025:Info').t`Checking your plan, try again in a moment.`;
            createNotification({ text: message });
            return false;
        }

        scheduleLimitModal.openModal(true);
        return false;
    };

    return {
        checkCanCreateSchedule,
        scheduleLimitModal,
        scheduleLimitModalState: {
            scheduleLimit,
            upgradePath,
            upgradePlan: upgrade.plan,
        } satisfies ScheduleLimitModalState,
    };
}
