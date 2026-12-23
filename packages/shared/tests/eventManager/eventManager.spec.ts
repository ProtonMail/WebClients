import type { TimeoutIntervalsState } from '../../lib/eventManager/TimeoutIntervalsState';
import type { VisibilityState } from '../../lib/eventManager/VisibilityState';
import createEventManager from '../../lib/eventManager/eventManager';
import type { EventManagerIntervalTypes, EventManagerIntervals } from '../../lib/eventManager/eventManagerIntervals';
import { trackPendingAction } from '../../lib/eventNotifier/pendingActions';

const mockApi = (responses: any) => {
    let i = 0;
    const cb = async () => {
        const response = responses[i++];
        if (response instanceof Error) {
            throw response;
        }
        return response;
    };
    return vi.fn(cb);
};

// Flush enough microtask queues to let all awaits inside call() resolve
// (initialEventIDPromise, getEvents, Promise.all listeners, onceWithQueue cleanup)
const flushPromises = async () => {
    for (let i = 0; i < 5; i++) {
        await Promise.resolve();
    }
};

const createMockVisibilityState = (initialVisible = true) => {
    const callbacks: ((visible: boolean) => void)[] = [];
    const state = {
        visible: initialVisible,
        subscribe: vi.fn((cb: (visible: boolean) => void) => {
            callbacks.push(cb);
            return () => {
                const index = callbacks.indexOf(cb);
                if (index !== -1) {
                    callbacks.splice(index, 1);
                }
            };
        }),
        triggerChange: (visible: boolean) => {
            state.visible = visible;
            callbacks.forEach((cb) => cb(visible));
        },
    };
    return state as unknown as VisibilityState & { triggerChange: typeof state.triggerChange };
};

const createMockTimeoutIntervalsState = (initialIntervals: EventManagerIntervals) => {
    let intervals = { ...initialIntervals };
    const state = {
        subscribe: vi.fn(() => () => {}),
        getInterval: vi.fn((type: EventManagerIntervalTypes) => {
            return intervals[type];
        }),
        setIntervals: (newIntervals: EventManagerIntervals) => {
            intervals = { ...newIntervals };
        },
    };
    return state as unknown as TimeoutIntervalsState & { setIntervals: typeof state.setIntervals };
};

/**
 * TODO: More tests when https://stackoverflow.com/a/50785284 exists
 */
describe('event manager', () => {
    it('should call more and not finish until it is done', async () => {
        const getEvents = mockApi([
            { EventID: '1', More: 1 },
            { EventID: '2', More: 1 },
            { EventID: '3', More: 1 },
            { EventID: '4', More: 1 },
            { EventID: '5', More: 1 },
            { EventID: '6', More: 0 },
            { EventID: '6', More: 0 },
        ]);

        const eventManager = createEventManager({
            eventID: '1',
            getEvents,
            timeoutIntervalsState: createMockTimeoutIntervalsState({ foreground: 1000, background: 1000 }),
        });
        const onSuccess = vi.fn();
        const unsubscribe = eventManager.subscribe(onSuccess);

        eventManager.start();

        await eventManager.call();

        expect(getEvents).toHaveBeenCalledTimes(6);
        expect(onSuccess).toHaveBeenCalledTimes(6);

        await eventManager.call();

        expect(getEvents).toHaveBeenCalledTimes(7);
        expect(onSuccess).toHaveBeenCalledTimes(7);

        unsubscribe();
        eventManager.reset();
    });

    it('should pass the trigger of the call to the listeners', async () => {
        const getEvents = mockApi([
            { EventID: '2', More: 0 },
            { EventID: '3', More: 0 },
        ]);

        const eventManager = createEventManager({
            eventID: '1',
            getEvents,
            timeoutIntervalsState: createMockTimeoutIntervalsState({ foreground: 1000, background: 1000 }),
        });
        const onSuccess = vi.fn();
        const unsubscribe = eventManager.subscribe(onSuccess);

        await eventManager.call('Connect');
        await eventManager.call();

        expect(getEvents).toHaveBeenNthCalledWith(
            1,
            expect.objectContaining({ params: expect.objectContaining({ Trigger: 'Ping' }) })
        );
        expect(onSuccess).toHaveBeenNthCalledWith(1, { EventID: '2', More: 0 }, { trigger: 'Connect' });
        expect(onSuccess).toHaveBeenNthCalledWith(2, { EventID: '3', More: 0 }, { trigger: 'Code' });

        unsubscribe();
        eventManager.reset();
    });

    it('should call getLatestEventID to get the event ID when it is not passed', async () => {
        const getEvents = mockApi([
            { EventID: '2', More: 0 },
            { EventID: '3', More: 0 },
        ]);
        const getLatestEventID = vi.fn(async () => '1');

        const eventManager = createEventManager({
            getLatestEventID,
            getEvents,
            timeoutIntervalsState: createMockTimeoutIntervalsState({ foreground: 1000, background: 1000 }),
        });
        const onSuccess = vi.fn();
        const unsubscribe = eventManager.subscribe(onSuccess);

        // Should make one call initially
        expect(getLatestEventID).toHaveBeenCalledTimes(1);

        eventManager.start();

        // Should wait for that call to finish
        await eventManager.call();

        expect(getLatestEventID).toHaveBeenCalledTimes(1);
        expect(getEvents).toHaveBeenCalledTimes(1);

        await eventManager.call();

        expect(getLatestEventID).toHaveBeenCalledTimes(1);
        expect(getEvents).toHaveBeenCalledTimes(2);

        unsubscribe();
        eventManager.reset();
    });

    describe('trigger param', () => {
        const getTrigger = (getEvents: ReturnType<typeof mockApi>, index: number) =>
            (getEvents.mock.calls[index] as any)[0].params.Trigger;

        it('sends Code by default and the given trigger otherwise', async () => {
            const getEvents = mockApi([
                { EventID: '2', More: 0 },
                { EventID: '3', More: 0 },
            ]);
            const eventManager = createEventManager({
                eventID: '1',
                getEvents,
                timeoutIntervalsState: createMockTimeoutIntervalsState({ foreground: 1000, background: 1000 }),
            });

            await eventManager.call();
            await eventManager.call('Ping');

            expect(getTrigger(getEvents, 0)).toBe('Code');
            expect(getTrigger(getEvents, 1)).toBe('Ping');

            eventManager.reset();
        });

        it('keeps the trigger for every page of a More batch', async () => {
            const getEvents = mockApi([
                { EventID: '2', More: 1 },
                { EventID: '3', More: 0 },
            ]);
            const eventManager = createEventManager({
                eventID: '1',
                getEvents,
                timeoutIntervalsState: createMockTimeoutIntervalsState({ foreground: 1000, background: 1000 }),
            });

            await eventManager.call('User');

            expect(getTrigger(getEvents, 0)).toBe('User');
            expect(getTrigger(getEvents, 1)).toBe('User');

            eventManager.reset();
        });

        it('sends Timer for scheduled calls', async () => {
            vi.useFakeTimers();
            const getEvents = mockApi([{ EventID: '2', More: 0 }]);
            const eventManager = createEventManager({
                eventID: '1',
                getEvents,
                timeoutIntervalsState: createMockTimeoutIntervalsState({ foreground: 1000, background: 1000 }),
                visibilityState: createMockVisibilityState(true),
            });

            eventManager.start();
            vi.advanceTimersByTime(1000);
            await flushPromises();

            expect(getTrigger(getEvents, 0)).toBe('Timer');

            eventManager.reset();
            vi.useRealTimers();
        });
    });

    describe('pending actions', () => {
        const createDeferred = () => {
            let resolve!: () => void;
            const promise = new Promise<void>((res) => {
                resolve = res;
            });
            return { promise, resolve };
        };

        const flushAll = () => {
            return new Promise((resolve) => setTimeout(resolve, 0));
        };

        /** Like the api: the latest request responds when told to, any request rejects with an AbortError once aborted */
        const createControlledGetEvents = () => {
            const pending: ((value: unknown) => void)[] = [];
            const getEvents = vi.fn(({ signal }: { signal: AbortSignal }) => {
                return new Promise((resolve, reject) => {
                    pending.push(resolve);
                    signal.addEventListener('abort', () => {
                        const error = new Error('Aborted');
                        error.name = 'AbortError';
                        reject(error);
                    });
                });
            });
            const respond = (value: unknown) => {
                pending.pop()?.(value);
            };
            return { getEvents, respond };
        };

        const timeoutIntervalsState = createMockTimeoutIntervalsState({ foreground: 1000, background: 1000 });

        it('waits for pending actions before fetching events', async () => {
            const getEvents = mockApi([{ EventID: '2', More: 0 }]);
            const eventManager = createEventManager({ eventID: '1', getEvents, timeoutIntervalsState });
            const action = createDeferred();
            void trackPendingAction(action.promise);

            const call = eventManager.call('Ping');
            await flushAll();
            expect(getEvents).not.toHaveBeenCalled();

            action.resolve();
            await call;
            expect(getEvents).toHaveBeenCalledTimes(1);

            eventManager.reset();
        });

        it('waits for an action started after a call was queued, once the call before it is aborted', async () => {
            const { getEvents, respond } = createControlledGetEvents();
            const eventManager = createEventManager({ eventID: '1', getEvents, timeoutIntervalsState });

            const inFlightCall = eventManager.call('Ping');
            await flushAll();
            expect(getEvents).toHaveBeenCalledTimes(1);
            const queuedCall = eventManager.call('Ping');

            // What an action does when it starts
            const action = createDeferred();
            void trackPendingAction(action.promise);
            eventManager.stop();
            await flushAll();
            expect(getEvents).toHaveBeenCalledTimes(1);

            action.resolve();
            await flushAll();
            expect(getEvents).toHaveBeenCalledTimes(2);

            respond({ EventID: '2', More: 0 });
            await Promise.all([inFlightCall, queuedCall]);

            eventManager.reset();
        });

        it('does not fetch events when stopped while waiting for pending actions', async () => {
            const getEvents = mockApi([{ EventID: '2', More: 0 }]);
            const eventManager = createEventManager({ eventID: '1', getEvents, timeoutIntervalsState });
            const action = createDeferred();
            void trackPendingAction(action.promise);

            const call = eventManager.call('Ping');
            await flushAll();
            eventManager.stop();
            action.resolve();
            await call;

            expect(getEvents).not.toHaveBeenCalled();

            eventManager.reset();
        });
    });

    describe('visibility state rescheduling', () => {
        beforeEach(() => {
            vi.useFakeTimers();
            vi.setSystemTime(new Date(0));
        });

        afterEach(() => {
            vi.useRealTimers();
        });

        it('does not reschedule when the event loop is not started', async () => {
            const visibilityState = createMockVisibilityState(false);
            const getEvents = mockApi([{ EventID: '2', More: 0 }]);

            createEventManager({
                eventID: '1',
                getEvents,
                timeoutIntervalsState: createMockTimeoutIntervalsState({ foreground: 5_000, background: 30_000 }),
                visibilityState,
            });

            // Trigger visibility change without ever calling start()
            visibilityState.triggerChange(true);

            vi.advanceTimersByTime(30_000);
            await flushPromises();

            expect(getEvents).not.toHaveBeenCalled();
        });

        it('does not reschedule when the page becomes hidden', async () => {
            const visibilityState = createMockVisibilityState(true);
            const getEvents = mockApi([
                { EventID: '2', More: 0 },
                { EventID: '3', More: 0 },
            ]);

            const eventManager = createEventManager({
                eventID: '1',
                getEvents,
                timeoutIntervalsState: createMockTimeoutIntervalsState({ foreground: 5_000, background: 30_000 }),
                visibilityState,
            });

            // Complete first call; start() inside schedules next at t=5000 (foreground, page is visible)
            eventManager.start();

            // Hiding the page must not shift the already-scheduled timeout
            visibilityState.triggerChange(false);

            vi.advanceTimersByTime(4_999); // t=4999, original schedule has not fired yet
            await flushPromises();
            expect(getEvents).toHaveBeenCalledTimes(0);

            vi.advanceTimersByTime(1); // t=5000, fires on the original foreground schedule
            await flushPromises();
            expect(getEvents).toHaveBeenCalledTimes(1);

            eventManager.reset();
        });

        it('does not reschedule when foreground and background intervals are equal', async () => {
            const visibilityState = createMockVisibilityState(false);
            const getEvents = mockApi([
                { EventID: '2', More: 0 },
                { EventID: '3', More: 0 },
            ]);

            const eventManager = createEventManager({
                eventID: '1',
                getEvents,
                timeoutIntervalsState: createMockTimeoutIntervalsState({ foreground: 10_000, background: 10_000 }),
                visibilityState,
            });

            // start() inside schedules at t=10000 (background, equal to foreground)
            eventManager.start();

            vi.advanceTimersByTime(5_000); // t=5000
            visibilityState.triggerChange(true); // equal intervals → no reschedule

            // Must still fire at the original t=10000, not sooner
            vi.advanceTimersByTime(4_999); // t=9999
            await flushPromises();
            expect(getEvents).toHaveBeenCalledTimes(0);

            vi.advanceTimersByTime(1); // t=10000
            await flushPromises();
            expect(getEvents).toHaveBeenCalledTimes(1);

            eventManager.reset();
        });

        it('reschedules sooner when page becomes visible during a long background interval', async () => {
            const visibilityState = createMockVisibilityState(false); // start hidden
            const getEvents = mockApi([
                { EventID: '2', More: 0 },
                { EventID: '3', More: 0 },
            ]);

            const eventManager = createEventManager({
                eventID: '1',
                getEvents,
                timeoutIntervalsState: createMockTimeoutIntervalsState({ foreground: 5_000, background: 30_000 }),
                visibilityState,
            });

            // start() inside schedules at t=30000 (background)
            // STATE: timeoutStartTime=0, timeoutStartDelay=30000
            eventManager.start();

            vi.advanceTimersByTime(1_000); // t=1000
            visibilityState.triggerChange(true);
            // nextCallTime=30000, nextForegroundCallTime=5000
            // diff = 25000 >= 50 → reschedule
            // delay = max(50, 5000 - 1000) = 4000ms → fires at t=5000

            vi.advanceTimersByTime(3_999); // t=4999 — rescheduled call has not fired yet
            await flushPromises();
            expect(getEvents).toHaveBeenCalledTimes(0);

            vi.advanceTimersByTime(1); // t=5000 — fires on the rescheduled foreground time
            await flushPromises();
            expect(getEvents).toHaveBeenCalledTimes(1);

            eventManager.reset();
        });

        it('reschedules sooner when page becomes visible during a long background interval on the second run', async () => {
            const visibilityState = createMockVisibilityState(false); // start hidden
            const getEvents = mockApi([
                { EventID: '2', More: 0 },
                { EventID: '3', More: 0 },
            ]);

            const eventManager = createEventManager({
                eventID: '1',
                getEvents,
                timeoutIntervalsState: createMockTimeoutIntervalsState({ foreground: 5_000, background: 30_000 }),
                visibilityState,
            });

            // start() inside schedules at t=30000 (background)
            // STATE: timeoutStartTime=0, timeoutStartDelay=30000
            eventManager.start();

            vi.advanceTimersByTime(29_999); // t=29999 — scheduled call has not fired yet
            await flushPromises();
            expect(getEvents).toHaveBeenCalledTimes(0);

            vi.advanceTimersByTime(1); // t=30000 — scheduled call has fired
            await flushPromises();
            expect(getEvents).toHaveBeenCalledTimes(1);

            vi.advanceTimersByTime(1_000); // t=1000
            visibilityState.triggerChange(true);
            // nextCallTime=30000, nextForegroundCallTime=5000
            // diff = 25000 >= 50 → reschedule
            // delay = max(50, 5000 - 1000) = 4000ms → fires at t=5000

            vi.advanceTimersByTime(3_999); // t=4999 — rescheduled call has not fired yet
            await flushPromises();
            expect(getEvents).toHaveBeenCalledTimes(1);

            vi.advanceTimersByTime(1); // t=5000 — fires on the rescheduled foreground time
            await flushPromises();
            expect(getEvents).toHaveBeenCalledTimes(2);

            eventManager.reset();
        });

        it('uses minDelay when page becomes visible after the foreground time has already passed', async () => {
            const visibilityState = createMockVisibilityState(false);
            const getEvents = mockApi([
                { EventID: '2', More: 0 },
                { EventID: '3', More: 0 },
            ]);

            const eventManager = createEventManager({
                eventID: '1',
                getEvents,
                timeoutIntervalsState: createMockTimeoutIntervalsState({ foreground: 5_000, background: 30_000 }),
                visibilityState,
            });

            // start() inside schedules at t=30000 (background)
            // Foreground would have been at t=5000
            eventManager.start();

            vi.advanceTimersByTime(10_000); // t=10000, past the foreground call time of t=5000
            visibilityState.triggerChange(true);
            // diff = max(50, 5000 - 10000) = max(50, -5000) = 50ms → fires at t=10050

            vi.advanceTimersByTime(49); // t=10049 — not yet
            await flushPromises();
            expect(getEvents).toHaveBeenCalledTimes(0);

            vi.advanceTimersByTime(1); // t=10050 — fires after minDelay
            await flushPromises();
            expect(getEvents).toHaveBeenCalledTimes(1);

            eventManager.reset();
        });

        it('does not reschedule when the scheduled call is already close to the foreground time', async () => {
            const visibilityState = createMockVisibilityState(false);
            const getEvents = mockApi([
                { EventID: '2', More: 0 },
                { EventID: '3', More: 0 },
            ]);

            // background is only 49ms longer than foreground — just under the 50ms minDelay threshold
            const eventManager = createEventManager({
                eventID: '1',
                getEvents,
                timeoutIntervalsState: createMockTimeoutIntervalsState({ foreground: 5_000, background: 5_049 }),
                visibilityState,
            });

            // start() inside schedules at t=5049 (background)
            eventManager.start();

            vi.advanceTimersByTime(1); // t=1
            visibilityState.triggerChange(true);
            // nextCallTime - nextForegroundCallTime = 5049 - 5000 = 49 < 50 → no reschedule

            // Must fire at the original t=5049, not at the foreground t=5000
            vi.advanceTimersByTime(4_998); // t=4999
            await flushPromises();
            expect(getEvents).toHaveBeenCalledTimes(0);

            vi.advanceTimersByTime(50); // t=5049
            await flushPromises();
            expect(getEvents).toHaveBeenCalledTimes(1);

            eventManager.reset();
        });
    });

    describe('timeout intervals state changes', () => {
        beforeEach(() => {
            vi.useFakeTimers();
            vi.setSystemTime(new Date(0));
        });

        afterEach(() => {
            vi.useRealTimers();
        });

        it('uses the updated interval for the next scheduled call after intervals change', async () => {
            const visibilityState = createMockVisibilityState(true); // foreground
            const getEvents = mockApi([
                { EventID: '2', More: 0 },
                { EventID: '3', More: 0 },
            ]);

            const timeoutIntervalsState = createMockTimeoutIntervalsState({ foreground: 30_000, background: 30_000 });

            const eventManager = createEventManager({
                eventID: '1',
                getEvents,
                timeoutIntervalsState,
                visibilityState,
            });

            // start() schedules the first call at t=30000 (foreground interval)
            eventManager.start();

            vi.advanceTimersByTime(29_999); // t=29999 — not yet
            await flushPromises();
            expect(getEvents).toHaveBeenCalledTimes(0);

            vi.advanceTimersByTime(1); // t=30000 — first call fires
            // Simulate Unleash updating the interval before call() finishes re-scheduling
            timeoutIntervalsState.setIntervals({ foreground: 5_000, background: 5_000 });
            await flushPromises(); // call() completes → start() picks up new 5_000 interval → scheduleCall(30000, 5000)
            expect(getEvents).toHaveBeenCalledTimes(1);

            vi.advanceTimersByTime(4_999); // t=34999 — not yet
            await flushPromises();
            expect(getEvents).toHaveBeenCalledTimes(1);

            vi.advanceTimersByTime(1); // t=35000 — second call fires at new interval
            await flushPromises();
            expect(getEvents).toHaveBeenCalledTimes(2);

            eventManager.reset();
        });
    });

    describe('intervals override', () => {
        beforeEach(() => {
            vi.useFakeTimers();
            vi.setSystemTime(new Date(0));
        });

        afterEach(() => {
            vi.useRealTimers();
        });

        const setupOverride = ({ visible = true }: { visible?: boolean } = {}) => {
            const visibilityState = createMockVisibilityState(visible);
            const getEvents = mockApi([
                { EventID: '2', More: 0 },
                { EventID: '3', More: 0 },
                { EventID: '4', More: 0 },
            ]);
            const eventManager = createEventManager({
                eventID: '1',
                getEvents,
                timeoutIntervalsState: createMockTimeoutIntervalsState({ foreground: 30_000, background: 30_000 }),
                visibilityState,
            });
            return { eventManager, getEvents, visibilityState };
        };

        const advance = async (ms: number) => {
            vi.advanceTimersByTime(ms);
            await flushPromises();
        };

        it('applies the override from the next scheduled call', async () => {
            const { eventManager, getEvents } = setupOverride();

            eventManager.start(); // scheduled at t=30000
            eventManager.setIntervalsOverride!({ foreground: 120_000, background: 300_000 });

            await advance(30_000); // t=30000, still on the regular schedule
            expect(getEvents).toHaveBeenCalledTimes(1);

            await advance(119_999); // t=149999
            expect(getEvents).toHaveBeenCalledTimes(1);

            await advance(1); // t=150000, on the extended schedule
            expect(getEvents).toHaveBeenCalledTimes(2);

            eventManager.reset();
        });

        it('uses the background override while hidden', async () => {
            const { eventManager, getEvents } = setupOverride({ visible: false });

            eventManager.setIntervalsOverride!({ foreground: 120_000, background: 300_000 });
            eventManager.start();

            await advance(299_999);
            expect(getEvents).toHaveBeenCalledTimes(0);

            await advance(1);
            expect(getEvents).toHaveBeenCalledTimes(1);

            eventManager.reset();
        });

        it('falls back to the regular interval right away when the override is cleared', async () => {
            const { eventManager, getEvents } = setupOverride();

            eventManager.setIntervalsOverride!({ foreground: 120_000, background: 120_000 });
            eventManager.start(); // scheduled at t=120000

            await advance(10_000); // t=10000
            eventManager.setIntervalsOverride!(undefined); // brought forward to t=30000

            await advance(19_999); // t=29999
            expect(getEvents).toHaveBeenCalledTimes(0);

            await advance(1); // t=30000
            expect(getEvents).toHaveBeenCalledTimes(1);

            eventManager.reset();
        });

        it('calls soon when the override is cleared past the regular interval', async () => {
            const { eventManager, getEvents } = setupOverride();

            eventManager.setIntervalsOverride!({ foreground: 120_000, background: 120_000 });
            eventManager.start(); // scheduled at t=120000

            await advance(60_000); // t=60000
            eventManager.setIntervalsOverride!(undefined);

            await advance(50);
            expect(getEvents).toHaveBeenCalledTimes(1);

            eventManager.reset();
        });

        it('never polls more often than the regular interval', async () => {
            const { eventManager, getEvents } = setupOverride();

            eventManager.setIntervalsOverride!({ foreground: 5_000, background: 5_000 });
            eventManager.start();

            await advance(29_999);
            expect(getEvents).toHaveBeenCalledTimes(0);

            await advance(1);
            expect(getEvents).toHaveBeenCalledTimes(1);

            eventManager.reset();
        });

        it('reschedules to the foreground override when becoming visible', async () => {
            const { eventManager, getEvents, visibilityState } = setupOverride({ visible: false });

            eventManager.setIntervalsOverride!({ foreground: 120_000, background: 300_000 });
            eventManager.start(); // scheduled at t=300000

            await advance(10_000);
            visibilityState.triggerChange(true); // brought forward to t=120000

            await advance(109_999); // t=119999
            expect(getEvents).toHaveBeenCalledTimes(0);

            await advance(1); // t=120000
            expect(getEvents).toHaveBeenCalledTimes(1);

            eventManager.reset();
        });
    });
});
