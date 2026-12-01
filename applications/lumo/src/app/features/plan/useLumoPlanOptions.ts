import { useMemo } from 'react';

import { useFlag } from '@proton/unleash/useFlag';

import { useLumoPlan } from '../../providers/LumoPlanProvider';
import { type LumoPlanOptions, getLumoPlanOptions } from './lumoPlanOptions';

/**
 * Which Lumo plans the purchase screens show, for the plan table (`PlanTiersModal`; entry points: sidebar Upgrade,
 * limit cards, feature gates) and the Settings "Upgrade your plan" cards. Decides what to offer only: prices come from
 * `usePreferredPlansMap`, plan names from `PLAN_NAMES`, feature lists from `getLumoTierAllFeatures`.
 *
 * With `LumoPlans2026` off, `isEnabled` is false and there are no cards: keep the upsells from before.
 *
 * @example
 * const { upgradeAction, currentPlan, planTable, recommended } = useLumoPlanOptions();
 * // upgradeAction: 'plan-cards' → Upgrade opens the cards; 'lumo-plus' → the Lumo Plus upsell from before;
 * // 'admin' → ask your admin; 'none' → "Got it".
 * planTable.map((plan) => <PlanTierCard tier={plan === 'free' ? undefined : plan} variant={...} />);
 */
export const useLumoPlanOptions = (): LumoPlanOptions => {
    const { lumoTier, offer, buyableLumoPlans, isLumoPlanLoading } = useLumoPlan();
    const isLumoPlans2026 = useFlag('LumoPlans2026');

    return useMemo(() => {
        return getLumoPlanOptions({
            isLumoPlans2026,
            isLoading: isLumoPlanLoading,
            tier: lumoTier,
            offer,
            buyablePlans: buyableLumoPlans,
        });
    }, [isLumoPlans2026, isLumoPlanLoading, lumoTier, offer, buyableLumoPlans]);
};
