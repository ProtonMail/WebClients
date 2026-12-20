import type { ReactNode } from 'react';
import { createContext, useContext } from 'react';

import { ForkType } from '@proton/shared/lib/authentication/fork/constants';
import { requestFork } from '@proton/shared/lib/authentication/fork/consume';
import { APPS } from '@proton/shared/lib/constants';

import type { PlanPair } from '../components/PlanPairModal';
import { TierProvider } from './TierProvider';

export interface AccountContextValue {
    isSignedIn: boolean;
    signIn: (options?: { thenShowPlans?: boolean }) => void;
    signUp: () => void;
    /**
     * Offers two plans: paid plans to a free account, or plans with the Lumo API to a paid one. Undefined when it isn't
     * available: signed out, or while Lumo's plan cards are off. The upgrade buttons then link to the account checkout.
     */
    openPlans?: (pair?: PlanPair) => void;
}

/**
 * Set before signing in to upgrade. Signing in reloads Translate on the page the user was on, so the wish to upgrade
 * waits in this tab's session storage.
 */
export const SHOW_PLANS_AFTER_SIGN_IN_KEY = 'translate:show-plans-after-sign-in';

/**
 * Sign-in and sign-up go through the account app, which forks the session back to Translate's `/login`. Sign-in sends
 * no fork type, as other apps do, so the account app reuses a signed-in session instead of asking for a password.
 */
export const signIn = ({ thenShowPlans = false }: { thenShowPlans?: boolean } = {}) => {
    if (thenShowPlans) {
        try {
            sessionStorage.setItem(SHOW_PLANS_AFTER_SIGN_IN_KEY, '1');
        } catch {
            // Without storage the user signs in and chooses Upgrade again.
        }
    }
    requestFork({ fromApp: APPS.PROTONTRANSLATE });
};
export const signUp = () => requestFork({ fromApp: APPS.PROTONTRANSLATE, forkType: ForkType.SIGNUP });

export const AccountContext = createContext<AccountContextValue>({
    isSignedIn: false,
    signIn,
    signUp,
});

export const GuestAccountProvider = ({ children }: { children: ReactNode }) => (
    <TierProvider tier="free">{children}</TierProvider>
);

export const useAccount = () => useContext(AccountContext);
