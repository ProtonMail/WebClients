import identity from '@proton/utils/identity';
import noop from '@proton/utils/noop';

import type { AnyStorage } from '../../types/worker/storage';
import { asyncQueue } from '../fp/promises';
import { logger } from '../logger';
import type { AbstractAlarm } from '../time/alarm';
import { UNIX_MINUTE } from '../time/constants';
import { getEpoch } from '../time/epoch';

export type EventBundle<Event> = {
    sendTime: number;
    events: Event[];
    retryCount: number;
};

/** Thrown by `dispatch` when part of the bundle could not be sent: only
 * the `failed` events are kept. Offline failures don't use up a retry. */
export class EventDispatchError<Event> extends Error {
    constructor(
        readonly failed: Event[],
        readonly offline: boolean
    ) {
        super('Event dispatch failed');
    }
}

export type EventDispatcherOptions<Event, StorageKey extends string> = {
    id: string;
    storage: AnyStorage<Record<StorageKey, string>>;
    alarm: AbstractAlarm;
    maxRetries: number;
    dispatch: (bundle: EventBundle<Event>) => Promise<void>;
    getEnabled: () => boolean;
    getSendTime: () => number;
    getStorageKey: () => StorageKey;
    /** Seconds to wait before retrying a failed send. Without it, a
     * failed bundle waits for the next push or `start` to be retried */
    getRetryDelay?: (retryCount: number) => number;
    prepare?: (event: Event) => Event;
};

type EventPushOptions<Event> = { dedupeKey?: keyof Event };
type EventSendOptions = { force?: boolean };

export interface EventDispatcher<Event> {
    push: (event: Event, options?: EventPushOptions<Event>) => Promise<boolean>;
    /** `force` sends the bundle before its send time, unless a failed send is waiting for its retry */
    send: (options?: EventSendOptions) => Promise<void>;
    start: () => Promise<void>;
    stop: () => void;
}

export const createEventDispatcher = <Event, StorageKey extends string = string>(
    options: EventDispatcherOptions<Event, StorageKey>
): EventDispatcher<Event> => {
    const {
        id,
        alarm,
        maxRetries,
        storage,
        dispatch,
        getEnabled,
        getSendTime,
        getStorageKey,
        getRetryDelay,
        prepare = identity,
    } = options;
    const log = (message: string) => logger.info(`[EventDispatcher::${id}] ${message}`);

    const shouldSetAlarm = async (): Promise<boolean> => (await alarm.when()) === undefined;
    const createBundle = (): EventBundle<Event> => ({ sendTime: getSendTime(), events: [], retryCount: 0 });
    const saveBundle = (bundle: EventBundle<Event>, key = getStorageKey()) =>
        storage.setItem(key, JSON.stringify(bundle));
    const resetBundle = (key = getStorageKey()) => storage.removeItem(key);
    const shouldSendBundle = ({ sendTime }: { sendTime: number }): boolean => sendTime - getEpoch() <= 0;

    /** Resolves any currently cached event bundle or creates a
     * new one if it does not exist or if we cannot parse it  */
    const resolveBundle = async (key = getStorageKey()): Promise<EventBundle<Event>> => {
        try {
            const bundle = await storage.getItem(key);
            if (!bundle) throw new Error();
            return JSON.parse(bundle);
        } catch {
            return createBundle();
        }
    };

    const setAlarm = async () => {
        if (!getEnabled()) return;
        const bundle = await resolveBundle();

        if (bundle.events.length > 0 && (await shouldSetAlarm())) {
            /* If the API call failed we may hit a sendTime lower than the
             * current time, in this case, retry in 1 minute. */
            const when = Math.max(bundle.sendTime - getEpoch(), UNIX_MINUTE);
            log(`New dispatcher alarm in ${when}s`);

            await alarm.reset();
            await alarm.set((getEpoch() + when) * 1000);
        }
    };

    /** Storage updates run one at a time: an event pushed
     * while a bundle is being sent is never overwritten. */
    const exclusive = asyncQueue(<T>(task: () => Promise<T>) => task());

    const onDispatchFailure = async (bundle: EventBundle<Event>, error: unknown, key: StorageKey) => {
        const partial = error instanceof EventDispatchError;
        const retryCount = partial && error.offline ? bundle.retryCount : bundle.retryCount + 1;
        const events = partial ? error.failed : bundle.events;

        if (retryCount >= maxRetries) {
            log(`Failed sending out bundle. Dropping it after ${retryCount} attempt(s)`);
            return resetBundle(key);
        }

        log(`Failed sending out bundle. Retrying later...`);
        if (!getRetryDelay) return saveBundle({ ...bundle, events, retryCount }, key);

        await saveBundle({ sendTime: getEpoch() + getRetryDelay(retryCount), events, retryCount }, key);
        await alarm.reset();
        await setAlarm();
    };

    const send = (options?: EventSendOptions) =>
        exclusive(async (): Promise<void> => {
            /** Read once: the user may sign out while the bundle is being sent */
            const key = getStorageKey();
            const bundle = await resolveBundle(key);
            const { events } = bundle;

            const forced = options?.force && bundle.retryCount === 0;
            if (events.length === 0 || !(forced || shouldSendBundle(bundle))) return;
            if (!getEnabled()) return resetBundle(key);

            try {
                await dispatch(bundle);
            } catch (error) {
                return onDispatchFailure(bundle, error, key);
            }

            log(`Dispatched current bundle [${events.length} event(s)]`);
            return resetBundle(key);
        });

    const stop = () => {
        log(`Stopping dispatcher...`);
        void alarm.reset();
        void resetBundle();
    };

    const start = async () => {
        try {
            if (!getEnabled()) return stop();

            log(`Starting dispatcher - [enabled: ${getEnabled()}]`);
            const sendTime = await alarm.when();
            if (sendTime) {
                const secondsUntilAlarm = Math.max(sendTime / 1000 - getEpoch(), 0);
                log(`Found dispatcher alarm in ${secondsUntilAlarm}s`);
            } else await setAlarm().catch(noop);
        } catch {}
    };

    const pushEvent = async (event: Event, options?: EventPushOptions<Event>): Promise<boolean> => {
        try {
            if (!getEnabled()) return false;

            const bundle = await resolveBundle();

            if (options?.dedupeKey) {
                const key = options.dedupeKey;
                bundle.events = bundle.events.filter((evt) => evt[key] !== event[key]);
            }

            bundle.events.push(prepare(event));
            await saveBundle(bundle);

            /* create the alarm if it was not created on service start.
             * this can happen if no bundles were stored or after a failure
             * when sending out a batch. */
            if (await shouldSetAlarm()) await setAlarm().catch(noop);
            return true;
        } catch {
            return false;
        }
    };

    const push = (event: Event, options?: EventPushOptions<Event>) => exclusive(() => pushEvent(event, options));

    return { stop, start, push, send };
};
