import type { DriveEvent } from '@protontech/drive-sdk';
import { AbortError, ConnectionError, DriveEventType, ValidationError } from '@protontech/drive-sdk';
import { UnsubscribeFromEventsSourceError } from '@protontech/drive-sdk/dist/internal/events/interface';

import metrics from '@proton/metrics/metricsInstance';
import { API_CUSTOM_ERROR_CODES } from '@proton/shared/lib/errors';

import {
    PAUSE_WHEN_HIDDEN_AFTER_MS,
    type PageVisibility,
    type ScopeEvent,
    ScopeEvents,
    type ScopeEventsClient,
} from './ScopeEvents';
import { sendErrorReport } from './errorHandling';

vi.mock('../../../sdk', () => vi.importActual('@protontech/drive-sdk'));

vi.mock('@proton/metrics/metricsInstance', () => ({
    default: {
        drive_sync_errors_total: { increment: vi.fn() },
    },
}));

vi.mock('./errorHandling', () => ({
    sendErrorReport: vi.fn(),
}));

const OWN = 'own-scope';
const SHARED = 'shared-scope';

const nodeEvent = (eventId: string, treeEventScopeId = OWN): DriveEvent => ({
    type: DriveEventType.NodeUpdated,
    nodeUid: `node-${eventId}`,
    parentNodeUid: 'parent',
    isTrashed: false,
    isShared: false,
    treeEventScopeId,
    eventId,
});

const deletion = (eventId: string): DriveEvent => ({
    type: DriveEventType.NodeDeleted,
    eventId,
    nodeUid: eventId,
    treeEventScopeId: OWN,
});

const fastForward = (eventId: string, treeEventScopeId = OWN): DriveEvent => ({
    type: DriveEventType.FastForward,
    treeEventScopeId,
    eventId,
});

const treeRemove = (treeEventScopeId: string): DriveEvent => ({
    type: DriveEventType.TreeRemove,
    treeEventScopeId,
    eventId: 'none',
});

async function* iterate(items: (DriveEvent | Error)[]): AsyncGenerator<DriveEvent> {
    for (const item of items) {
        if (item instanceof Error) {
            throw item;
        }
        yield item;
    }
}

// A macrotask runs after every pending microtask.
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

const instances: ScopeEvents[] = [];

function setup({ visible = true, pauseWhenHiddenAfterMs = 0 } = {}) {
    let schedulerCallback: ((treeEventScopeId: string) => Promise<void>) | undefined;
    const scheduler = {
        addScope: vi.fn(),
        removeScope: vi.fn(),
        setForeground: vi.fn(),
    };
    const client = {
        getEventScheduler: vi.fn(async (callback: (treeEventScopeId: string) => Promise<void>) => {
            schedulerCallback = callback;
            return scheduler;
        }),
        iterateEvents: vi.fn((_scope: string, _cursor?: string, _signal?: AbortSignal) => iterate([])),
    };
    const getOwnTreeEventScopeId = vi.fn(async () => OWN);
    const onEvent = vi.fn(async (_event: ScopeEvent) => {});

    let isVisible = visible;
    let visibilityListener: (() => void) | undefined;
    const visibility: PageVisibility = {
        isVisible: () => isVisible,
        onChange: (listener) => {
            visibilityListener = listener;
            return () => {
                visibilityListener = undefined;
            };
        },
    };
    const changeVisibility = (value: boolean) => {
        isVisible = value;
        visibilityListener?.();
    };
    const setVisible = async (value: boolean) => {
        changeVisibility(value);
        await flush();
    };

    const events = new ScopeEvents({
        client: client as unknown as ScopeEventsClient,
        getOwnTreeEventScopeId,
        onEvent,
        syncErrorShareType: 'main',
        visibility,
        pauseWhenHiddenAfterMs,
    });
    instances.push(events);

    const tick = async (treeEventScopeId = OWN) => {
        if (!schedulerCallback) {
            throw new Error('Scheduler not created');
        }
        await schedulerCallback(treeEventScopeId);
    };

    const nextIteration = (items: (DriveEvent | Error)[]) => {
        client.iterateEvents.mockImplementationOnce(() => iterate(items));
    };

    const cursorsUsed = (treeEventScopeId = OWN) =>
        client.iterateEvents.mock.calls.filter((call) => call[0] === treeEventScopeId).map((call) => call[1]);

    return {
        events,
        client,
        scheduler,
        getOwnTreeEventScopeId,
        onEvent,
        tick,
        nextIteration,
        setVisible,
        changeVisibility,
        cursorsUsed,
    };
}

describe('ScopeEvents', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    afterEach(() => {
        instances.splice(0).forEach((events) => events.stop());
    });

    describe('own scope', () => {
        it('adds the own scope to the scheduler with the first context only', async () => {
            const { events, client, scheduler, getOwnTreeEventScopeId } = setup();

            events.subscribe('folders');
            events.subscribe('trash');
            await flush();

            expect(client.getEventScheduler).toHaveBeenCalledTimes(1);
            expect(getOwnTreeEventScopeId).toHaveBeenCalledTimes(1);
            expect(scheduler.addScope).toHaveBeenCalledTimes(1);
            expect(scheduler.addScope).toHaveBeenCalledWith(OWN);
            // The SDK always polls the own scope in the foreground.
            expect(scheduler.setForeground).not.toHaveBeenCalled();
        });

        it('removes the own scope once the last context is unsubscribed', async () => {
            const { events, scheduler } = setup();
            events.subscribe('folders');
            events.subscribe('trash');
            await flush();

            events.unsubscribe('folders');
            await flush();
            expect(scheduler.removeScope).not.toHaveBeenCalled();

            events.unsubscribe('trash');
            await flush();
            expect(scheduler.removeScope).toHaveBeenCalledWith(OWN);
        });

        it('does not add the own scope when unsubscribed before it is known', async () => {
            const { events, scheduler } = setup();

            events.subscribe('folders');
            events.unsubscribe('folders');
            await flush();

            expect(scheduler.addScope).not.toHaveBeenCalled();
            expect(scheduler.removeScope).not.toHaveBeenCalled();
        });

        it('keeps the own scope when subscribed again right after the last context left', async () => {
            const { events, scheduler } = setup();
            events.subscribe('folders');
            await flush();

            events.unsubscribe('folders');
            events.subscribe('folders');
            await flush();

            // Both changes are applied together: nothing to change in the scheduler.
            expect(scheduler.addScope).toHaveBeenCalledTimes(1);
            expect(scheduler.removeScope).not.toHaveBeenCalled();
        });

        it('tells its own scope once known', async () => {
            const { events } = setup();
            expect(events.isOwnScope(OWN)).toBe(false);

            events.subscribe('folders');
            await flush();

            expect(events.isOwnScope(OWN)).toBe(true);
            expect(events.isOwnScope(SHARED)).toBe(false);
        });

        it('retries starting with the next context after a failure', async () => {
            const { events, scheduler, getOwnTreeEventScopeId } = setup();
            getOwnTreeEventScopeId.mockRejectedValueOnce(new Error('Offline'));

            events.subscribe('folders');
            await flush();
            expect(scheduler.addScope).not.toHaveBeenCalled();
            expect(sendErrorReport).toHaveBeenCalled();

            events.subscribe('trash');
            await flush();
            expect(scheduler.addScope).toHaveBeenCalledWith(OWN);
        });

        it('retries starting on a manual poll after a failure', async () => {
            const { events, scheduler, getOwnTreeEventScopeId } = setup();
            getOwnTreeEventScopeId
                .mockRejectedValueOnce(new Error('Offline'))
                .mockRejectedValueOnce(new Error('Offline'));
            events.subscribe('folders');
            await flush();
            expect(scheduler.addScope).not.toHaveBeenCalled();

            // Fails again, then the sync it falls back to starts.
            await events.pollNow();

            expect(getOwnTreeEventScopeId).toHaveBeenCalledTimes(3);
            expect(scheduler.addScope).toHaveBeenCalledWith(OWN);
        });
    });

    describe('other scopes', () => {
        it('polls another scope in the foreground while a context needs it', async () => {
            const { events, scheduler } = setup();

            events.subscribe('folders', SHARED);
            await flush();
            expect(scheduler.addScope).toHaveBeenCalledWith(SHARED);
            expect(scheduler.setForeground).toHaveBeenCalledWith(SHARED);

            events.unsubscribe('folders', SHARED);
            await flush();
            expect(scheduler.removeScope).toHaveBeenCalledWith(SHARED);
        });

        it('polls a shared scope once when it is subscribed, also again later', async () => {
            const { events, scheduler, tick, cursorsUsed } = setup();
            // Like the SDK: adding a scope and putting it in the foreground both poll right away.
            const pollNow = (treeEventScopeId: string) => {
                tick(treeEventScopeId).catch(() => {});
            };
            scheduler.addScope.mockImplementation(pollNow);
            scheduler.setForeground.mockImplementation(pollNow);

            events.subscribe('folders', SHARED);
            await flush();
            expect(cursorsUsed(SHARED)).toHaveLength(1);

            // The guest leaves the shared folder and opens it again.
            events.unsubscribe('folders', SHARED);
            await flush();
            events.subscribe('folders', SHARED);
            await flush();
            expect(cursorsUsed(SHARED)).toHaveLength(2);
        });

        it('treats the own scope given by its ID as the own scope', async () => {
            const { events, scheduler } = setup();

            events.subscribe('mainContainer');
            events.subscribe('folders', OWN);
            await flush();
            expect(scheduler.addScope).toHaveBeenCalledTimes(1);
            expect(scheduler.setForeground).not.toHaveBeenCalled();

            events.unsubscribe('folders', OWN);
            await flush();
            expect(scheduler.removeScope).not.toHaveBeenCalled();
        });

        it('keeps a cursor per scope', async () => {
            const { events, tick, nextIteration, cursorsUsed } = setup();
            events.subscribe('mainContainer');
            events.subscribe('folders', SHARED);
            await flush();

            nextIteration([fastForward('own-0')]);
            await tick(OWN);
            nextIteration([fastForward('shared-0', SHARED)]);
            await tick(SHARED);
            await tick(OWN);
            await tick(SHARED);

            expect(cursorsUsed(OWN)).toEqual([undefined, 'own-0']);
            expect(cursorsUsed(SHARED)).toEqual([undefined, 'shared-0']);
        });
    });

    describe('page visibility', () => {
        describe('quick tab switches', () => {
            beforeEach(() => {
                vi.useFakeTimers();
            });

            afterEach(() => {
                vi.useRealTimers();
            });

            const setupWithDelay = async () => {
                const context = setup({ pauseWhenHiddenAfterMs: PAUSE_WHEN_HIDDEN_AFTER_MS });
                context.events.subscribe('folders');
                await vi.advanceTimersByTimeAsync(0);
                return context;
            };

            it('keeps polling when the page is shown again within the delay', async () => {
                const { scheduler, client, changeVisibility } = await setupWithDelay();

                changeVisibility(false);
                await vi.advanceTimersByTimeAsync(PAUSE_WHEN_HIDDEN_AFTER_MS - 1);
                changeVisibility(true);
                await vi.advanceTimersByTimeAsync(PAUSE_WHEN_HIDDEN_AFTER_MS);

                expect(scheduler.removeScope).not.toHaveBeenCalled();
                expect(scheduler.addScope).toHaveBeenCalledTimes(1);
                expect(client.iterateEvents).not.toHaveBeenCalled();
            });

            it('pauses once the page stayed hidden for the delay, and polls once when shown', async () => {
                const { scheduler, changeVisibility } = await setupWithDelay();

                changeVisibility(false);
                await vi.advanceTimersByTimeAsync(PAUSE_WHEN_HIDDEN_AFTER_MS);
                expect(scheduler.removeScope).toHaveBeenCalledWith(OWN);

                changeVisibility(true);
                await vi.advanceTimersByTimeAsync(0);
                // Adding the scope back polls it right away.
                expect(scheduler.addScope).toHaveBeenCalledTimes(2);
            });
        });

        it('adds no scope to the scheduler while the page is hidden', async () => {
            const { events, scheduler } = setup({ visible: false });

            events.subscribe('folders');
            events.subscribe('album', SHARED);
            await flush();

            expect(scheduler.addScope).not.toHaveBeenCalled();
        });

        it('gets the starting cursor of a scope subscribed while the page is hidden', async () => {
            const { events, client, scheduler, onEvent, tick, nextIteration, setVisible, cursorsUsed } = setup({
                visible: false,
            });
            nextIteration([fastForward('own-0')]);

            events.subscribe('folders');
            events.subscribe('trash');
            await flush();

            expect(scheduler.addScope).not.toHaveBeenCalled();
            expect(cursorsUsed(OWN)).toEqual([undefined]);

            // Once it has a cursor, it's not polled again while hidden.
            events.subscribe('photos');
            await flush();
            expect(client.iterateEvents).toHaveBeenCalledTimes(1);

            await setVisible(true);
            expect(scheduler.addScope).toHaveBeenCalledWith(OWN);
            nextIteration([nodeEvent('own-1')]);
            await tick(OWN);

            expect(cursorsUsed(OWN)).toEqual([undefined, 'own-0']);
            expect(onEvent.mock.calls.map(([event]) => event.eventId)).toEqual(['own-0', 'own-1']);
        });

        it('removes every scope when the page is hidden and adds them back, from their cursors, when shown', async () => {
            const { events, scheduler, tick, nextIteration, setVisible, cursorsUsed } = setup();
            events.subscribe('mainContainer');
            events.subscribe('folders', SHARED);
            await flush();
            nextIteration([fastForward('own-0')]);
            await tick(OWN);

            await setVisible(false);
            expect(scheduler.removeScope).toHaveBeenCalledWith(OWN);
            expect(scheduler.removeScope).toHaveBeenCalledWith(SHARED);

            await tick(OWN);
            expect(cursorsUsed(OWN)).toEqual([undefined]);

            await setVisible(true);
            expect(scheduler.addScope.mock.calls.filter(([scope]) => scope === OWN)).toHaveLength(2);
            expect(scheduler.setForeground.mock.calls.filter(([scope]) => scope === SHARED)).toHaveLength(2);

            await tick(OWN);
            expect(cursorsUsed(OWN)).toEqual([undefined, 'own-0']);
        });

        it('does not poll on demand while the page is hidden', async () => {
            const { events, client, tick, nextIteration, setVisible } = setup();
            events.subscribe('folders');
            await flush();
            nextIteration([fastForward('own-0')]);
            await tick();
            await setVisible(false);

            await events.pollNow();

            expect(client.iterateEvents).toHaveBeenCalledTimes(1);
        });
    });

    describe('polling', () => {
        it('splits a long run of deletions at 500 and delivers the remainder', async () => {
            const { events, onEvent, tick, nextIteration } = setup();
            events.subscribe('folders');
            await flush();
            const uids = Array.from({ length: 501 }, (_, i) => String(i));
            nextIteration(uids.map(deletion));
            await tick();

            expect(onEvent.mock.calls.map(([event]) => event)).toEqual([
                { type: DriveEventType.NodeDeleted, nodeUids: uids.slice(0, 500), eventId: '499' },
                { type: DriveEventType.NodeDeleted, nodeUids: ['500'], eventId: '500' },
            ]);
        });

        it('preserves order across yields and resumes an interrupted burst at the last delivered cursor', async () => {
            const { events, onEvent, tick, nextIteration, cursorsUsed } = setup();
            events.subscribe('folders');
            await flush();

            const burst = Array.from({ length: 100 }, (_, index) => nodeEvent(String(index)));
            nextIteration([...burst.slice(0, 60), new Error('Interrupted')]);
            await tick();
            nextIteration(burst.slice(60));
            await tick();
            await tick();

            expect(onEvent.mock.calls.map(([event]) => event)).toEqual(burst);
            expect(cursorsUsed()).toEqual([undefined, '59', '99']);
        });

        it('groups deletions in order and retries an interrupted batch from the last delivered cursor', async () => {
            const { events, onEvent, tick, nextIteration, cursorsUsed } = setup();
            events.subscribe('folders');
            await flush();
            nextIteration([deletion('a'), deletion('b'), nodeEvent('c'), deletion('d'), new Error('Interrupted')]);
            await tick();
            nextIteration([deletion('d'), deletion('e')]);
            await tick();
            await tick();

            expect(onEvent.mock.calls.map(([event]) => event)).toEqual([
                { type: DriveEventType.NodeDeleted, nodeUids: ['a', 'b'], eventId: 'b' },
                nodeEvent('c'),
                { type: DriveEventType.NodeDeleted, nodeUids: ['d', 'e'], eventId: 'e' },
            ]);
            expect(cursorsUsed()).toEqual([undefined, 'c', 'e']);
        });

        it('starts from the latest event, then continues from the cursor', async () => {
            const { events, onEvent, tick, nextIteration, cursorsUsed } = setup();
            events.subscribe('folders');
            await flush();

            nextIteration([fastForward('e-0')]);
            await tick();
            nextIteration([nodeEvent('e-1'), nodeEvent('e-2')]);
            await tick();
            await tick();

            expect(cursorsUsed()).toEqual([undefined, 'e-0', 'e-2']);
            expect(onEvent.mock.calls.map(([event]) => event.eventId)).toEqual(['e-0', 'e-1', 'e-2']);
        });

        it('ignores ticks once unsubscribed', async () => {
            const { events, client, tick } = setup();
            events.subscribe('folders');
            await flush();
            events.unsubscribe('folders');
            await flush();

            await tick();

            expect(client.iterateEvents).not.toHaveBeenCalled();
        });

        it('runs one poll per scope at a time and polls again once for requests meanwhile', async () => {
            const { events, client, tick } = setup();
            events.subscribe('folders');
            await flush();

            let release: () => void = () => {};
            client.iterateEvents.mockImplementationOnce(() =>
                (async function* () {
                    await new Promise<void>((resolve) => {
                        release = resolve;
                    });
                    yield fastForward('e-0');
                })()
            );

            const first = tick();
            const second = events.pollNow();
            const third = tick();
            await flush();
            expect(client.iterateEvents).toHaveBeenCalledTimes(1);

            release();
            await Promise.all([first, second, third]);
            expect(client.iterateEvents).toHaveBeenCalledTimes(2);
            expect(client.iterateEvents).toHaveBeenLastCalledWith(OWN, 'e-0', expect.any(AbortSignal));
        });

        it('removes the scope right away while a poll is running', async () => {
            const { events, client, scheduler, tick } = setup();
            events.subscribe('folders');
            await flush();

            let release: () => void = () => {};
            client.iterateEvents.mockImplementationOnce(() =>
                (async function* () {
                    await new Promise<void>((resolve) => {
                        release = resolve;
                    });
                    yield fastForward('e-0');
                })()
            );
            const poll = tick();
            await flush();

            events.unsubscribe('folders');
            await flush();
            expect(scheduler.removeScope).toHaveBeenCalledWith(OWN);

            release();
            await poll;
            expect(sendErrorReport).not.toHaveBeenCalled();
        });

        it('does not poll on demand without contexts', async () => {
            const { events, client } = setup();

            await events.pollNow();

            expect(client.getEventScheduler).not.toHaveBeenCalled();
            expect(client.iterateEvents).not.toHaveBeenCalled();
        });
    });

    describe('failures', () => {
        it('reports a failed poll and retries from the same cursor on the next tick', async () => {
            const { events, tick, nextIteration, cursorsUsed } = setup();
            events.subscribe('folders');
            await flush();

            nextIteration([fastForward('e-0')]);
            await tick();
            nextIteration([nodeEvent('e-1'), new ConnectionError('Offline')]);
            await tick();

            expect(sendErrorReport).toHaveBeenCalledTimes(1);
            expect(metrics.drive_sync_errors_total.increment).toHaveBeenCalledWith({
                type: 'network_error',
                shareType: 'main',
            });

            await tick();
            expect(cursorsUsed()).toEqual([undefined, 'e-0', 'e-1']);
        });

        it('counts a failed poll of another scope as shared', async () => {
            const { events, tick, nextIteration } = setup();
            events.subscribe('folders', SHARED);
            await flush();

            nextIteration([new ConnectionError('Offline')]);
            await tick(SHARED);

            expect(metrics.drive_sync_errors_total.increment).toHaveBeenCalledWith({
                type: 'network_error',
                shareType: 'shared',
            });
        });

        it('moves the cursor when a listener fails', async () => {
            const { events, onEvent, tick, nextIteration, cursorsUsed } = setup();
            events.subscribe('folders');
            await flush();
            onEvent.mockRejectedValueOnce(new Error('Listener failed'));

            nextIteration([nodeEvent('e-1'), nodeEvent('e-2')]);
            await tick();
            await tick();

            expect(onEvent).toHaveBeenCalledTimes(2);
            expect(sendErrorReport).toHaveBeenCalledTimes(1);
            expect(cursorsUsed()).toEqual([undefined, 'e-2']);
        });

        it('stops polling and reports when the own scope is not accessible anymore', async () => {
            const { events, scheduler, onEvent, tick, nextIteration } = setup();
            events.subscribe('folders');
            await flush();

            nextIteration([treeRemove(OWN)]);
            await tick();
            await flush();

            expect(onEvent).not.toHaveBeenCalled();
            expect(sendErrorReport).toHaveBeenCalledTimes(1);
            expect(scheduler.removeScope).toHaveBeenCalledWith(OWN);
        });

        it('refreshes the own scope when its events are not listed from the cursor anymore', async () => {
            const { events, scheduler, onEvent, tick, nextIteration, cursorsUsed } = setup();
            events.subscribe('folders');
            await flush();
            nextIteration([fastForward('e-0')]);
            await tick();

            nextIteration([treeRemove(OWN)]);
            // The latest event ID, still accessible.
            nextIteration([fastForward('e-9')]);
            await tick();
            await tick();

            expect(onEvent).toHaveBeenLastCalledWith(
                expect.objectContaining({ type: DriveEventType.TreeRefresh, treeEventScopeId: OWN, eventId: 'e-9' })
            );
            expect(scheduler.removeScope).not.toHaveBeenCalled();
            expect(cursorsUsed().at(-1)).toBe('e-9');
        });

        it('keeps the cursor and the own scope when the latest event ID fails to load', async () => {
            const { events, scheduler, tick, nextIteration, cursorsUsed } = setup();
            events.subscribe('folders');
            await flush();
            nextIteration([fastForward('e-0')]);
            await tick();

            nextIteration([treeRemove(OWN)]);
            nextIteration([new ConnectionError('Offline')]);
            await tick();
            await tick();

            expect(sendErrorReport).toHaveBeenCalledTimes(1);
            expect(scheduler.removeScope).not.toHaveBeenCalled();
            // Retried from the same cursor.
            expect(cursorsUsed().at(-1)).toBe('e-0');
        });

        it('drops the own scope refresh when stopped while it loads the latest event ID', async () => {
            const { events, client, onEvent, tick, nextIteration } = setup();
            events.subscribe('folders');
            await flush();
            nextIteration([fastForward('e-0')]);
            await tick();

            nextIteration([treeRemove(OWN)]);
            client.iterateEvents.mockImplementationOnce(() =>
                (async function* () {
                    events.stop();
                    yield fastForward('e-9');
                })()
            );
            await tick();

            expect(onEvent).not.toHaveBeenCalledWith(expect.objectContaining({ type: DriveEventType.TreeRefresh }));
        });

        it('stops polling the own scope when it is not accessible from the latest event either', async () => {
            const { events, scheduler, onEvent, tick, nextIteration } = setup();
            events.subscribe('folders');
            await flush();
            nextIteration([fastForward('e-0')]);
            await tick();

            nextIteration([treeRemove(OWN)]);
            nextIteration([new UnsubscribeFromEventsSourceError('Not found')]);
            await tick();
            await flush();

            expect(onEvent).not.toHaveBeenCalledWith(expect.objectContaining({ type: DriveEventType.TreeRefresh }));
            expect(scheduler.removeScope).toHaveBeenCalledWith(OWN);
        });

        it('stops polling and reports once when the own scope is not accessible on the first poll', async () => {
            const { events, scheduler, tick, nextIteration, cursorsUsed } = setup();
            events.subscribe('folders');
            await flush();

            nextIteration([new UnsubscribeFromEventsSourceError('Not found')]);
            await tick();
            await flush();

            expect(sendErrorReport).toHaveBeenCalledTimes(1);
            expect(metrics.drive_sync_errors_total.increment).not.toHaveBeenCalled();
            expect(scheduler.removeScope).toHaveBeenCalledWith(OWN);

            await tick();
            expect(cursorsUsed()).toEqual([undefined]);
            expect(sendErrorReport).toHaveBeenCalledTimes(1);
        });

        it('stops polling another scope not accessible on the first poll without reporting it', async () => {
            const { events, scheduler, tick, nextIteration } = setup();
            events.subscribe('folders', SHARED);
            await flush();

            nextIteration([new UnsubscribeFromEventsSourceError('Not found')]);
            await tick(SHARED);
            await flush();

            expect(sendErrorReport).not.toHaveBeenCalled();
            expect(scheduler.removeScope).toHaveBeenCalledWith(SHARED);
        });

        it('stops polling another scope the user is not allowed to list anymore, without reporting it', async () => {
            const { events, client, scheduler, tick, nextIteration } = setup();
            events.subscribe('folders', SHARED);
            await flush();
            nextIteration([fastForward('shared-0', SHARED)]);
            await tick(SHARED);

            // The owner removed the user's access: the next poll, from a cursor, is refused.
            nextIteration([
                new ValidationError(
                    'You do not have any share memberships in this volume',
                    API_CUSTOM_ERROR_CODES.NOT_ALLOWED
                ),
            ]);
            await tick(SHARED);
            await flush();

            expect(sendErrorReport).not.toHaveBeenCalled();
            expect(metrics.drive_sync_errors_total.increment).not.toHaveBeenCalled();
            expect(scheduler.removeScope).toHaveBeenCalledWith(SHARED);

            await tick(SHARED);
            expect(client.iterateEvents).toHaveBeenCalledTimes(2);
        });

        it('keeps polling and reporting another scope on other validation errors', async () => {
            const { events, scheduler, tick, nextIteration } = setup();
            events.subscribe('folders', SHARED);
            await flush();

            nextIteration([new ValidationError('Invalid value', 2001)]);
            await tick(SHARED);
            await flush();

            expect(sendErrorReport).toHaveBeenCalledTimes(1);
            expect(scheduler.removeScope).not.toHaveBeenCalled();
        });

        it('keeps polling and reporting the own scope when it is not allowed', async () => {
            const { events, scheduler, tick, nextIteration } = setup();
            events.subscribe('folders');
            await flush();

            nextIteration([new ValidationError('Not allowed', API_CUSTOM_ERROR_CODES.NOT_ALLOWED)]);
            await tick();
            await flush();

            expect(sendErrorReport).toHaveBeenCalledTimes(1);
            expect(scheduler.removeScope).not.toHaveBeenCalled();
        });

        it('stops polling another scope the user lost access to until it is subscribed again', async () => {
            const { events, scheduler, tick, nextIteration, setVisible } = setup();
            events.subscribe('folders', SHARED);
            await flush();

            nextIteration([treeRemove(SHARED)]);
            await tick(SHARED);
            await flush();
            expect(sendErrorReport).not.toHaveBeenCalled();
            expect(scheduler.removeScope).toHaveBeenCalledWith(SHARED);

            // Not added back while the same contexts are there.
            await setVisible(false);
            await setVisible(true);
            expect(scheduler.addScope.mock.calls.filter(([scope]) => scope === SHARED)).toHaveLength(1);

            events.unsubscribe('folders', SHARED);
            await flush();
            events.subscribe('folders', SHARED);
            await flush();
            expect(scheduler.addScope.mock.calls.filter(([scope]) => scope === SHARED)).toHaveLength(2);
        });
    });

    describe('listeners with their own cursor', () => {
        const makeListener = (cursor?: string, treeEventScopeId = OWN) => ({
            id: 'search',
            treeEventScopeId,
            cursor,
            onEvent: vi.fn(async (_event: DriveEvent) => {}),
        });

        it('gives the own scope refresh to listeners, with the latest event ID', async () => {
            const { events, tick, nextIteration } = setup();
            const listener = makeListener();
            events.addListener(listener);
            await flush();
            nextIteration([fastForward('e-0')]);
            await tick();

            nextIteration([treeRemove(OWN)]);
            nextIteration([fastForward('e-9')]);
            await tick();

            expect(listener.onEvent).toHaveBeenLastCalledWith(
                expect.objectContaining({ type: DriveEventType.TreeRefresh, eventId: 'e-9' })
            );
        });

        it('refreshes a listener once when its catch-up and the shared poll both lose the cursor', async () => {
            const { events, tick, nextIteration } = setup();
            events.subscribe('folders');
            await flush();
            nextIteration([fastForward('e-0')]);
            await tick();

            const listener = makeListener('old-cursor');
            // Catch-up from the listener's cursor, then the shared poll from e-0.
            nextIteration([treeRemove(OWN)]);
            nextIteration([treeRemove(OWN)]);
            nextIteration([fastForward('e-9')]);
            events.addListener(listener);
            await flush();
            await tick();

            const refreshes = listener.onEvent.mock.calls.filter(
                ([event]) => event.type === DriveEventType.TreeRefresh
            );
            expect(refreshes).toHaveLength(1);
        });

        it('catches up from its cursor alone, then gets the events with everyone', async () => {
            const { events, onEvent, tick, nextIteration, cursorsUsed } = setup();
            events.subscribe('folders');
            await flush();
            nextIteration([fastForward('e-5')]);
            await tick();

            const listener = makeListener('e-2');
            nextIteration([nodeEvent('e-3'), nodeEvent('e-4'), nodeEvent('e-5')]);
            events.addListener(listener);
            // Joins the catch-up poll started by addListener.
            await events.pollNow();

            expect(listener.onEvent.mock.calls.map(([event]) => event.eventId)).toEqual(['e-3', 'e-4', 'e-5']);
            expect(onEvent.mock.calls.map(([event]) => event.eventId)).toEqual(['e-5']);

            nextIteration([nodeEvent('e-6')]);
            await tick();

            expect(listener.onEvent).toHaveBeenLastCalledWith(expect.objectContaining({ eventId: 'e-6' }));
            expect(onEvent).toHaveBeenLastCalledWith(expect.objectContaining({ eventId: 'e-6' }));
            const cursors = cursorsUsed();
            // Catches up once from its own cursor, all other polls use the shared one.
            expect(cursors.filter((cursor) => cursor === 'e-2')).toHaveLength(1);
            expect(cursors.slice(2).every((cursor) => cursor === 'e-5')).toBe(true);
        });

        it('gets each deletion with its own ID while the app gets them in one batch', async () => {
            const { events, onEvent, tick, nextIteration } = setup();
            events.subscribe('folders');
            await flush();
            nextIteration([fastForward('e-0')]);
            await tick();
            const listener = makeListener();
            events.addListener(listener);
            await flush();

            nextIteration([deletion('a'), deletion('b'), nodeEvent('c')]);
            await tick();

            expect(listener.onEvent.mock.calls.map(([event]) => event)).toEqual([
                deletion('a'),
                deletion('b'),
                nodeEvent('c'),
            ]);
            expect(onEvent.mock.calls.slice(1).map(([event]) => event)).toEqual([
                { type: DriveEventType.NodeDeleted, nodeUids: ['a', 'b'], eventId: 'b' },
                nodeEvent('c'),
            ]);
        });

        it('keeps the own scope polled like a context', async () => {
            const { events, scheduler } = setup();

            events.addListener(makeListener());
            await flush();
            expect(scheduler.addScope).toHaveBeenCalledWith(OWN);

            events.removeListener('search');
            await flush();
            expect(scheduler.removeScope).toHaveBeenCalledWith(OWN);
        });

        it('resumes catching up from where it failed', async () => {
            const { events, tick, nextIteration, cursorsUsed } = setup();
            const listener = makeListener('e-2');
            nextIteration([nodeEvent('e-3'), new ConnectionError('Offline')]);
            events.addListener(listener);
            await flush();

            await tick();
            await tick();

            // The shared poll still runs after the failed catch-up, then
            // continues from where the catch-up ended.
            expect(cursorsUsed()).toEqual(['e-2', undefined, 'e-3', 'e-3']);
            expect(sendErrorReport).toHaveBeenCalledTimes(1);
        });

        it('continues the shared poll from where the catch-up ended when it has no cursor yet', async () => {
            const { events, tick, nextIteration, cursorsUsed } = setup();
            const listener = makeListener('c-0');
            nextIteration([nodeEvent('e-1')]);
            events.addListener(listener);
            await flush();

            await tick();

            expect(cursorsUsed()).toEqual(['c-0', 'e-1']);
            expect(listener.onEvent.mock.calls.map(([event]) => event.type)).toEqual([DriveEventType.NodeUpdated]);
        });

        it('refreshes a listener whose saved cursor is invalid, once, and keeps the events of the app', async () => {
            const { events, client, onEvent, tick, nextIteration, cursorsUsed } = setup();
            events.subscribe('folders');
            await flush();
            nextIteration([fastForward('e-5')]);
            await tick();
            const listener = makeListener('invalid-cursor');
            client.iterateEvents.mockImplementation((_scope, cursor) =>
                cursor === 'invalid-cursor' ? iterate([new ValidationError('Invalid cursor')]) : iterate([])
            );
            events.addListener(listener);
            await flush();

            nextIteration([nodeEvent('e-6')]);
            await tick();
            await tick();

            expect(listener.onEvent.mock.calls.map(([event]) => [event.type, event.eventId])).toEqual([
                [DriveEventType.TreeRefresh, 'e-5'],
                [DriveEventType.NodeUpdated, 'e-6'],
            ]);
            expect(onEvent).toHaveBeenLastCalledWith(expect.objectContaining({ eventId: 'e-6' }));
            expect(cursorsUsed().filter((cursor) => cursor === 'invalid-cursor')).toHaveLength(1);
            expect(sendErrorReport).toHaveBeenCalledTimes(1);
        });

        it('refreshes a listener whose saved cursor is not accessible, without stopping the own scope', async () => {
            const { events, client, onEvent, scheduler, tick, cursorsUsed } = setup();
            const listener = makeListener('unknown-cursor');
            client.iterateEvents.mockImplementation((_scope, cursor) => {
                if (cursor === 'unknown-cursor') {
                    return iterate([treeRemove(OWN)]);
                }
                return iterate(cursor === undefined ? [fastForward('e-latest')] : [nodeEvent('e-1')]);
            });
            events.addListener(listener);
            await flush();

            await tick();

            expect(listener.onEvent.mock.calls.map(([event]) => [event.type, event.eventId])).toEqual([
                [DriveEventType.TreeRefresh, 'e-latest'],
                [DriveEventType.NodeUpdated, 'e-1'],
            ]);
            expect(onEvent).toHaveBeenCalledWith(expect.objectContaining({ eventId: 'e-1' }));
            expect(cursorsUsed()).toEqual(['unknown-cursor', undefined, 'e-latest']);
            expect(scheduler.removeScope).not.toHaveBeenCalled();
            expect(sendErrorReport).toHaveBeenCalledTimes(1);
        });

        it('loses the own scope once when refreshing a listener finds it not accessible', async () => {
            const { events, onEvent, scheduler, tick, nextIteration, cursorsUsed } = setup();
            const listener = makeListener('unknown-cursor');
            events.addListener(listener);
            await flush();

            nextIteration([treeRemove(OWN)]);
            nextIteration([new UnsubscribeFromEventsSourceError('Not found')]);
            await tick();
            await flush();

            expect(listener.onEvent.mock.calls.map(([event]) => event.type)).toEqual([DriveEventType.TreeRemove]);
            expect(onEvent).not.toHaveBeenCalled();
            expect(scheduler.removeScope).toHaveBeenCalledWith(OWN);
            // No shared poll after the scope is lost.
            expect(cursorsUsed()).toEqual(['unknown-cursor', undefined]);
            // The refused cursor and the lost scope, not a sync failure.
            expect(sendErrorReport).toHaveBeenCalledTimes(2);
            expect(metrics.drive_sync_errors_total.increment).not.toHaveBeenCalled();
        });

        it('keeps the events of the app when the latest event ID fails to load for a listener', async () => {
            const { events, onEvent, tick, nextIteration, cursorsUsed } = setup();
            const listener = makeListener('unknown-cursor');
            events.addListener(listener);
            await flush();

            nextIteration([treeRemove(OWN)]);
            nextIteration([new ConnectionError('Offline')]);
            nextIteration([fastForward('e-1')]);
            await tick();
            await tick();

            expect(onEvent).toHaveBeenCalledWith(expect.objectContaining({ eventId: 'e-1' }));
            // The listener retries its own cursor at the next poll.
            expect(cursorsUsed().slice(0, 4)).toEqual(['unknown-cursor', undefined, undefined, 'unknown-cursor']);
        });

        it('aborts the refresh of a listener when stopped', async () => {
            const { events, client, tick, nextIteration } = setup();
            const listener = makeListener('unknown-cursor');
            events.addListener(listener);
            await flush();

            nextIteration([treeRemove(OWN)]);
            client.iterateEvents.mockImplementationOnce((_scope, _cursor, signal) =>
                (async function* () {
                    events.stop();
                    signal?.throwIfAborted();
                    yield fastForward('e-9');
                })()
            );
            await tick();

            expect(listener.onEvent).not.toHaveBeenCalled();
            expect(client.iterateEvents).toHaveBeenCalledTimes(2);
            // Only the refused cursor.
            expect(sendErrorReport).toHaveBeenCalledTimes(1);
        });

        it('stops delivering to a listener removed during its catch-up', async () => {
            const { events, tick, nextIteration } = setup();
            const listener = makeListener('e-0');
            listener.onEvent.mockImplementationOnce(async () => {
                events.removeListener('search');
            });
            nextIteration([nodeEvent('e-1'), nodeEvent('e-2')]);
            events.subscribe('folders');
            events.addListener(listener);
            await flush();

            await tick();

            expect(listener.onEvent.mock.calls.map(([event]) => event.eventId)).toEqual(['e-1']);
        });

        it('gives the removal of the own scope to listeners, whatever their cursor', async () => {
            const { events, onEvent, scheduler, tick, nextIteration } = setup();
            const listener = makeListener('e-2');
            nextIteration([nodeEvent('e-3')]);
            nextIteration([treeRemove(OWN)]);
            // Not accessible from the latest event either.
            nextIteration([new UnsubscribeFromEventsSourceError('Not found')]);
            events.addListener(listener);
            await flush();
            await tick();
            await flush();

            expect(listener.onEvent).toHaveBeenLastCalledWith(
                expect.objectContaining({ type: DriveEventType.TreeRemove })
            );
            expect(onEvent).not.toHaveBeenCalled();
            expect(scheduler.removeScope).toHaveBeenCalledWith(OWN);
        });

        it('ignores listeners of another scope', async () => {
            const { events, client, tick } = setup();
            const listener = makeListener('e-2', SHARED);
            events.addListener(listener);
            await flush();
            await tick();

            expect(client.iterateEvents).not.toHaveBeenCalledWith(SHARED, expect.anything(), expect.anything());
            expect(listener.onEvent).not.toHaveBeenCalled();
            expect(sendErrorReport).toHaveBeenCalled();
        });

        it('ignores listeners of another scope without a cursor too', async () => {
            const { events, tick, nextIteration } = setup();
            events.subscribe('folders');
            const listener = makeListener(undefined, SHARED);
            events.addListener(listener);
            await flush();

            nextIteration([nodeEvent('e-1')]);
            await tick();

            expect(listener.onEvent).not.toHaveBeenCalled();
            expect(sendErrorReport).toHaveBeenCalledTimes(1);
        });

        it('returns the latest event ID without delivering events', async () => {
            const { events, onEvent, nextIteration } = setup();
            nextIteration([fastForward('e-latest')]);

            await expect(events.getLatestEventId(OWN)).resolves.toBe('e-latest');
            expect(onEvent).not.toHaveBeenCalled();
        });
    });

    describe('stop', () => {
        it('aborts the running poll without reporting it and removes the scopes', async () => {
            const { events, client, scheduler, tick } = setup();
            events.subscribe('folders');
            await flush();

            let signal: AbortSignal | undefined;
            client.iterateEvents.mockImplementationOnce((_scope, _cursor, abortSignal) =>
                (async function* () {
                    signal = abortSignal;
                    await new Promise<void>((_resolve, reject) => {
                        abortSignal?.addEventListener('abort', () => reject(new AbortError('Aborted')));
                    });
                    yield fastForward('e-0');
                })()
            );
            const poll = tick();
            await flush();

            events.stop();
            await poll;
            await flush();

            expect(signal?.aborted).toBe(true);
            expect(sendErrorReport).not.toHaveBeenCalled();
            expect(scheduler.removeScope).toHaveBeenCalledWith(OWN);
        });

        it('ignores ticks, subscriptions and visibility changes after stop', async () => {
            const { events, client, scheduler, tick, setVisible } = setup();
            events.subscribe('folders');
            await flush();

            events.stop();
            events.subscribe('trash');
            await setVisible(false);
            await setVisible(true);
            await tick();
            await events.pollNow();
            await flush();

            expect(client.iterateEvents).not.toHaveBeenCalled();
            expect(scheduler.addScope).toHaveBeenCalledTimes(1);
        });
    });
});
