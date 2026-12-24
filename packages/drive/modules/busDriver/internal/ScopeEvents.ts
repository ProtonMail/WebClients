import type { DriveEvent, EventScheduler, ProtonDriveClient } from '@protontech/drive-sdk';
// Not exported from the SDK root. Imported, not matched by name: the
// production build renames classes.
import { UnsubscribeFromEventsSourceError } from '@protontech/drive-sdk/dist/internal/events/interface';

import metrics from '@proton/metrics/metricsInstance';
import { API_CUSTOM_ERROR_CODES } from '@proton/shared/lib/errors';
import {
    getVisibilityStateSingleton,
    isVisible as isDocumentVisible,
} from '@proton/shared/lib/eventManager/VisibilityState';

import {
    AbortError,
    ConnectionError,
    DriveEventType,
    IntegrityError,
    ServerError,
    ValidationError,
} from '../../../sdk';
import { logging } from '../../logging';
import { sendErrorReport } from './errorHandling';

const logger = logging.getLogger('bus-driver-scope-events');

export type ScopeEventsClient = Pick<ProtonDriveClient, 'getEventScheduler' | 'iterateEvents'>;

type Scheduler = Pick<EventScheduler, 'addScope' | 'removeScope' | 'setForeground'>;

export type SyncErrorShareType = 'main' | 'photo';

type DeletedNodes = { type: DriveEventType.NodeDeleted; nodeUids: string[]; eventId: string };
export type ScopeEvent = DriveEvent | DeletedNodes;

// Bound memory and deliver progress even while the SDK keeps fetching more pages.
const MAX_DELETIONS_PER_BATCH = 500;

// The cursor advances only after delivery, so an interrupted poll retries pending deletions.
async function* batchDeletions(events: AsyncIterable<DriveEvent>): AsyncGenerator<ScopeEvent> {
    let pending: DeletedNodes | undefined;
    for await (const event of events) {
        if (event.type === DriveEventType.NodeDeleted) {
            pending ??= { type: event.type, nodeUids: [], eventId: event.eventId };
            pending.nodeUids.push(event.nodeUid);
            pending.eventId = event.eventId;
            if (pending.nodeUids.length === MAX_DELETIONS_PER_BATCH) {
                yield pending;
                pending = undefined;
            }
            continue;
        }
        if (pending) {
            yield pending;
            pending = undefined;
        }
        yield event;
    }
    if (pending) {
        yield pending;
    }
}

/** Whether the user is on the page. Polling pauses while it isn't. */
export type PageVisibility = {
    isVisible: () => boolean;
    onChange: (listener: () => void) => () => void;
};

const documentVisibility: PageVisibility = {
    isVisible: () => typeof document === 'undefined' || isDocumentVisible(),
    onChange: (listener) =>
        typeof document === 'undefined' ? () => {} : getVisibilityStateSingleton().subscribe(() => listener()),
};

/**
 * How long the page stays hidden before polling pauses. Quick tab switches
 * neither remove nor add back scopes, so they don't poll right away.
 */
export const PAUSE_WHEN_HIDDEN_AFTER_MS = 30 * 1000;

type Options = {
    client: ScopeEventsClient;
    getOwnTreeEventScopeId: () => Promise<string>;
    onEvent: (event: ScopeEvent) => Promise<void>;
    syncErrorShareType: SyncErrorShareType;
    visibility?: PageVisibility;
    pauseWhenHiddenAfterMs?: number;
};

// Key of the client's own scope (My files, or the photos one) before its ID is known.
const OWN_SCOPE = Symbol('own scope');

type ScopeKey = string | typeof OWN_SCOPE;

/**
 * Polls the event scopes of one SDK client while contexts need them and the
 * page is visible.
 *
 * - The own scope (My files, or the photos one) is polled at the SDK's
 *   foreground rate, every 30s.
 * - Another scope (an open shared folder or album) is put in the foreground
 *   too, so it's polled every 30s while it's open.
 *   The SDK keeps only one shared scope in the foreground per client:
 *   putting one there sends the others to the background (every 10 min).
 * - Once the page has stayed hidden for PAUSE_WHEN_HIDDEN_AFTER_MS, no scope
 *   is polled. A scope subscribed then without a cursor is polled once,
 *   outside the scheduler, to get its starting cursor. Showing the page again
 *   polls every needed scope right away, from its cursor.
 *
 * The SDK scheduler decides when to poll and the SDK API layer retries
 * failed requests, so a failed poll is only reported and the next one retries.
 *
 * The cursor (last processed event ID) of each scope is kept in memory for
 * the session.
 */
export class ScopeEvents {
    private readonly client: ScopeEventsClient;

    private readonly getOwnTreeEventScopeIdFromClient: () => Promise<string>;

    private readonly onEvent: (event: ScopeEvent) => Promise<void>;

    private readonly syncErrorShareType: SyncErrorShareType;

    private readonly visibility: PageVisibility;

    private readonly stopListeningToVisibility: () => void;

    private readonly pauseWhenHiddenAfterMs: number;

    // Polling is paused: the page has stayed hidden long enough.
    private isPaused = false;

    private pauseTimeout: ReturnType<typeof setTimeout> | undefined;

    private contexts = new Map<ScopeKey, Set<string>>();

    // Scheduler and own scope are resolved once, retried on the next change
    // or poll if it failed.
    private setup: Promise<{ scheduler: Scheduler; ownTreeEventScopeId: string }> | undefined;

    // Known once the setup succeeded.
    private ownTreeEventScopeId: string | undefined;

    // Scopes added to the scheduler, which polls them.
    private polled = new Set<string>();

    // Scopes put in the foreground right after being added, while the
    // scheduler calls back synchronously.
    private addedToForeground = new Set<string>();

    // Scopes the user lost access to: not polled again until every context
    // left them.
    private accessLost = new Set<string>();

    private cursors = new Map<string, string>();

    private polls = new Map<string, { running: Promise<void>; rerunRequested: boolean }>();

    private syncing: Promise<void> | undefined;

    private syncRequested = false;

    private readonly abortController = new AbortController();

    private stopped = false;

    constructor({
        client,
        getOwnTreeEventScopeId,
        onEvent,
        syncErrorShareType,
        visibility = documentVisibility,
        pauseWhenHiddenAfterMs = PAUSE_WHEN_HIDDEN_AFTER_MS,
    }: Options) {
        this.client = client;
        this.getOwnTreeEventScopeIdFromClient = getOwnTreeEventScopeId;
        this.onEvent = onEvent;
        this.syncErrorShareType = syncErrorShareType;
        this.visibility = visibility;
        this.pauseWhenHiddenAfterMs = pauseWhenHiddenAfterMs;
        this.stopListeningToVisibility = visibility.onChange(() => this.onVisibilityChange());
        // A page opened hidden (e.g. in a background tab) is paused right away.
        this.isPaused = !visibility.isVisible();
    }

    /**
     * Polls the scope while at least one context needs it. Without a scope,
     * it's the client's own scope.
     */
    subscribe(context: string, treeEventScopeId?: string) {
        if (this.stopped) {
            return;
        }
        const key = treeEventScopeId ?? OWN_SCOPE;
        const contexts = this.contexts.get(key) ?? new Set();
        contexts.add(context);
        this.contexts.set(key, contexts);
        void this.sync();
    }

    unsubscribe(context: string, treeEventScopeId?: string) {
        const key = treeEventScopeId ?? OWN_SCOPE;
        const contexts = this.contexts.get(key);
        if (!contexts?.delete(context)) {
            return;
        }
        if (contexts.size === 0) {
            this.contexts.delete(key);
        }
        void this.sync();
    }

    /**
     * Polls the own scope right away, e.g. on user request. Does nothing if
     * no context needs it or polling is paused.
     */
    async pollNow(): Promise<void> {
        if (this.stopped || !this.contexts.has(OWN_SCOPE)) {
            return;
        }
        let ownTreeEventScopeId: string;
        try {
            ({ ownTreeEventScopeId } = await this.getSetup());
        } catch {
            // Reported by the sync below, which tries again.
            await this.sync();
            return;
        }
        if (this.polled.has(ownTreeEventScopeId)) {
            await this.poll(ownTreeEventScopeId);
            return;
        }
        // Adding the scope polls it right away.
        await this.sync();
    }

    /**
     * Whether the scope is the client's own scope. False until it is known.
     */
    isOwnScope(treeEventScopeId: string): boolean {
        return this.ownTreeEventScopeId !== undefined && this.ownTreeEventScopeId === treeEventScopeId;
    }

    /**
     * Stops polling for good and aborts the polls in progress. Used when the
     * session ends: a new instance is created for the next session.
     */
    stop() {
        this.stopped = true;
        this.contexts.clear();
        this.abortController.abort();
        this.stopListeningToVisibility();
        clearTimeout(this.pauseTimeout);
        void this.sync();
    }

    // Pauses polling once the page has stayed hidden for a while, resumes it
    // as soon as the page is visible.
    private onVisibilityChange() {
        if (this.stopped) {
            return;
        }
        if (this.visibility.isVisible()) {
            clearTimeout(this.pauseTimeout);
            this.pauseTimeout = undefined;
            if (this.isPaused) {
                this.isPaused = false;
                void this.sync();
            }
            return;
        }
        if (this.isPaused || this.pauseTimeout) {
            return;
        }
        this.pauseTimeout = setTimeout(() => {
            this.pauseTimeout = undefined;
            this.isPaused = true;
            void this.sync();
        }, this.pauseWhenHiddenAfterMs);
    }

    private getSetup() {
        if (!this.setup) {
            const setup = Promise.all([
                this.client.getEventScheduler((treeEventScopeId) => this.onScheduled(treeEventScopeId)),
                this.getOwnTreeEventScopeIdFromClient(),
            ]).then(([scheduler, ownTreeEventScopeId]) => {
                this.ownTreeEventScopeId = ownTreeEventScopeId;
                return { scheduler, ownTreeEventScopeId };
            });
            setup.catch(() => {
                if (this.setup === setup) {
                    this.setup = undefined;
                }
            });
            this.setup = setup;
        }
        return this.setup;
    }

    // Brings the scheduler in line with the contexts and the pause.
    // One sync at a time; a change meanwhile syncs once more after it.
    private sync(): Promise<void> {
        if (this.syncing) {
            this.syncRequested = true;
            return this.syncing;
        }
        const syncing = (async () => {
            do {
                this.syncRequested = false;
                await this.syncScheduler();
            } while (this.syncRequested);
        })().finally(() => {
            this.syncing = undefined;
        });
        this.syncing = syncing;
        return syncing;
    }

    private async syncScheduler() {
        if (this.contexts.size === 0 && this.polled.size === 0) {
            this.accessLost.clear();
            return;
        }
        let scheduler: Scheduler;
        let ownTreeEventScopeId: string;
        try {
            ({ scheduler, ownTreeEventScopeId } = await this.getSetup());
        } catch (error) {
            sendErrorReport(error);
            return;
        }

        const subscribed = new Set(
            [...this.contexts.keys()].map((key) => (key === OWN_SCOPE ? ownTreeEventScopeId : key))
        );
        for (const treeEventScopeId of [...this.accessLost]) {
            if (!subscribed.has(treeEventScopeId)) {
                this.accessLost.delete(treeEventScopeId);
            }
        }

        const toPoll =
            this.stopped || this.isPaused
                ? new Set<string>()
                : new Set([...subscribed].filter((treeEventScopeId) => !this.accessLost.has(treeEventScopeId)));

        for (const treeEventScopeId of [...this.polled]) {
            if (!toPoll.has(treeEventScopeId)) {
                this.polled.delete(treeEventScopeId);
                // A poll in progress ends normally, the scheduler doesn't plan another.
                scheduler.removeScope(treeEventScopeId);
            }
        }
        for (const treeEventScopeId of toPoll) {
            if (this.polled.has(treeEventScopeId)) {
                continue;
            }
            this.polled.add(treeEventScopeId);
            // Polls right away.
            scheduler.addScope(treeEventScopeId);
            if (treeEventScopeId !== ownTreeEventScopeId) {
                // Other scopes start in the background (every 10 min). In the
                // foreground, the SDK polls again right away: that poll is
                // skipped, addScope's has just started.
                this.addedToForeground.add(treeEventScopeId);
                scheduler.setForeground(treeEventScopeId);
                this.addedToForeground.delete(treeEventScopeId);
            }
        }

        if (!this.stopped && this.isPaused) {
            // A scope subscribed while the page is hidden still gets its
            // starting cursor, without the scheduler, so that the changes
            // made until the page is shown are delivered then.
            for (const treeEventScopeId of subscribed) {
                if (
                    !this.accessLost.has(treeEventScopeId) &&
                    !this.cursors.has(treeEventScopeId) &&
                    !this.polls.has(treeEventScopeId)
                ) {
                    void this.poll(treeEventScopeId);
                }
            }
        }
    }

    // Called by the SDK scheduler, must never reject.
    private onScheduled(treeEventScopeId: string): Promise<void> {
        if (this.stopped || !this.polled.has(treeEventScopeId)) {
            return Promise.resolve();
        }
        if (this.addedToForeground.has(treeEventScopeId)) {
            // The SDK plans the next poll once this one ends.
            return this.polls.get(treeEventScopeId)?.running ?? Promise.resolve();
        }
        return this.poll(treeEventScopeId);
    }

    // Only one poll per scope at a time. A poll asked for meanwhile runs once
    // the current one ends, so that it gets the latest events.
    private poll(treeEventScopeId: string): Promise<void> {
        const current = this.polls.get(treeEventScopeId);
        if (current) {
            current.rerunRequested = true;
            return current.running;
        }
        const state = { running: Promise.resolve(), rerunRequested: false };
        state.running = (async () => {
            do {
                state.rerunRequested = false;
                await this.processEvents(treeEventScopeId);
            } while (state.rerunRequested && this.polled.has(treeEventScopeId) && !this.stopped);
        })().finally(() => {
            this.polls.delete(treeEventScopeId);
        });
        this.polls.set(treeEventScopeId, state);
        return state.running;
    }

    private async processEvents(treeEventScopeId: string) {
        const signal = this.abortController.signal;
        try {
            const { ownTreeEventScopeId } = await this.getSetup();
            const isOwnScope = treeEventScopeId === ownTreeEventScopeId;
            const cursor = this.cursors.get(treeEventScopeId);
            const events = this.client.iterateEvents(treeEventScopeId, cursor, signal);
            for await (const event of batchDeletions(events)) {
                if (signal.aborted) {
                    return;
                }
                if (event.type === DriveEventType.TreeRemove) {
                    this.loseAccess(treeEventScopeId, isOwnScope);
                    return;
                }
                // A failing listener must not block the others, nor stop
                // the cursor: the event would be delivered again forever.
                try {
                    await this.onEvent(event);
                } catch (error) {
                    sendErrorReport(error);
                }
                this.cursors.set(treeEventScopeId, event.eventId);
            }
        } catch (error) {
            if (error instanceof AbortError || signal.aborted) {
                return;
            }
            const ownTreeEventScopeId = await this.setup
                ?.then((setup) => setup.ownTreeEventScopeId)
                .catch(() => undefined);
            // Without a cursor, the SDK throws this instead of yielding
            // TreeRemove when the scope isn't accessible.
            if (error instanceof UnsubscribeFromEventsSourceError) {
                this.loseAccess(treeEventScopeId, treeEventScopeId === ownTreeEventScopeId);
                return;
            }
            // From a cursor, a shared scope whose access was removed is
            // refused instead (no membership in it anymore). The own scope
            // can't lose its membership: such an error there is reported.
            if (treeEventScopeId !== ownTreeEventScopeId && isNotAllowedError(error)) {
                this.loseAccess(treeEventScopeId, false);
                return;
            }
            logger.warn('Failed to process events');
            metrics.drive_sync_errors_total.increment({
                type: getSyncErrorType(error),
                shareType: treeEventScopeId === ownTreeEventScopeId ? this.syncErrorShareType : 'shared',
            });
            sendErrorReport(error);
        }
    }

    // The user can't access the scope anymore: expected for a shared one
    // (unshared, deleted), not for the own one. Not polled again until every
    // context left it.
    private loseAccess(treeEventScopeId: string, isOwnScope: boolean) {
        if (isOwnScope) {
            sendErrorReport(new Error('Own scope events are not accessible anymore'));
        }
        this.accessLost.add(treeEventScopeId);
        this.cursors.delete(treeEventScopeId);
        void this.sync();
    }
}

function isNotAllowedError(error: unknown) {
    return error instanceof ValidationError && error.code === API_CUSTOM_ERROR_CODES.NOT_ALLOWED;
}

function getSyncErrorType(error: unknown): '4xx' | '5xx' | 'network_error' | 'integrity_error' | 'unknown' {
    if (error instanceof ConnectionError) {
        return 'network_error';
    }
    if (error instanceof IntegrityError) {
        return 'integrity_error';
    }
    if (error instanceof ValidationError) {
        return '4xx';
    }
    if (error instanceof ServerError && error.statusCode) {
        if (error.statusCode >= 400 && error.statusCode < 500) {
            return '4xx';
        }
        if (error.statusCode >= 500) {
            return '5xx';
        }
    }
    return 'unknown';
}
