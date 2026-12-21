import { createListenerMiddleware, isAnyOf } from '@reduxjs/toolkit';

import type { SshAgentService } from '@proton/pass/lib/ssh-agent/service';
import { stateDestroy } from '@proton/pass/store/actions/creators/client';
import { sharesDedupeUpdate } from '@proton/pass/store/actions/creators/share';
import { getUserAccessSuccess, setUserAccess } from '@proton/pass/store/actions/creators/user';
import { selectIsPassEssentials, selectPassPlan } from '@proton/pass/store/selectors/user';
import type { State } from '@proton/pass/store/types';
import { UserPassPlan } from '@proton/pass/types/api/plan';

const sshAgentListener = createListenerMiddleware<State>();

export const sshAgentMiddleware = sshAgentListener.middleware;

/** Registration is deferred to the SSH agent service module : the service
 * reads its keys from the store, so it cannot be imported from here without
 * creating a dependency cycle with the store setup. */
export const registerSshAgentListeners = (sshAgent: SshAgentService) => {
    /** Clear SSH keys on logout/lock etc */
    sshAgentListener.startListening({
        actionCreator: stateDestroy,
        effect: () => {
            void sshAgent.clear();
        },
    });

    /** Sync SSH keys when vault visibility changes. Toggling a vault hidden/visible
     * will update the SSH keys returned by `selectVisibleNonTrashedSshKeyItems` */
    sshAgentListener.startListening({
        actionCreator: sharesDedupeUpdate,
        effect: () => {
            void sshAgent.sync();
        },
    });

    /** Stop agent on downgrade to a plan without SSH agent */
    sshAgentListener.startListening({
        matcher: isAnyOf(getUserAccessSuccess, setUserAccess),
        effect: (_, { getState }) => {
            if (!sshAgent.enabled) return;
            const state = getState();
            const isFreePlan = selectPassPlan(state) === UserPassPlan.FREE;
            if (isFreePlan || selectIsPassEssentials(state)) void sshAgent.destroy();
        },
    });
};
