import type { ReactNode } from 'react';
import { createContext, useContext } from 'react';

import type { LumoTierPlan } from '@proton/payments/core/subscription/lumo-purchase-rules';

import type { LumoOffer } from './lumoOffer';
import type { LumoTier } from './lumoTier';

/** What the plan screens need from the app that shows them. */
export interface LumoPlansContextValue {
    /** The user's Lumo tier. */
    lumoTier: LumoTier;
    /** What the user can do to get more; `undefined` while it isn't known yet. See `getLumoOffer`. */
    offer?: LumoOffer;
    /** The Lumo plans the user can buy here, lowest first; `undefined` while loading. */
    buyableLumoPlans?: LumoTierPlan[];
    /** The user's plan is loading. */
    isLoading: boolean;
    /** The native mobile apps sell plans through their stores, so the web plan cards are off there. */
    isNativeMobileApp: boolean;
    /** The checkout opened from the plan cards, with its upsell reference: for the app's telemetry. */
    onCheckoutOpened?: (upsellRef: string | undefined) => void;
    /** A payment went through, before the caller's own callbacks: for telemetry and anything the new plan unlocks. */
    onSubscribed?: (upsellRef: string | undefined) => void;
}

const LumoPlansContext = createContext<LumoPlansContextValue | null>(null);

/** Gives the plan screens (`useLumoPlanOptions`, `useLumoPlanPurchase`, `LumoPlanOptionsModal`) the user's plan. */
export const LumoPlansProvider = ({ value, children }: { value: LumoPlansContextValue; children: ReactNode }) => (
    <LumoPlansContext.Provider value={value}>{children}</LumoPlansContext.Provider>
);

export const useLumoPlansContext = (): LumoPlansContextValue => {
    const context = useContext(LumoPlansContext);
    if (!context) {
        throw new Error('useLumoPlansContext must be used within a LumoPlansProvider');
    }
    return context;
};
