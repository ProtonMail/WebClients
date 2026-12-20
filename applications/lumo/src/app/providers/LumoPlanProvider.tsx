import type { ReactNode } from 'react';
import { createContext, useContext, useMemo } from 'react';

import type { LumoOffer } from '@proton/lumo-plans/lumoOffer';
import type { LumoTier } from '@proton/lumo-plans/lumoTier';
import { useLumoPlanState } from '@proton/lumo-plans/useLumoPlanState';
import type { LumoTierPlan } from '@proton/payments/core/subscription/lumo-purchase-rules';

import { LUMO_USER_TYPE } from '../types';
import { isNativeMobileApp } from '../util/userAgent';
import { useIsGuest } from './IsGuestProvider';

const getUserType = (isGuest: boolean, hasLumoSeat: boolean, isVisionary: boolean): LUMO_USER_TYPE => {
    if (isGuest) {
        return LUMO_USER_TYPE.GUEST;
    }
    return hasLumoSeat || isVisionary ? LUMO_USER_TYPE.PAID : LUMO_USER_TYPE.FREE;
};

export interface LumoPlanData {
    // Basic user classification (from LumoCommonProvider)
    lumoUserType: LUMO_USER_TYPE;
    isGuest: boolean;
    isLumoFree: boolean;
    isLumoPaid: boolean;

    // Subscription details
    hasLumoSeat: boolean;
    isVisionary: boolean;
    hasLumoPlus: boolean;
    hasOrganization: boolean;
    /** For the plan tag and upsells. Limits don't come from the tier. */
    lumoTier: LumoTier;

    // Upsell eligibility
    canShowLumoUpsellFree: boolean;
    canShowLumoUpsellB2C: boolean;
    canShowLumoUpsellB2B: boolean;
    canShowTalkToAdminLumoUpsell: boolean;
    /**
     * What the user can do to get more: buy a plan, ask their admin, or nothing (`getLumoOffer`). `undefined` while the
     * plan (or, for subscribers with `LumoMultiSubscriptions` on, the entitlement catalog) loads, so upsells don't
     * show "Got it" before the real offer is known.
     */
    offer?: LumoOffer;
    /** The Lumo plans the user can buy here, lowest first; `undefined` while loading. See `useLumoPlanOptions`. */
    buyableLumoPlans?: LumoTierPlan[];

    // Management capabilities
    hasLumoAndCanManageSubscription: boolean;
    isOrgAdmin: boolean;

    // Loading state
    isLumoPlanLoading: boolean;

    // B2B
    hasLumoB2B: boolean;
    userIsMember: boolean;
    showForBusinessLink: boolean;
}

const LumoPlanContext = createContext<LumoPlanData | null>(null);

// Guest-only provider - no API calls, just default values
const GuestLumoPlanProvider = ({ children }: { children: ReactNode }) => {
    const guestDefaults: LumoPlanData = {
        // Basic user classification
        lumoUserType: LUMO_USER_TYPE.GUEST,
        isGuest: true,
        isLumoFree: false,
        isLumoPaid: false,

        // Subscription details
        hasLumoSeat: false,
        isVisionary: false,
        hasLumoPlus: false,
        hasOrganization: false,
        lumoTier: 'guest',

        // Upsell eligibility
        canShowLumoUpsellFree: false,
        canShowLumoUpsellB2C: false,
        canShowLumoUpsellB2B: false,
        canShowTalkToAdminLumoUpsell: false,
        offer: { kind: 'none' },
        buyableLumoPlans: [],

        // Management capabilities
        hasLumoAndCanManageSubscription: false,
        isOrgAdmin: false,

        // Loading state
        isLumoPlanLoading: false,
        hasLumoB2B: false,
        userIsMember: false,
        showForBusinessLink: true, //always show for guest users
    };

    return <LumoPlanContext.Provider value={guestDefaults}>{children}</LumoPlanContext.Provider>;
};

const AuthenticatedLumoPlanProvider = ({ children }: { children: ReactNode }) => {
    const { user, state } = useLumoPlanState({ isNativeMobileApp: isNativeMobileApp() });

    // ✅ ALWAYS call both useMemo hooks unconditionally (Rules of Hooks)
    // Memoize loading defaults to prevent new object creation on Suspense re-renders
    const loadingDefaults = useMemo(
        (): LumoPlanData => ({
            // Basic user classification
            lumoUserType: LUMO_USER_TYPE.FREE, // Default assumption
            isGuest: false,
            isLumoFree: true,
            isLumoPaid: false,

            // Subscription details - return early values when possible
            hasLumoSeat: user?.NumLumo ? user.NumLumo > 0 : false,
            isVisionary: false,
            hasLumoPlus: user?.NumLumo ? user.NumLumo > 0 : false,
            hasOrganization: false,
            lumoTier: 'free',

            // Upsell eligibility
            canShowLumoUpsellFree: false,
            canShowLumoUpsellB2C: false,
            canShowLumoUpsellB2B: false,
            canShowTalkToAdminLumoUpsell: false,
            offer: undefined,

            // Management capabilities
            hasLumoAndCanManageSubscription: false,
            isOrgAdmin: false,

            // Loading state
            isLumoPlanLoading: true,
            hasLumoB2B: false,
            userIsMember: false,
            showForBusinessLink: false,
        }),
        [user] // Only recreate if user changes
    );

    // Memoize the fully computed value to prevent recalculations during Suspense re-renders
    // This ensures the value object has a stable reference when dependencies don't change
    const value = useMemo((): LumoPlanData => {
        // If still loading or missing data, return loading defaults
        if (!state) {
            return loadingDefaults;
        }
        const lumoUserType = getUserType(false, state.hasLumoSeat, state.isVisionary);
        return {
            // Basic user classification
            lumoUserType,
            isGuest: false,
            isLumoFree: lumoUserType === LUMO_USER_TYPE.FREE,
            isLumoPaid: lumoUserType === LUMO_USER_TYPE.PAID,
            ...state,
            // Loading state
            isLumoPlanLoading: false, // Not loading when we have all data
        };
    }, [state, loadingDefaults]); // Only recalculate when these change

    // Use the memoized value (which handles both loading and loaded states)
    return <LumoPlanContext.Provider value={value}>{children}</LumoPlanContext.Provider>;
};

// Main provider that decides which sub-provider to use
export const LumoPlanProvider = ({ children }: { children: ReactNode }) => {
    const isGuest = useIsGuest();

    if (isGuest) {
        return <GuestLumoPlanProvider>{children}</GuestLumoPlanProvider>;
    }

    return <AuthenticatedLumoPlanProvider>{children}</AuthenticatedLumoPlanProvider>;
};

export const useLumoPlan = (): LumoPlanData => {
    const context = useContext(LumoPlanContext);
    if (!context) {
        throw new Error('useLumoPlan must be used within a LumoPlanProvider');
    }
    return context;
};

// Convenience hooks for specific use cases
export const useLumoUserType = () => {
    const { lumoUserType, isGuest, isLumoFree, isLumoPaid } = useLumoPlan();
    return { lumoUserType, isGuest, isLumoFree, isLumoPaid };
};
