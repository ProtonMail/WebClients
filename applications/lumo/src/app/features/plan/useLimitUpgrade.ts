import type { LumoTierPlan } from '@proton/payments/core/subscription/lumo-purchase-rules';
import { useFlag } from '@proton/unleash/useFlag';

import { useLumoPlan } from '../../providers/LumoPlanProvider';
import { type LimitUpgradePath, getLimitUpgradePath } from './lumoLimitUpsell';

export interface LimitUpgrade {
    /** `LumoPlans2026`: the limit popups follow the offer and show the Lumo 2026 popups. */
    isLumoPlans2026: boolean;
    path: LimitUpgradePath;
    /** The plan to sell when `path` is `checkout` and the flag is on. */
    plan?: LumoTierPlan;
    /** The flag is on and the offer isn't known yet. */
    isLoading: boolean;
}

/**
 * How a limit popup lets the user get more. With `LumoPlans2026` on it follows the offer (`getLumoOffer`); with the flag
 * off, the popup keeps `legacyPath`, the path it had before the Lumo 2026 plans.
 */
export const useLimitUpgrade = (legacyPath: LimitUpgradePath): LimitUpgrade => {
    const isLumoPlans2026 = useFlag('LumoPlans2026');
    const { offer } = useLumoPlan();

    if (!isLumoPlans2026) {
        return { isLumoPlans2026, path: legacyPath, isLoading: false };
    }
    if (!offer) {
        return { isLumoPlans2026, path: 'none', isLoading: true };
    }
    return {
        isLumoPlans2026,
        path: getLimitUpgradePath(offer),
        plan: offer.kind === 'checkout' ? offer.plan : undefined,
        isLoading: false,
    };
};
