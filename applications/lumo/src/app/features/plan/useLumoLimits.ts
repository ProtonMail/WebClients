import { useEffect, useMemo } from 'react';

import { entitlementsThunk, selectEntitlements } from '@proton/account/entitlements';
import { useFlag } from '@proton/unleash/useFlag';
import noop from '@proton/utils/noop';

import { useLumoPlan } from '../../providers/LumoPlanProvider';
import { useLumoDispatch, useLumoSelector } from '../../redux/hooks';
import { type LumoLimits, getLumoLimits, usesLumoEntitlementLimits } from './lumoLimits';

/**
 * The member's skill, schedule and project limits.
 *
 * With `LumoPlans2026` on, loads and reads the `lumo-*` entitlements for users with a Lumo seat (free users have none),
 * and never throws: when they can't be loaded, the limits of the member's tier apply (see {@link getLumoLimits}). `isLoading`
 * stays true until the plan and, when the limits depend on them, the entitlements are known, so a limit is never
 * enforced from a guess. With the flag off nothing waits for the entitlements.
 */
export const useLumoLimits = (): { limits: LumoLimits; isLoading: boolean } => {
    const { lumoTier, hasLumoPlus, hasLumoB2B, isGuest, isLumoPlanLoading } = useLumoPlan();
    const isLumoPlans2026 = useFlag('LumoPlans2026');
    const dispatch = useLumoDispatch();
    const { value: entitlements, error } = useLumoSelector(selectEntitlements);
    const usesEntitlements = !isGuest && usesLumoEntitlementLimits({ isLumoPlans2026, hasLumoPlus });

    // Loaded here rather than in LumoPlanProvider, only once a limit is read; concurrent loads share one request.
    // Not persisted, and they don't hold back the plan. A failed load leaves the limits of the user's tier.
    useEffect(() => {
        if (usesEntitlements) {
            dispatch(entitlementsThunk()).catch(noop);
        }
    }, [dispatch, usesEntitlements]);

    const limits = useMemo(() => {
        return getLumoLimits({ entitlements, tier: lumoTier, hasLumoPlus, hasLumoB2B, isLumoPlans2026 });
    }, [entitlements, lumoTier, hasLumoPlus, hasLumoB2B, isLumoPlans2026]);

    const isEntitlementsLoading = usesEntitlements && entitlements === undefined && error === undefined;

    return { limits, isLoading: isLumoPlanLoading || isEntitlementsLoading };
};
