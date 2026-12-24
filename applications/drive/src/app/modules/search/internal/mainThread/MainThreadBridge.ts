import type { DriveEvent, MaybeMissingNode, NodeEntity, NodeType } from '@protontech/drive-sdk';

import { ValidationError } from '@proton/drive/sdk';
import { API_CUSTOM_ERROR_CODES } from '@proton/shared/lib/errors';
import type { DecryptedKey } from '@proton/shared/lib/interfaces/Key';

import { Logger } from '../shared/Logger';
import { type SearchMetrics, searchMetrics } from '../shared/searchMetrics';
import type { TreeEventScopeId } from '../shared/types';
import { CryptoProxyBridge } from './CryptoProxyBridge';

/** Subset of ProtonDriveClient used by DriveSdkBridge. */
export interface SdkDriveClient {
    getMyFilesRootFolder(): Promise<NodeEntity>;
    getNode(nodeUid: string): Promise<NodeEntity>;
    getNodeHierarchy(nodeUid: string): Promise<NodeEntity[]>;
    iterateFolderChildrenNodeUids(parentNodeUid: string, filterOptions?: { type?: NodeType }): AsyncIterable<string>;
    iterateNodes(uids: string[]): AsyncIterable<MaybeMissingNode>;
}

/**
 * Source of Drive events used by SearchEventsBridge (BusDriver). Search
 * listens to the My files events polled for the app, with its own cursor:
 * it catches up from it first, then gets the events with the app.
 */
export interface SearchEventsSource {
    subscribeEventsConsumer(
        treeEventScopeId: string,
        consumer: { id: string; cursor?: string; onEvent: (event: DriveEvent) => Promise<void> }
    ): void;
    unsubscribeEventsConsumer(treeEventScopeId: string, consumerId: string): void;
    getLatestEventId(treeEventScopeId: string): Promise<string>;
}

export interface DriveSdkBridgeInterface {
    getMyFilesRootFolder(): Promise<NodeEntity>;
    getNode(nodeUid: string): Promise<NodeEntity>;
    getNodeHierarchy(nodeUid: string): Promise<NodeEntity[]>;
    iterateFolderChildrenNodeUids(parentNodeUid: string, filterOptions?: { type?: NodeType }): Promise<string[]>;
    iterateNodes(uids: string[]): Promise<NodeEntity[]>;
}

// Bridge for operations that require main-thread APIs (e.g. ProtonDriveClient).
// Passed to the SharedWorker as a Comlink.proxy so the worker can invoke these
// methods while the actual execution happens on the main thread.
export class MainThreadBridge {
    public readonly driveSdk: DriveSdkBridgeInterface;
    public readonly searchEvents: SearchEventsBridge;
    public readonly cryptoProxyBridge: CryptoProxyBridge;
    private readonly eventsSource: SearchEventsSource;

    constructor(
        driveClient: SdkDriveClient,
        eventsSource: SearchEventsSource,
        getUserKeys: () => Promise<DecryptedKey[]>
    ) {
        this.driveSdk = new DriveSdkBridge(driveClient);
        this.searchEvents = new SearchEventsBridge(eventsSource);
        this.cryptoProxyBridge = new CryptoProxyBridge(getUserKeys);
        this.eventsSource = eventsSource;

        // Bind methods so they survive Comlink proxy dispatch (which loses `this`).
        this.fetchLastEventIdForTreeScopeId = this.fetchLastEventIdForTreeScopeId.bind(this);
        this.updateLatestEventId = this.updateLatestEventId.bind(this);
        this.dispatchSearchMetric = this.dispatchSearchMetric.bind(this);
    }

    async fetchLastEventIdForTreeScopeId(treeEventScopeId: string): Promise<string> {
        Logger.info(`MainThreadBridge: fetchLastEventIdForTreeScopeId for scope ${treeEventScopeId}`);
        return this.eventsSource.getLatestEventId(treeEventScopeId);
    }

    /**
     * Sets the cursor the next subscription of the scope resumes from. The
     * worker persists the cursor of what it indexed and restores it here.
     */
    updateLatestEventId(treeEventScopeId: string, eventId: string): void {
        this.searchEvents.setStartCursor(treeEventScopeId, eventId);
    }

    /**
     * Forward a search-metric event from the worker to the main-thread `searchMetrics`.
     */
    dispatchSearchMetric<K extends keyof SearchMetrics>(method: K, args: Parameters<SearchMetrics[K]>[0]): void {
        (searchMetrics[method] as (input: typeof args) => void)(args);
    }
}

export class DriveSdkBridge {
    constructor(private driveClient: SdkDriveClient) {}
    async getMyFilesRootFolder() {
        Logger.info('MainThreadBridge: getMyFilesRootFolder');
        return this.driveClient.getMyFilesRootFolder();
    }

    async getNode(nodeUid: string) {
        Logger.info(`MainThreadBridge: getNode ${nodeUid}`);
        return this.driveClient.getNode(nodeUid);
    }

    async getNodeHierarchy(nodeUid: string) {
        Logger.info(`MainThreadBridge: getNodeHierarchy ${nodeUid}`);
        return this.driveClient.getNodeHierarchy(nodeUid);
    }

    async iterateFolderChildrenNodeUids(parentNodeUid: string, filterOptions?: { type?: NodeType }) {
        Logger.info('MainThreadBridge: iterateFolderChildrenNodeUids');
        const uids: string[] = [];
        try {
            for await (const uid of this.driveClient.iterateFolderChildrenNodeUids(parentNodeUid, filterOptions)) {
                uids.push(uid);
            }
        } catch (error) {
            // Is the folder the problem, or just this request? Only the first is worth skipping: if
            // the folder is gone there's nothing to list, now or later. A 429 or a 5xx tells us
            // nothing about the folder, so those still need retrying.
            // TODO: the SDK should really throw something explicit like MissingNodeError here.
            const isUnlistable =
                error instanceof ValidationError &&
                // The SDK's own getNode(parent) came back empty (it throws a ValidationError with no error code :/).
                (error.code === undefined ||
                    // The children endpoint says it's gone.
                    error.code === API_CUSTOM_ERROR_CODES.NOT_FOUND ||
                    // Still there, we just can't read it anymore.
                    error.code === API_CUSTOM_ERROR_CODES.NOT_ALLOWED);
            if (isUnlistable) {
                // Treat it as empty and carry on: throwing kills the whole populator task,
                // and the folder is still in the checkpoint, so every retry hits the same error
                // and indexing never finishes.
                Logger.warn(
                    `MainThreadBridge: iterateFolderChildrenNodeUids — folder ${parentNodeUid} is not accessible, treating as childless`
                );
                return [];
            }
            throw error;
        }
        return uids;
    }

    async iterateNodes(uids: string[]) {
        Logger.info('MainThreadBridge: iterateNodes');
        const nodes: NodeEntity[] = [];
        for await (const node of this.driveClient.iterateNodes(uids)) {
            if ('missingUid' in node) {
                Logger.warn(`MainThreadBridge: iterateNodes — node ${node.missingUid} not found, skipping`);
                continue;
            }
            nodes.push(node);
        }
        return nodes;
    }
}

const SEARCH_EVENTS_CONSUMER_ID = 'search';

export class SearchEventsBridge {
    // Callbacks of the populators registered on each scope. The scope is
    // subscribed once: its events go to every populator of it.
    private scopeCallbacks = new Map<TreeEventScopeId, ((event: DriveEvent) => void)[]>();

    private startCursors = new Map<string, string>();

    constructor(private readonly eventsSource: SearchEventsSource) {}

    setStartCursor(treeEventScopeId: string, eventId: string): void {
        this.startCursors.set(treeEventScopeId, eventId);
    }

    async subscribeToScopeEvents(
        treeEventScopeId: TreeEventScopeId,
        onEvent: (event: DriveEvent) => void
    ): Promise<void> {
        const callbacks = this.scopeCallbacks.get(treeEventScopeId);
        if (callbacks) {
            callbacks.push(onEvent);
            return;
        }

        Logger.info(`SearchEventsBridge: subscribing to tree events for scope ${treeEventScopeId}`);
        const scopeCallbacks = [onEvent];
        this.scopeCallbacks.set(treeEventScopeId, scopeCallbacks);
        this.eventsSource.subscribeEventsConsumer(treeEventScopeId, {
            id: SEARCH_EVENTS_CONSUMER_ID,
            cursor: this.startCursors.get(treeEventScopeId),
            onEvent: async (event: DriveEvent) => {
                for (const callback of scopeCallbacks) {
                    callback(event);
                }
            },
        });
    }

    disposeTreeEventSubscription(treeEventScopeId: TreeEventScopeId): void {
        if (!this.scopeCallbacks.has(treeEventScopeId)) {
            Logger.info(`SearchEventsBridge: no active subscription for scope ${treeEventScopeId}, nothing to dispose`);
            return;
        }

        Logger.info(`SearchEventsBridge: disposing tree event subscription for scope ${treeEventScopeId}`);
        this.eventsSource.unsubscribeEventsConsumer(treeEventScopeId, SEARCH_EVENTS_CONSUMER_ID);
        this.scopeCallbacks.delete(treeEventScopeId);
    }
}
