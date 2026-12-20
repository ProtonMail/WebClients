import type { ReactNode } from 'react';
import { createContext, useContext, useMemo } from 'react';

import type { TierLimits, TranslateTier } from '../lib/tiers';
import { TIER_LIMITS } from '../lib/tiers';

interface TierContextValue {
    tier: TranslateTier;
    limits: TierLimits;
}

const TierContext = createContext<TierContextValue>({ tier: 'free', limits: TIER_LIMITS.free });

/**
 * Development only: `?tier=registered`, `?tier=paid` or `?tier=api` previews the gated features without an account on that
 * plan. It changes the interface only; the backend decides what a session may do. Signed in, the upgrade buttons then
 * open the plan picker even when the account has nothing left to buy.
 */
export const getDevelopmentTierOverride = (): TranslateTier | undefined => {
    if (process.env.NODE_ENV === 'production') {
        return undefined;
    }
    const value = new URLSearchParams(window.location.search).get('tier');
    return value === 'free' || value === 'registered' || value === 'paid' || value === 'api' ? value : undefined;
};

interface Props {
    tier?: TranslateTier;
    children: ReactNode;
}

export const TierProvider = ({ tier = 'free', children }: Props) => {
    const value = useMemo(() => {
        const effectiveTier = getDevelopmentTierOverride() ?? tier;
        return { tier: effectiveTier, limits: TIER_LIMITS[effectiveTier] };
    }, [tier]);

    return <TierContext.Provider value={value}>{children}</TierContext.Provider>;
};

export const useTier = () => useContext(TierContext);
