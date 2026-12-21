import { useEffect, useState } from 'react';

import { allSubscriptionsThunk } from '@proton/account/allSubscriptions';
import { getHasAccountKeyChangeBlockingDelegatedAccess } from '@proton/account/delegatedAccess/accountKeyChangeBlocking';
import { useUser } from '@proton/account/user/hooks';
import { useUserSettings } from '@proton/account/userSettings/hooks';
import { useApi } from '@proton/app-context/useApi';
import type { Session } from '@proton/components/containers/sessions/interface';
import useIsMounted from '@proton/hooks/useIsMounted';
import useLoading from '@proton/hooks/useLoading';
import { hasVisionary } from '@proton/payments/core/subscription/helpers';
import type { Subscription } from '@proton/payments/core/subscription/interface';
import { useDispatch } from '@proton/redux-shared-store/sharedProvider';
import { querySessions } from '@proton/shared/lib/api/auth';
import type { UserModel } from '@proton/shared/lib/interfaces/User';
import noop from '@proton/utils/noop';

// shortcut: only Visionary admins are told why a non-private account can't opt in, drop it once organizations can opt in
export const getIsNonPrivateVisionaryAdmin = (user: UserModel, subscriptions: Subscription[]) =>
    user.isAdmin && !user.isPrivate && subscriptions.some(hasVisionary);

/**
 * Whether the user can start the post-quantum opt-in.
 * Shared by every entry point (the Settings section, the Mail spotlight), so they offer it alike.
 * It sends the sessions and delegated access requests: only mount it where the opt-in may be offered.
 */
export const usePostQuantumOptInAvailability = () => {
    const isMounted = useIsMounted();
    const api = useApi();
    const dispatch = useDispatch();
    const [user] = useUser();
    const [userSettings] = useUserSettings();
    const hasOptedIn = !!userSettings?.Flags?.SupportPgpV6Keys;
    const isSelfAndPrivateUser = user.isSelf && user.isPrivate;
    const isSelfAndNonPrivateAdmin = user.isSelf && !user.isPrivate && user.isAdmin;
    const [loading, withLoading] = useLoading(!hasOptedIn && (isSelfAndPrivateUser || isSelfAndNonPrivateAdmin));
    // 'unknown' until checked, so the opt-in is never offered before the checks pass
    const [incompatibilityReason, setIncompatibilityReason] = useState<
        'unknown' | 'delegatedAccess' | 'outdatedSession' | 'nonPrivateVisionaryAdmin' | null
    >('unknown');

    useEffect(() => {
        if (hasOptedIn) {
            return;
        }
        if (isSelfAndNonPrivateAdmin) {
            const checkVisionary = async () => {
                const subscriptions = await dispatch(allSubscriptionsThunk());
                if (isMounted() && getIsNonPrivateVisionaryAdmin(user, subscriptions)) {
                    setIncompatibilityReason('nonPrivateVisionaryAdmin');
                }
            };
            void withLoading(checkVisionary()).catch(noop);
            return;
        }
        if (!isSelfAndPrivateUser) {
            return;
        }
        const checkSessionsAndDelegatedAccesses = async () => {
            const [{ Sessions }, hasAccountKeyChangeBlockingDelegatedAccess] = await Promise.all([
                api<{ Sessions: Session[] }>(querySessions()),
                dispatch(getHasAccountKeyChangeBlockingDelegatedAccess()),
            ]);
            if (!isMounted()) {
                return;
            }
            // Not offered while a session runs an app that can't use post-quantum keys,
            // or while a delegated access would break when the account key changes
            if (hasAccountKeyChangeBlockingDelegatedAccess) {
                setIncompatibilityReason('delegatedAccess');
            } else if (Sessions.some(({ PgpV6Capable }) => PgpV6Capable === false)) {
                setIncompatibilityReason('outdatedSession');
            } else {
                setIncompatibilityReason(null);
            }
        };
        void withLoading(checkSessionsAndDelegatedAccesses()).catch(noop);
    }, [hasOptedIn, isSelfAndPrivateUser, isSelfAndNonPrivateAdmin]);

    return {
        loading,
        canOptIn: !hasOptedIn && isSelfAndPrivateUser && incompatibilityReason === null,
        incompatibilityReason,
    };
};
