import type { ReactNode } from 'react';
import { createContext, useContext, useMemo } from 'react';

import { useOrganization } from '@proton/account/organization/hooks';
import { useSubscription } from '@proton/account/subscription/hooks';
import { useUser } from '@proton/account/user/hooks';
import { PLANS } from '@proton/payments/core/constants';
import { hasBundleBiz2025, hasVisionary } from '@proton/payments/core/subscription/helpers';
import type { LumoTierPlan } from '@proton/payments/core/subscription/lumo-purchase-rules';
import { toSubscriptionList } from '@proton/payments/core/subscription/multi-subscription-context';
import { isOrganization, isOrganizationB2B } from '@proton/shared/lib/organization/helper';
import { canPay, isAdmin, isDelinquent, isFree, isMember, isPaid } from '@proton/shared/lib/user/helpers';
import { useFlag } from '@proton/unleash/useFlag';

import { type LumoOffer, getBuyableLumoPlans, getLumoOffer } from '../features/plan/lumoOffer';
import { type LumoTier, getLumoTier, getTierUpgrades } from '../features/plan/lumoTier';
import { useLumoEntitlementCatalog } from '../features/plan/useLumoEntitlementCatalog';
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
    const [user, isUserLoading] = useUser();
    const [subscription, isSubscriptionLoading] = useSubscription();
    const [organization, isOrganizationLoading] = useOrganization();
    const isLumoPlans2026 = useFlag('LumoPlans2026');
    const lumoMultiSubscriptions = useFlag('LumoMultiSubscriptions');
    // The multi-subscription purchase rules need the entitlement catalog, and only subscribers need those rules.
    const needsEntitlementCatalog = lumoMultiSubscriptions && toSubscriptionList(subscription).length > 0;
    const { entitlementCatalog, isLoading: isCatalogLoading } = useLumoEntitlementCatalog(needsEntitlementCatalog);

    const isLoading = isUserLoading || isSubscriptionLoading || isOrganizationLoading;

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
        if (isLoading || !user || !subscription) {
            return loadingDefaults;
        }
        // Calculate subscription details
        const hasLumoSeat = user.NumLumo > 0;
        const isVisionary = hasVisionary(subscription);
        const hasLumoPlus = hasLumoSeat || isVisionary; //could be redundant since only admins of visionary plans get subcription response
        const hasOrganization = organization ? isOrganization(organization) : false;
        // const userCanPay = canPay(user) && !isDelinquent(user) && !isManagedExternally(subscription);
        const userCanPay = canPay(user) && !isDelinquent(user);

        const isOrgB2B = organization ? isOrganizationB2B(organization) : false;

        // used to show Lumo for Business logos and messages
        const hasLumoB2B = isOrgB2B && hasLumoSeat;

        const lumoUserType = getUserType(false, hasLumoSeat, isVisionary);

        // Calculate upsell eligibility
        const showLumoUpsellFree = !hasLumoPlus && isFree(user) && userCanPay;

        const showLumoUpsellB2C = !hasLumoPlus && !hasOrganization && isPaid(user) && userCanPay;
        // bundlebiz2025 has all the lumo plus features included, so we don't need to show the upsell
        const showLumoUpsellB2B = !hasLumoPlus && hasOrganization && userCanPay && !hasBundleBiz2025(subscription);
        const showTalkToAdminLumoUpsell = hasOrganization && isMember(user);
        const hasLumoAndCanManageSubscription = hasLumoPlus && canPay(user);
        const isOrgAdmin = hasOrganization && isAdmin(user);
        const userIsMember = isMember(user);

        // Show "For Business" link unless user has a business organization plan with lumo seat included
        const hasB2BPlanWithLumoSeatIncluded =
            organization?.PlanName === PLANS.LUMO_BUSINESS || organization?.PlanName === PLANS.BUNDLE_BIZ_2025;
        const showForBusinessLink = !hasB2BPlanWithLumoSeatIncluded;

        const subscriptions = toSubscriptionList(subscription);
        const lumoTier = getLumoTier({ isGuest: false, hasLumoSeat, hasLumoB2B, isVisionary, subscriptions });
        // While the catalog loads, what the user can buy isn't known yet. If it fails to load, the
        // single-subscription rules apply.
        const isOfferLoading = needsEntitlementCatalog && isCatalogLoading;
        const buyableLumoPlans = isOfferLoading
            ? undefined
            : getBuyableLumoPlans({
                  isLumoPlans2026,
                  isNativeMobileApp: isNativeMobileApp(),
                  tierUpgrades: getTierUpgrades({ subscriptions, lumoMultiSubscriptions, entitlementCatalog }),
              });
        const offer = buyableLumoPlans
            ? getLumoOffer({
                  tier: lumoTier,
                  canBuyLumoSeat: showLumoUpsellFree || showLumoUpsellB2C || showLumoUpsellB2B,
                  canAskAdminForSeat: showTalkToAdminLumoUpsell && !hasLumoPlus,
                  canPay: userCanPay,
                  buyablePlans: buyableLumoPlans,
              })
            : undefined;

        return {
            // Basic user classification
            lumoUserType,
            isGuest: false,
            isLumoFree: lumoUserType === LUMO_USER_TYPE.FREE,
            isLumoPaid: lumoUserType === LUMO_USER_TYPE.PAID,

            // Subscription details
            hasLumoSeat,
            isVisionary,
            hasLumoPlus,
            hasOrganization,
            lumoTier,

            // Upsell eligibility
            canShowLumoUpsellFree: showLumoUpsellFree,
            canShowLumoUpsellB2C: showLumoUpsellB2C,
            canShowLumoUpsellB2B: showLumoUpsellB2B,
            canShowTalkToAdminLumoUpsell: showTalkToAdminLumoUpsell,
            offer,
            buyableLumoPlans,

            // Management capabilities
            hasLumoAndCanManageSubscription,
            isOrgAdmin,

            // Loading state
            isLumoPlanLoading: false, // Not loading when we have all data

            //B2B
            hasLumoB2B,
            userIsMember,
            showForBusinessLink,
        };
    }, [
        user,
        subscription,
        organization,
        isLoading,
        loadingDefaults,
        isLumoPlans2026,
        lumoMultiSubscriptions,
        needsEntitlementCatalog,
        isCatalogLoading,
        entitlementCatalog,
    ]); // Only recalculate when these change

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
