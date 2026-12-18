import type { Store } from 'redux';

import { authStore } from '@proton/pass/lib/auth/store';
import type { B2BEventDispatcher } from '@proton/pass/lib/b2b/b2b.dispatcher';
import { createB2BEventDispatcher } from '@proton/pass/lib/b2b/b2b.dispatcher';
import { clientBooted } from '@proton/pass/lib/client';
import { isBusinessPlan } from '@proton/pass/lib/organization/helpers';
import { selectPassPlan } from '@proton/pass/store/selectors/user';
import type { State } from '@proton/pass/store/types';
import type { LocalStoreData } from '@proton/pass/types/worker/state';
import type { ExtensionStorage } from '@proton/pass/types/worker/storage';

import { createExtensionAlarm } from '../../../lib/utils/alarm';
import { WorkerMessageType } from '../../../types/messages';
import WorkerMessageBroker from '../channel';
import { withContext } from '../context/inject';

const B2B_EVENTS_ALARM_NAME = 'PassB2BEventsAlarm';
export const createB2BEventsService = (storage: ExtensionStorage<LocalStoreData>, store: Store<State>) => {
    const service: B2BEventDispatcher = createB2BEventDispatcher({
        alarm: createExtensionAlarm(
            B2B_EVENTS_ALARM_NAME,
            withContext((ctx) => {
                /** Ensure the worker is ready before attempting to send events,
                 * as this will be an authenticated call. If the alarm goes off and
                 * the worker has not booted, the bundle will be sent on the next boot. */
                const ready = clientBooted(ctx.getState().status);
                if (ready) return service.send();
            })
        ),
        storage,
        getEnabled: () => isBusinessPlan(selectPassPlan(store.getState())),
        getUserID: () => authStore.getUserID(),
    });

    WorkerMessageBroker.registerMessage(WorkerMessageType.B2B_EVENT, ({ payload: { event } }) => {
        void service.push(event);
        return true;
    });

    return {
        push: service.push,
        start: service.start,
        stop: service.stop,
    };
};

export type B2BEventsService = ReturnType<typeof createB2BEventsService>;
