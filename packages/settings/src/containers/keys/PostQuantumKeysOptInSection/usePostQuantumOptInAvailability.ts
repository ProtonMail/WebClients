import { useEffect, useState } from 'react';

import { getHasAccountKeyChangeBlockingDelegatedAccess } from '@proton/account/delegatedAccess/accountKeyChangeBlocking';
import { useUser } from '@proton/account/user/hooks';
import { useUserSettings } from '@proton/account/userSettings/hooks';
import { useApi } from '@proton/app-context/useApi';
import type { Session } from '@proton/components/containers/sessions/interface';
import useIsMounted from '@proton/hooks/useIsMounted';
import useLoading from '@proton/hooks/useLoading';
import { useDispatch } from '@proton/redux-shared-store/sharedProvider';
import { querySessions } from '@proton/shared/lib/api/auth';
import noop from '@proton/utils/noop';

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
    const [loading, withLoading] = useLoading(!hasOptedIn && isSelfAndPrivateUser);
    // Unavailable until checked, so the opt-in is never offered before the checks pass
    const [hasIncompatibleState, setHasIncompatibleState] = useState(true);

    useEffect(() => {
        if (hasOptedIn || !isSelfAndPrivateUser) {
            return;
        }
        const checkSessionsAndDelegatedAccesses = async () => {
            const [{ Sessions }, hasAccountKeyChangeBlockingDelegatedAccess] = await Promise.all([
                api<{ Sessions: Session[] }>(querySessions()),
                dispatch(getHasAccountKeyChangeBlockingDelegatedAccess()),
            ]);
            if (isMounted()) {
                // Not offered while a session runs an app that can't use post-quantum keys,
                // or while a delegated access would break when the account key changes
                setHasIncompatibleState(
                    hasAccountKeyChangeBlockingDelegatedAccess ||
                        Sessions.some(({ PgpV6Capable }) => PgpV6Capable === false)
                );
            }
        };
        void withLoading(checkSessionsAndDelegatedAccesses()).catch(noop);
    }, [hasOptedIn, isSelfAndPrivateUser]);

    return {
        loading,
        canOptIn: !hasOptedIn && isSelfAndPrivateUser && !hasIncompatibleState,
    };
};
