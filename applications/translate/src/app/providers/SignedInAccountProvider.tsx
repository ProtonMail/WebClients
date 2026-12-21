/** Loaded only for a signed-in session, with what it needs: the shared checkout and Lumo's plans. */
import type { ReactNode } from 'react';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { useEntitlementChecksForOrgAndUser } from '@proton/account/entitlementCatalog/hooks';
import { useUser } from '@proton/account/user/hooks';
import useModalState from '@proton/components/components/modalTwo/useModalState';
import { LumoPlansProvider } from '@proton/lumo-plans/LumoPlansContext';
import { useLumoPlanOptions } from '@proton/lumo-plans/useLumoPlanOptions';
import { useLumoPlanState } from '@proton/lumo-plans/useLumoPlanState';
import SubscriptionModalProvider from '@proton/payments-ui/containers/payments/subscription/SubscriptionModalProvider';
import { APPS } from '@proton/shared/lib/constants';
import type { UserModel } from '@proton/shared/lib/interfaces/User';
import { hasPaidPass, isPaid } from '@proton/shared/lib/user/helpers';

import { PlanPairModal } from '../components/PlanPairModal';
import type { PlanPair } from '../lib/planPairs';
import type { TranslateTier } from '../lib/tiers';
import type { AccountContextValue } from './AccountProvider';
import { AccountContext, SHOW_PLANS_AFTER_SIGN_IN_KEY, signIn, signUp } from './AccountProvider';
import { TierProvider, getDevelopmentTierOverride } from './TierProvider';

const takeShowPlansAfterSignIn = () => {
    try {
        const value = sessionStorage.getItem(SHOW_PLANS_AFTER_SIGN_IN_KEY);
        sessionStorage.removeItem(SHOW_PLANS_AFTER_SIGN_IN_KEY);
        return value === '1';
    } catch {
        return false;
    }
};

/**
 * Lumo API access, as Lumo's API page reads it, makes API, whose translations draw on the API credits. Any other paid
 * Proton plan makes Paid, Pass bought for life or through SimpleLogin included: neither is a subscription, so `isPaid`
 * alone misses them. Until the entitlements are loaded, an account with API access counts as Paid.
 */
const getTier = (user: UserModel | undefined, hasLumoApi: boolean): TranslateTier => {
    if (hasLumoApi) {
        return 'api';
    }
    return user && (isPaid(user) || hasPaidPass(user)) ? 'paid' : 'registered';
};

/** Translate is web only, so plans are always sold here. */
const TranslatePlansProvider = ({ children }: { children: ReactNode }) => {
    const { state } = useLumoPlanState({ isNativeMobileApp: false });
    const value = useMemo(
        () => ({
            lumoTier: state?.lumoTier ?? 'free',
            offer: state?.offer,
            buyableLumoPlans: state?.buyableLumoPlans,
            isLoading: !state,
            isNativeMobileApp: false,
        }),
        [state]
    );
    return <LumoPlansProvider value={value}>{children}</LumoPlansProvider>;
};

const SignedInAccount = ({ children }: { children: ReactNode }) => {
    const [user] = useUser();
    const { showPlanCards, isLoading: isPlanOptionsLoading } = useLumoPlanOptions();
    const [plansModalProps, setPlansModalOpen, renderPlansModal] = useModalState();
    const [entitlements] = useEntitlementChecksForOrgAndUser();
    const tier = getTier(user, entitlements.hasLumoApi);

    const [planPair, setPlanPair] = useState<PlanPair>('paid');
    const openPlans = useCallback(
        (pair: PlanPair = 'paid') => {
            setPlanPair(pair);
            setPlansModalOpen(true);
        },
        [setPlansModalOpen]
    );

    // Back from signing in to upgrade: the paid plans, unless the account already has one.
    useEffect(() => {
        if (!isPlanOptionsLoading && takeShowPlansAfterSignIn() && showPlanCards && tier === 'registered') {
            openPlans();
        }
    }, [isPlanOptionsLoading, showPlanCards, tier, openPlans]);

    const value = useMemo(
        (): AccountContextValue => ({
            isSignedIn: true,
            signIn,
            signUp,
            openPlans: showPlanCards || getDevelopmentTierOverride() ? openPlans : undefined,
        }),
        [showPlanCards, openPlans]
    );

    return (
        <AccountContext.Provider value={value}>
            <TierProvider tier={tier}>{children}</TierProvider>
            {/* The tier follows the user's plan and entitlements, which the event loop updates after the payment. */}
            {renderPlansModal && <PlanPairModal modalProps={plansModalProps} pair={planPair} />}
        </AccountContext.Provider>
    );
};

export const SignedInAccountProvider = ({ children }: { children: ReactNode }) => (
    <SubscriptionModalProvider app={APPS.PROTONTRANSLATE}>
        <TranslatePlansProvider>
            <SignedInAccount>{children}</SignedInAccount>
        </TranslatePlansProvider>
    </SubscriptionModalProvider>
);
