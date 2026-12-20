import { useMemo } from 'react';

import { PLAN_NAMES } from '@proton/payments/core/constants';
import { useFlag } from '@proton/unleash/useFlag';

import { useLumoPlansContext } from './LumoPlansContext';
import { type LumoPlanOptions, getLumoPlanOptions } from './lumoPlanOptions';

interface LumoPlanOptionsOnWeb extends LumoPlanOptions {
    /** The Lumo 2026 plans are on and sold here: on the web, not in the native mobile apps. */
    isWebPurchaseEnabled: boolean;
    /** Upgrade buttons open the Lumo 2026 plan cards: `upgradeAction` is `plan-cards`, outside the native mobile apps. */
    showPlanCards: boolean;
    /** The plan the upgrade copy names, such as "Upgrade to Lumo Plus". Set only when `showPlanCards` is true. */
    upgradePlanName?: string;
}

/**
 * Which Lumo plans the purchase screens show, for the plan table (`PlanTiersModal`; entry points: sidebar Upgrade,
 * limit cards, feature gates) and the Settings "Upgrade your plan" cards. Decides what to offer only: prices come from
 * `usePreferredPlansMap`, plan names from `PLAN_NAMES`, feature lists from `getLumoTierAllFeatures`.
 *
 * With `LumoPlans2026` off, `isEnabled` is false and there are no cards: keep the upsells from before.
 *
 * @example
 * const { showPlanCards, upgradePlanName, currentPlan, planTable, recommended } = useLumoPlanOptions();
 * // upgradeAction: 'plan-cards' → Upgrade opens the cards; 'lumo-plus' → the Lumo Plus upsell from before;
 * // 'admin' → ask your admin; 'none' → "Got it".
 * planTable.map((plan) => <PlanTierCard tier={plan === 'free' ? undefined : plan} variant={...} />);
 */
export const useLumoPlanOptions = (): LumoPlanOptionsOnWeb => {
    const {
        lumoTier,
        offer,
        buyableLumoPlans,
        isLoading: isLumoPlanLoading,
        isNativeMobileApp,
    } = useLumoPlansContext();
    const isLumoPlans2026 = useFlag('LumoPlans2026');

    return useMemo(() => {
        const options = getLumoPlanOptions({
            isLumoPlans2026,
            isLoading: isLumoPlanLoading,
            tier: lumoTier,
            offer,
            buyablePlans: buyableLumoPlans,
        });
        // The native apps sell plans through their stores.
        const isWebPurchaseEnabled = options.isEnabled && !isNativeMobileApp;
        const showPlanCards = isWebPurchaseEnabled && options.upgradeAction === 'plan-cards';
        const upgradePlanName = showPlanCards && offer?.kind === 'checkout' ? PLAN_NAMES[offer.plan] : undefined;
        return { ...options, isWebPurchaseEnabled, showPlanCards, upgradePlanName };
    }, [isLumoPlans2026, isLumoPlanLoading, lumoTier, offer, buyableLumoPlans, isNativeMobileApp]);
};
