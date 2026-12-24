import type { CoreApiEvent } from '@protontech/drive-sdk';

import type { EventManager } from '@proton/shared/lib/eventManager/eventManager';
import { wait } from '@proton/shared/lib/helpers/promise';
import { getItem } from '@proton/shared/lib/helpers/storage';

import { DriveEventType, getDrive, getDriveForPhotos } from '../../../sdk';
import { logging } from '../../logging';
import {
    type BusDriverClient,
    type BusDriverEvent,
    type BusDriverEventListener,
    type BusDriverEventMap,
    BusDriverEventName,
    SdkClient,
    type SdkClientName,
} from './BusDriverTypes';
import { type ScopeEvent, ScopeEvents, type ScopeEventsListener } from './ScopeEvents';
import { sendErrorReport } from './errorHandling';

const logger = logging.getLogger('bus-driver');
const logDebug = (label: string, rest: string | Record<string, unknown> = '') => {
    logger.debug(`${label}: ${JSON.stringify(rest)}`);
};
const logWarning = (label: string, rest: string | Record<string, unknown> = '') => {
    logger.warn(`${label}: ${JSON.stringify(rest)}`);
};

/**
 * BusDriver - Provides a centralized and type-safe way to emit and listen to application events.
 *
 * Provides a centralized way to emit and listen to folder-related actions throughout the application.
 * Each event type has a specific shape that is enforced at compile time.
 *
 * @example
 * // Basic usage with the singleton instance
 * import { getBusDriver, BusDriverEventName } from './BusDriver';
 *
 * const eventBus = getBusDriver();
 *
 * // Subscribe to specific events
 * eventBus.subscribe(BusDriverEventName.TRASH_NODES_OPTIMISTIC, (event) => {
 *    event.uids.forEach((uid) => {
 *        useFolderStore.getState().removeItem(uid);
 *    });
 * });
 *
 * // Subscribe to all events
 * eventBus.subscribe(BusDriverEventName.ALL, (event) => {
 *     switch (event.type) {
 *         case BusDriverEventName.TRASH_NODES_OPTIMISTIC:
 *             event.uids.forEach((uid) => {
 *                 useFolderStore.getState().removeItem(uid);
 *             });
 *             break;
 *         case BusDriverEventName.CREATED_NODES:
 *             event.nodes.forEach((node) => {
 *                 useFolderStore.getState().addNode(node);
 *             });
 *             break;
 *     }
 * });
 *
 * // Later, unsubscribe
 * unsubscribe();
 *
 * // Emit events
 * eventBus.emit({
 *   type: BusDriverEventName.TRASH_NODES_OPTIMISTIC,
 *   uids: ['123', '456']
 * });
 *
 *
 * @example
 * // Different event types with their specific shapes
 * import { getBusDriver, BusDriverEventName } from './BusDriver';
 *
 * const eventBus = getBusDriver();
 *
 * // Trash items event
 * eventBus.emit({
 *   type: BusDriverEventName.TRASH_NODES_OPTIMISTIC,
 *   uids: ['1', '2']
 * });
 *
 * // Create nodes event
 * eventBus.emit({
 *   type: BusDriverEventName.CREATED_NODES,
 *   nodes: [getNodeEntity(maybeNode)]
 * });

 */
class BusDriver {
    private listeners = new Map<string, BusDriverEventListener<BusDriverEvent>[]>();

    // Event scopes polled through each SDK client: its own scope (My files,
    // or the photos one) and the open shared folder or album.
    private myFilesEvents: ScopeEvents | undefined;

    private myPhotosEvents: ScopeEvents | undefined;

    private driveEventSubscription:
        | {
              unsubscribeCoreEventManager: () => void;
              contexts: Set<string>;
          }
        | undefined;

    private debugMode: boolean;

    // TODO: Create an helper to get the value
    constructor() {
        const debugValue = getItem('proton-drive-debug', 'false');
        this.debugMode = debugValue === 'true';
    }

    async emit(event: BusDriverEvent, driveClient: BusDriverClient): Promise<void> {
        // Emit is called right away on the client side after the action is
        // performed. The listeners might fetch the latest data from the server
        // which is not replicated yet. We wait for a small delay that is not
        // noticeable to the user and solves majority of the cases. It is not
        // perfect and in the case of a longer delay, the user might see still
        // a stale data. API event eventually fixes the issue.
        // Example: transfer manager uploads file and emits the event, file
        // browser processes the event by loading the node metadata to show
        // the file in the list. However, the uploader just committed the file
        // to the server and the file is still draft in replicas. Not waiting
        // causes that the file is not visible and user needs to wait for the
        // API event.
        // 500ms looks as a good compromise, but can be tweaked if needed.
        await wait(500);

        await this.emitInternal(event, driveClient);
    }

    private async emitInternal(event: BusDriverEvent, driveClient: BusDriverClient): Promise<void> {
        const eventListeners = this.listeners.get(event.type) || [];
        const allEventListeners = this.listeners.get(BusDriverEventName.ALL) || [];

        const allListeners = [...eventListeners, ...allEventListeners];

        logger.debug(`Emitting action event ${event.type}`);

        // TODO: We need to verify the logic when we will have persisted storage
        await Promise.allSettled(
            allListeners.map(async (listener) => {
                try {
                    await listener(event, driveClient);
                } catch (error) {
                    sendErrorReport(error);
                }
            })
        );
    }

    /**
     * Subscribes a listener to a specific event type.
     *
     * @param eventType - The type of event to listen for
     * @param listener - The callback function to execute when the event is emitted
     * @returns A function that can be called to unsubscribe the listener
     */
    subscribe<K extends keyof BusDriverEventMap>(
        eventType: K,
        listener: (event: BusDriverEventMap[K], driveClient: BusDriverClient) => Promise<void>
    ): () => void {
        if (!this.listeners.has(eventType)) {
            this.listeners.set(eventType, []);
        }
        const listeners = this.listeners.get(eventType);
        if (listeners) {
            if (listeners.some((l) => l === listener)) {
                throw new Error(`The same event listener for ${eventType} event has been added twice`);
            }
            listeners.push(listener as BusDriverEventListener<BusDriverEvent>);
        }

        return () => this.unsubscribe(eventType, listener);
    }

    /**
     * Unsubscribes a listener from a specific event type.
     * This method is private and should only be called through the function returned by subscribe.
     *
     * @param eventType - The type of event to stop listening for
     * @param listener - The callback function to remove
     */
    private unsubscribe<K extends keyof BusDriverEventMap>(
        eventType: K,
        listener: (event: BusDriverEventMap[K], driveClient: BusDriverClient) => Promise<void>
    ): void {
        const eventListeners = this.listeners.get(eventType);
        if (eventListeners) {
            const index = eventListeners.indexOf(listener as BusDriverEventListener<BusDriverEvent>);
            if (index > -1) {
                eventListeners.splice(index, 1);
            }
        }
    }

    /**
     * Removes all listeners from all event types.
     * Useful for cleanup in tests or resetting the event bus state.
     */
    clear(): void {
        this.listeners.clear();
    }

    /**
     * Stops every listener and subscription of this instance (see `resetBusDriverForTest`).
     */
    dispose(): void {
        this.listeners.clear();
        this.driveEventSubscription?.unsubscribeCoreEventManager();
        this.driveEventSubscription = undefined;
        this.resetEvents();
    }

    /**
     * Subscribe to the events of My files.
     * They're polled while at least one context is subscribed and polling is not paused.
     * @param context - A unique context identifier (e.g., 'trashContainer', 'folderView')
     */
    async subscribeSdkEventsMyUpdates(context: string): Promise<void> {
        this.getMyFilesEvents().subscribe(context);
        if (this.debugMode) {
            logDebug('[BusDriver] Subscribed to my files events', { context });
        }
    }

    /**
     * Subscribe to the events of the user's photos.
     * @param context - A unique context identifier
     */
    async subscribePhotosEventsMyUpdates(context: string): Promise<void> {
        this.getMyPhotosEvents().subscribe(context);
        if (this.debugMode) {
            logDebug('[BusDriver] Subscribed to my photos events', { context });
        }
    }

    /**
     * Unsubscribe from my updates sdk events for a given context
     * @param context - The context identifier that was used when subscribing
     */
    async unsubscribeSdkEventsMyUpdates(context: string): Promise<void> {
        this.myFilesEvents?.unsubscribe(context);
        if (this.debugMode) {
            logDebug('[BusDriver] Unsubscribed from my files events', { context });
        }
    }

    /**
     * Unsubscribe from photo-sdk events for a given context
     */
    async unsubscribePhotosEventsMyUpdates(context: string): Promise<void> {
        this.myPhotosEvents?.unsubscribe(context);
        if (this.debugMode) {
            logDebug('[BusDriver] Unsubscribed from my photos events', { context });
        }
    }

    /**
     * Subscribe to the events of a scope of the drive client, e.g. an open shared folder.
     * It's polled every 30s while at least one context is subscribed and polling is not paused.
     * @param context - A unique context identifier
     */
    subscribeSdkEventsScope(treeEventScopeId: string, context: string) {
        this.getMyFilesEvents().subscribe(context, treeEventScopeId);
        if (this.debugMode) {
            logDebug('[BusDriver] Subscribed to scope events', { context, client: SdkClient.Drive });
        }
    }

    /**
     * Subscribe to the events of a scope of the photos client, e.g. an open shared album.
     * @param context - A unique context identifier
     */
    subscribePhotosEventsScope(treeEventScopeId: string, context: string) {
        this.getMyPhotosEvents().subscribe(context, treeEventScopeId);
        if (this.debugMode) {
            logDebug('[BusDriver] Subscribed to scope events', { context, client: SdkClient.Photos });
        }
    }

    /**
     * Unsubscribe from the events of a scope for a given context
     */
    async unsubscribeSdkEventsScope(
        treeEventScopeId: string,
        context: string,
        client: SdkClientName = SdkClient.Drive
    ): Promise<void> {
        (client === SdkClient.Drive ? this.myFilesEvents : this.myPhotosEvents)?.unsubscribe(context, treeEventScopeId);
        if (this.debugMode) {
            logDebug('[BusDriver] Unsubscribed from scope events', { context, client });
        }
    }

    /**
     * Adds a listener of My files with its own cursor. Used by the search
     * indexer, which resumes from its persisted cursor: it catches up alone,
     * then shares the polling of My files.
     */
    subscribeEventsConsumer(
        treeEventScopeId: string,
        consumer: Pick<ScopeEventsListener, 'id' | 'cursor' | 'onEvent'>
    ): void {
        this.getMyFilesEvents().addListener({ ...consumer, treeEventScopeId });
    }

    unsubscribeEventsConsumer(_treeEventScopeId: string, consumerId: string): void {
        this.myFilesEvents?.removeListener(consumerId);
    }

    /**
     * Returns the latest event ID of a drive scope without processing events.
     */
    async getLatestEventId(treeEventScopeId: string): Promise<string> {
        return this.getMyFilesEvents().getLatestEventId(treeEventScopeId);
    }

    /**
     * Polls the events of My files right away. Does nothing if nothing is
     * subscribed to them or polling is paused (page hidden for a while).
     */
    async pollSdkEventsMyUpdatesNow(): Promise<void> {
        await this.myFilesEvents?.pollNow();
    }

    /**
     * Whether the scope is My files.
     */
    isMyFilesScope(treeEventScopeId: string): boolean {
        return this.myFilesEvents?.isOwnScope(treeEventScopeId) ?? false;
    }

    /**
     * Whether the scope is the user's photos.
     */
    isMyPhotosScope(treeEventScopeId: string): boolean {
        return this.myPhotosEvents?.isOwnScope(treeEventScopeId) ?? false;
    }

    /**
     * Whether the scope is the user's My files or photos. Devices (computers)
     * are included: they belong to the My files scope.
     */
    isMyFilesOrPhotosScope(treeEventScopeId: string): boolean {
        return this.isMyFilesScope(treeEventScopeId) || this.isMyPhotosScope(treeEventScopeId);
    }

    /**
     * Stops polling events and forgets the cursors.
     * Must be called when the session ends.
     */
    resetEvents(): void {
        this.myFilesEvents?.stop();
        this.myPhotosEvents?.stop();
        this.myFilesEvents = undefined;
        this.myPhotosEvents = undefined;
    }

    private getMyFilesEvents(): ScopeEvents {
        if (!this.myFilesEvents) {
            const drive = getDrive();
            this.myFilesEvents = new ScopeEvents({
                client: drive,
                getOwnTreeEventScopeId: async () => (await drive.getMyFilesRootFolder()).treeEventScopeId,
                onEvent: (event) => this.handleSdkEvent(event, drive),
                syncErrorShareType: 'main',
            });
        }
        return this.myFilesEvents;
    }

    private getMyPhotosEvents(): ScopeEvents {
        if (!this.myPhotosEvents) {
            const photos = getDriveForPhotos();
            this.myPhotosEvents = new ScopeEvents({
                client: photos,
                getOwnTreeEventScopeId: async () => (await photos.getMyPhotosRootFolder()).treeEventScopeId,
                onEvent: (event) => this.handleSdkEvent(event, photos),
                syncErrorShareType: 'photo',
            });
        }
        return this.myPhotosEvents;
    }

    /**
     * Subscribe to general drive sdk events.
     *
     * Accepts the host application's core event manager so the SDK does not
     * open a second polling connection. Raw core events are fed into both the
     * drive and photos SDK instances via their push-based experimental API.
     *
     * @param context - A unique context identifier (e.g., 'trashContainer', 'folderView')
     * @param coreEventManager - The host application's core event manager
     */
    async subscribeSdkDriveEvents(context: string, coreEventManager: EventManager<unknown>): Promise<void> {
        if (this.driveEventSubscription) {
            if (this.driveEventSubscription.contexts.has(context)) {
                if (this.debugMode) {
                    logDebug('[BusDriver] Given context already exist for SDK drive events subscription', {
                        context,
                        totalContexts: this.driveEventSubscription.contexts.size,
                        allContexts: Array.from(this.driveEventSubscription.contexts),
                    });
                }
                return;
            }
            this.driveEventSubscription.contexts.add(context);
            if (this.debugMode) {
                logDebug('[BusDriver] Added context to existing SDK drive events subscription', {
                    context,
                    totalContexts: this.driveEventSubscription.contexts.size,
                    allContexts: Array.from(this.driveEventSubscription.contexts),
                });
            }
        } else {
            const drive = getDrive();
            const photosClient = getDriveForPhotos();

            const unsubscribeCoreEventManager = coreEventManager.subscribe(async (rawEvent) => {
                // General core EventManager loop contains all CoreApiEvent fields (Refresh, EventID, DriveShareRefresh)
                // plus extras the sdk ignores, so the cast is safe.
                const event = rawEvent as CoreApiEvent;
                const driveEvents = await drive.experimental.processCoreEvent(event);
                const photosEvents = await photosClient.experimental.processCoreEvent(event);
                await Promise.all([
                    ...driveEvents.map((event) => this.handleSdkEvent(event, drive)),
                    ...photosEvents.map((event) => this.handleSdkEvent(event, photosClient)),
                ]);
            });

            this.driveEventSubscription = {
                unsubscribeCoreEventManager,
                contexts: new Set([context]),
            };
            if (this.debugMode) {
                logDebug('[BusDriver] Subscribed to SDK drive events', { context });
            }
        }
    }

    /**
     * Subscribe to general drive sdk events
     * @param context - A unique context identifier (e.g., 'trashContainer', 'folderView')
     */
    async unsubscribeSdkDriveEvents(context: string): Promise<void> {
        const existing = this.driveEventSubscription;
        if (!existing) {
            logWarning(
                '[BusDriver] Trying to unsubscribe to general drive sdk event without having the treeEventScopeId for it',
                {
                    context,
                }
            );
            return;
        }

        existing.contexts.delete(context);

        if (existing.contexts.size === 0) {
            existing.unsubscribeCoreEventManager();
            this.driveEventSubscription = undefined;
            if (this.debugMode) {
                logDebug('[BusDriver] Unsubscribed from SDK drive events');
            }
        } else if (this.debugMode) {
            logDebug('[BusDriver] Removed context from SDK drive events subscription', {
                removedContext: context,
                remainingContexts: existing.contexts.size,
                allContexts: Array.from(existing.contexts),
            });
        }
    }

    /**
     * Handle incoming SDK events and emit corresponding BusDriverEvents
     */
    private async handleSdkEvent(event: ScopeEvent, driveClient: BusDriverClient): Promise<void> {
        if (this.debugMode) {
            logDebug('[BusDriver] Handling SDK event', {
                eventType: event.type,
                nodeUid: 'nodeUid' in event ? event.nodeUid : undefined,
            });
        }

        try {
            switch (event.type) {
                case DriveEventType.NodeCreated:
                    await this.emitInternal(
                        {
                            type: BusDriverEventName.CREATED_NODES,
                            items: [
                                {
                                    uid: event.nodeUid,
                                    parentUid: event.parentNodeUid,
                                    isTrashed: event.isTrashed,
                                    isShared: event.isShared,
                                },
                            ],
                        },
                        driveClient
                    );
                    break;
                case DriveEventType.NodeUpdated:
                    await this.emitInternal(
                        {
                            type: BusDriverEventName.UPDATED_NODES,
                            items: [
                                {
                                    uid: event.nodeUid,
                                    parentUid: event.parentNodeUid,
                                    isTrashed: event.isTrashed,
                                    isShared: event.isShared,
                                },
                            ],
                        },
                        driveClient
                    );
                    break;
                case DriveEventType.NodeDeleted:
                    await this.emitInternal(
                        {
                            type: BusDriverEventName.DELETED_NODES,
                            uids: 'nodeUids' in event ? event.nodeUids : [event.nodeUid],
                        },
                        driveClient
                    );
                    break;
                case DriveEventType.SharedWithMeUpdated:
                    await this.emitInternal({ type: BusDriverEventName.REFRESH_SHARED_WITH_ME }, driveClient);
                    break;
                // The server could not provide all events since the last
                // processed one. Incremental updates cannot be trusted, the
                // whole scope must be reloaded.
                case DriveEventType.TreeRefresh:
                    await this.emitInternal(
                        { type: BusDriverEventName.REFRESH_TREE, treeEventScopeId: event.treeEventScopeId },
                        driveClient
                    );
                    break;
                // ScopeEvents stops polling the scope on TreeRemove before the
                // event reaches here, and keeps the cursor FastForward moves.
                case DriveEventType.TreeRemove:
                case DriveEventType.FastForward:
                    break;
                default:
                    // Fails to compile when the SDK adds an event type not handled above
                    event satisfies never;
            }
        } catch (error) {
            sendErrorReport(error);
        }
    }
}

let BusDriverInstance: BusDriver | null = null;

/**
 * Gets the singleton instance of the BusDriver.
 * Creates a new instance if one doesn't exist.
 *
 * @returns The BusDriver singleton instance
 */
export function getBusDriver(): BusDriver {
    if (!BusDriverInstance) {
        BusDriverInstance = new BusDriver();
    }
    return BusDriverInstance;
}

/**
 * Test only: disposes the singleton so the next `getBusDriver` call creates a fresh instance.
 */
export function resetBusDriverForTest(): void {
    BusDriverInstance?.dispose();
    BusDriverInstance = null;
}
