import { PLANS } from '@proton/payments/core/constants';
import type { EntitlementCatalog } from '@proton/payments/core/entitlements/interface';
import type { FreeSubscription } from '@proton/payments/core/interface';
import { hasBundleBiz2025, hasVisionary } from '@proton/payments/core/subscription/helpers';
import type { Subscription } from '@proton/payments/core/subscription/interface';
import type { LumoTierPlan } from '@proton/payments/core/subscription/lumo-purchase-rules';
import { toSubscriptionList } from '@proton/payments/core/subscription/multi-subscription-context';
import type { Organization } from '@proton/shared/lib/interfaces/Organization';
import type { User } from '@proton/shared/lib/interfaces/User';
import { isOrganization, isOrganizationB2B } from '@proton/shared/lib/organization/helper';
import { canPay, isAdmin, isDelinquent, isFree, isMember, isPaid } from '@proton/shared/lib/user/helpers';

import { type LumoOffer, getBuyableLumoPlans, getLumoOffer } from './lumoOffer';
import { type LumoTier, getLumoTier, getTierUpgrades } from './lumoTier';

/** A signed-in user's Lumo plan: what they have, and what they can buy or ask for. */
const getHasLumoOrganization = (organization: Organization | undefined) =>
    organization ? isOrganization(organization) : false;

/**
 * Whether the user administers an organization, so Lumo shows them its usage and settings. Also used by the API usage
 * pages of account settings, so both show the same scope.
 */
export const getIsLumoOrganizationAdmin = (user: User, organization: Organization | undefined) =>
    getHasLumoOrganization(organization) && isAdmin(user);

export interface LumoPlanState {
    hasLumoSeat: boolean;
    isVisionary: boolean;
    hasLumoPlus: boolean;
    hasOrganization: boolean;
    /** For the plan tag and upsells. Limits don't come from the tier. */
    lumoTier: LumoTier;

    canShowLumoUpsellFree: boolean;
    canShowLumoUpsellB2C: boolean;
    canShowLumoUpsellB2B: boolean;
    canShowTalkToAdminLumoUpsell: boolean;
    /**
     * What the user can do to get more: buy a plan, ask their admin, or nothing (`getLumoOffer`). `undefined` while the
     * entitlement catalog loads, so upsells don't show "Got it" before the real offer is known.
     */
    offer?: LumoOffer;
    /** The Lumo plans the user can buy here, lowest first; `undefined` while loading. See `useLumoPlanOptions`. */
    buyableLumoPlans?: LumoTierPlan[];

    hasLumoAndCanManageSubscription: boolean;
    isOrgAdmin: boolean;

    hasLumoB2B: boolean;
    userIsMember: boolean;
    showForBusinessLink: boolean;
}

export interface LumoPlanStateInput {
    user: User;
    subscription: Subscription | FreeSubscription | undefined;
    organization: Organization | undefined;
    isLumoPlans2026: boolean;
    lumoMultiSubscriptions: boolean;
    entitlementCatalog: EntitlementCatalog | undefined;
    /** The entitlement catalog is needed and still loading: what the user can buy isn't known yet. */
    isOfferLoading: boolean;
    /** The native mobile apps sell plans through their stores. */
    isNativeMobileApp: boolean;
}

export const getLumoPlanState = ({
    user,
    subscription,
    organization,
    isLumoPlans2026,
    lumoMultiSubscriptions,
    entitlementCatalog,
    isOfferLoading,
    isNativeMobileApp,
}: LumoPlanStateInput): LumoPlanState => {
    const hasLumoSeat = user.NumLumo > 0;
    const subscriptions = toSubscriptionList(subscription);
    // Visionary can be any of the user's subscriptions.
    const isVisionary = subscriptions.some(hasVisionary);
    const hasLumoPlus = hasLumoSeat || isVisionary; //could be redundant since only admins of visionary plans get subcription response
    const hasOrganization = getHasLumoOrganization(organization);
    // const userCanPay = canPay(user) && !isDelinquent(user) && !isManagedExternally(subscription);
    const userCanPay = canPay(user) && !isDelinquent(user);

    const isOrgB2B = organization ? isOrganizationB2B(organization) : false;

    // used to show Lumo for Business logos and messages
    const hasLumoB2B = isOrgB2B && hasLumoSeat;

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

    const lumoTier = getLumoTier({ isGuest: false, hasLumoSeat, hasLumoB2B, isVisionary, subscriptions });
    // While the catalog loads, what the user can buy isn't known yet. If it fails to load, the
    // single-subscription rules apply.
    const buyableLumoPlans = isOfferLoading
        ? undefined
        : getBuyableLumoPlans({
              isLumoPlans2026,
              isNativeMobileApp,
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
        hasLumoSeat,
        isVisionary,
        hasLumoPlus,
        hasOrganization,
        lumoTier,
        canShowLumoUpsellFree: showLumoUpsellFree,
        canShowLumoUpsellB2C: showLumoUpsellB2C,
        canShowLumoUpsellB2B: showLumoUpsellB2B,
        canShowTalkToAdminLumoUpsell: showTalkToAdminLumoUpsell,
        offer,
        buyableLumoPlans,
        hasLumoAndCanManageSubscription,
        isOrgAdmin,
        hasLumoB2B,
        userIsMember,
        showForBusinessLink,
    };
};
