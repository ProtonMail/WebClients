import { store } from 'proton-pass-web/app/Store/store';

import { AppStateManager } from '@proton/pass/components/Core/AppStateManager';
import { authStore } from '@proton/pass/lib/auth/store';
import type { B2BEventDispatcher } from '@proton/pass/lib/b2b/b2b.dispatcher';
import { createB2BEventDispatcher } from '@proton/pass/lib/b2b/b2b.dispatcher';
import { clientBooted } from '@proton/pass/lib/client';
import { isBusinessPlan } from '@proton/pass/lib/organization/helpers';
import { selectPassPlan } from '@proton/pass/store/selectors/user';
import { createTimeoutAlarm } from '@proton/pass/utils/time/alarm';

export const B2BEvents = (() => {
    const service: B2BEventDispatcher = createB2BEventDispatcher({
        /** Locking clears the store: sending then would drop the events as if the plan was not B2B */
        alarm: createTimeoutAlarm('b2b', () => {
            if (clientBooted(AppStateManager.getState().status)) return service.send();
        }),
        storage: localStorage,
        getEnabled: () => isBusinessPlan(selectPassPlan(store.getState())),
        getUserID: () => authStore.getUserID(),
    });

    return service;
})();
