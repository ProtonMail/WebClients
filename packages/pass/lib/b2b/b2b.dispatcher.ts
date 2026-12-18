import type { B2BEvent } from '../../types/data/b2b';
import { B2BEventName } from '../../types/data/b2b';
import type { Maybe } from '../../types/utils';
import type { AnyStorage } from '../../types/worker/storage';
import type { EventDispatcher } from '../../utils/event/dispatcher';
import { createEventDispatcher } from '../../utils/event/dispatcher';
import type { AbstractAlarm } from '../../utils/time/alarm';
import { UNIX_HOUR, UNIX_MINUTE } from '../../utils/time/constants';
import { getEpoch } from '../../utils/time/epoch';
import { sendB2BEventsBundle } from './b2b.requests';
import { type B2BEventsStorageKey, getB2BEventsStorageKey } from './b2b.utils';

type B2BDispatcherOptions = {
    alarm: AbstractAlarm;
    storage: AnyStorage<Record<B2BEventsStorageKey, string>>;
    getEnabled: () => boolean;
    getUserID: () => Maybe<string>;
};

/** 1 minute after an offline failure, then doubles after each server error.
 * Up to 50% jitter so that clients do not all retry at once after an outage */
const getB2BRetryDelay = (retryCount: number) => {
    const delay = UNIX_MINUTE * 2 ** Math.max(retryCount - 1, 0);
    // nosemgrep: rules_lgpl_javascript_crypto_rule-node-insecure-random-generator -- retry jitter, not security-sensitive
    return delay + Math.floor(Math.random() * (delay / 2));
};

export const createB2BEventDispatcher = ({
    alarm,
    storage,
    getEnabled,
    getUserID,
}: B2BDispatcherOptions): B2BEventDispatcher => {
    const dispatcher = createEventDispatcher<B2BEvent, B2BEventsStorageKey>({
        id: 'B2BEvents',
        alarm,
        maxRetries: 3,
        storage,
        dispatch: sendB2BEventsBundle,
        getEnabled,
        getSendTime: () => getEpoch() + (ENV === 'production' ? UNIX_HOUR : UNIX_MINUTE),
        getStorageKey: () => getB2BEventsStorageKey(getUserID()),
        getRetryDelay: getB2BRetryDelay,
    });

    return {
        ...dispatcher,
        push: async (event, options) => {
            const pushed = await dispatcher.push(event, options);
            if (pushed && event.name === B2BEventName.ItemRead) void dispatcher.send({ force: true });
            return pushed;
        },
        /** Re-arms from the stored events: an alarm that fired while the client was not ready did not send them */
        start: async () => {
            await alarm.reset();
            return dispatcher.start();
        },
    };
};

export type B2BEventDispatcher = EventDispatcher<B2BEvent>;
