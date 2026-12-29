import type { Entry } from '@proton/proton-foundation-search';

import type { MainThreadBridge } from '../mainThread/MainThreadBridge';
import { Logger } from '../shared/Logger';
import { SearchDB } from '../shared/SearchDB';
import { SEARCH_LIBRARY_BLOB_VERSION } from '../shared/config';
import { SearchDBUserMismatchError, classifyPermanentError } from '../shared/errors';
import type { SearchAppVersionChannel } from '../shared/searchAppVersionChannel';
import { createSearchAppVersionChannel } from '../shared/searchAppVersionChannel';
import { type SearchMetrics, searchMetrics, startSearchTimer } from '../shared/searchMetrics';
import type { SearchModuleStateUpdateChannel } from '../shared/searchModuleStateUpdateChannel';
import { createSearchModuleStateUpdateChannel } from '../shared/searchModuleStateUpdateChannel';
import type {
    ClientId,
    IndexKind,
    SearchModuleState,
    SearchQuery,
    SerializedAttributeValue,
    SerializedIndexEntry,
    UserId,
    WorkerIndexExportEvent,
    WorkerSearchResultEvent,
} from '../shared/types';
import type { ClientContext } from './ClientCoordinator';
import { ClientCoordinator } from './ClientCoordinator';
import { SearchIndexKeyManager } from './SearchIndexKeyManager';
import { IndexRegistry } from './index/IndexRegistry';
import { engineCall } from './index/engineCall';
import { exportEntries, removeDocumentIds } from './index/indexEntriesUtils';
import type { IndexerState } from './indexer/IndexerTaskQueue';
import { DEFAULT_INDEXER_STATE, IndexerTaskQueue } from './indexer/IndexerTaskQueue';
import { TreeSubscriptionRegistry } from './indexer/TreeSubscriptionRegistry';
import { gatherSearchDiagnostics } from './searchDiagnostics';
import { SearchQueryExecutor } from './searcher/SearchQueryExecutor';
import { createBridgedSearchMetrics } from './workerSearchMetrics';

/**
 * SharedWorker API exposed via Comlink.
 * Manages a single IndexerTaskQueue (no orchestrator). Coordinates clients across tabs.
 */
export class SharedWorkerAPI {
    // Bound late: ClientCoordinator emits metrics through whichever bridge is currently
    // active (set in `onClientAvailable`). When no client is connected, metrics are dropped.
    private clientsCoordinator = new ClientCoordinator(() => this.searchMetrics);
    private indexRegistry: IndexRegistry | null = null;
    private db: SearchDB | null = null;
    private dbUserId: string | null = null;
    private indexer: IndexerTaskQueue | null = null;
    // Awaited by every teardown, so none goes on while the old process loop still runs.
    private indexerStopped: Promise<void> = Promise.resolve();
    private searcher: SearchQueryExecutor | null = null;
    private stateChannel: SearchModuleStateUpdateChannel | null = null;
    // Everything broadcast on stateChannel since the last indexer teardown, merged. Replayed to new tabs.
    private broadcastedState: Partial<SearchModuleState> = {};
    private searchMetrics: SearchMetrics | null = null;
    private appVersionChannel: SearchAppVersionChannel;
    private releaseEngineLock: (() => void) | null = null;
    // Active client changes run one at a time, in order: two overlapping
    // startups would leave two indexers running.
    private clientChange: Promise<void> = Promise.resolve();
    private pendingClientChanges = 0;

    constructor(
        private appVersion: string,
        private userId: UserId,
        private onShutdown: () => void
    ) {
        this.clientsCoordinator.subscribeClientChanged(this.handleActiveClientChanged.bind(this));

        this.appVersionChannel = createSearchAppVersionChannel(userId);

        // Announce our version so other SharedWorker instances for this user (e.g. an older
        // deploy still running in another tab) can detect the mismatch.
        this.appVersionChannel.postMessage(this.appVersion);

        // Each deploy spawns its own SharedWorker, named after its app version, so any other
        // version we hear is a different worker still holding the engine lock (see
        // acquireEngineLock). We shut ourselves down so only the most recently started worker
        // stays alive - even on a rollback to an older version - so compare by inequality, not
        // "is theirs newer".
        this.appVersionChannel.onmessage = ({ data: theirVersion }) => {
            if (theirVersion !== this.appVersion) {
                Logger.info(
                    `SharedWorkerAPI: search version mismatch (ours: ${this.appVersion}, theirs: ${theirVersion}), shutting down`
                );
                this.queueClientChange(() => this.disposeInternals())
                    .catch((error: unknown) =>
                        searchMetrics.markSearchOtherError({
                            error,
                            message: 'SharedWorkerAPI: teardown failed during version-mismatch shutdown',
                        })
                    )
                    .finally(() => this.onShutdown());
            }
        };
    }

    private async getDb(userId: string) {
        if (this.db) {
            if (this.dbUserId !== userId) {
                const error = new SearchDBUserMismatchError();
                searchMetrics.markSearchOtherError({ error });
                throw error;
            }
            return this.db;
        }
        // Forget a force-closed connection so the next start (e.g. a rebuild) opens a fresh one
        // instead of failing forever on the dead instance.
        const db = await SearchDB.open(userId, () => {
            Logger.info('SharedWorkerAPI: IndexedDB connection closed');
            if (this.db === db) {
                // Releasing the db handle to allow rebuilding a new one if the user clicks "Rebuild index".
                this.db = null;
                this.dbUserId = null;
            }
        });
        this.db = db;
        this.dbUserId = userId;
        return db;
    }

    async registerClient(userId: UserId, clientId: ClientId, bridge: MainThreadBridge): Promise<void> {
        const isNewClient = !this.clientsCoordinator.isRegistered(clientId);
        this.clientsCoordinator.register(userId, clientId, bridge);

        // State is only broadcast on change, so a new tab would never hear it. A tab that becomes
        // active clears the copy in onClientAvailable, so it is never replayed; the check keeps
        // that true if the order changes.
        const isActiveClient = this.clientsCoordinator.getActiveClientId() === clientId;
        // During a handover, the copy belongs to the indexer being replaced.
        if (
            isNewClient &&
            !isActiveClient &&
            this.pendingClientChanges === 0 &&
            Object.keys(this.broadcastedState).length > 0
        ) {
            this.stateChannel?.postMessage(this.broadcastedState);
        }
    }

    heartbeatClient(clientId: ClientId, isForeground: boolean): { isClientRegistered: boolean } {
        return this.clientsCoordinator.heartbeat(clientId, isForeground);
    }

    disconnectClient(clientId: ClientId): void {
        this.clientsCoordinator.disconnect(clientId);
    }

    /** Return the current indexer state. Can be called before any client registers. */
    async queryIndexerState(): Promise<IndexerState> {
        return this.indexer?.getState() ?? DEFAULT_INDEXER_STATE;
    }

    /** Whether the user has dismissed the one-time "partial index" notice. A user preference,
     * not indexer state, so it is read once rather than riding the state broadcast.
     *
     * Opens the DB itself rather than relying on `this.db` from a prior `registerClient` -
     * `SearchModule.getOrCreate()` calls this before `start()` (fire-and-forget `registerClient`)
     * has any chance to run, so on a cold worker `this.db` would still be null here and `?? false`
     * would silently mask a persisted dismissal for the rest of the session. */
    async isPartialIndexNoticeDismissed(): Promise<boolean> {
        const db = await this.getDb(this.userId);
        return db.isPartialIndexNoticeDismissed();
    }

    /** Permanently dismiss the one-time "partial index" notice. */
    async dismissPartialIndexNotice(): Promise<void> {
        const db = await this.getDb(this.userId);
        await db.setPartialIndexNoticeDismissed();
    }

    /** Clear all search data and restart indexing from scratch. */
    async reset(): Promise<void> {
        Logger.info('SharedWorkerAPI: resetting search data');
        await this.stopIndexer();

        this.indexRegistry?.disposeAll();

        if (this.db) {
            await this.db.clear();
        }

        // Notify all tabs that search has been deactivated.
        this.broadcastState({
            isUserOptIn: false,
            isIndexing: false,
            isSearchable: false,
            permanentError: null,
            indexPopulatorStatuses: [],
            incrementalUpdateCount: 0,
            isIndexPartial: false,
        });

        // Clear active client so the next start() → registerClient triggers onClientAvailable.
        this.clientsCoordinator.clearActiveClient();
    }

    /**
     * Wipe the index and re-index from scratch while preserving the user's opt-in
     * preference and encryption key. Used to recover from permanent indexing errors.
     */
    async rebuild(): Promise<void> {
        Logger.info('SharedWorkerAPI: rebuilding search index');
        await this.stopIndexer();

        this.indexRegistry?.disposeAll();

        if (this.db) {
            await this.db.clearIndex();
        }

        this.broadcastState({
            isIndexing: false,
            isSearchable: false,
            permanentError: null,
            indexPopulatorStatuses: [],
            incrementalUpdateCount: 0,
            isIndexPartial: false,
        });

        this.clientsCoordinator.clearActiveClient();
    }

    async reindexPopulator(uid: string): Promise<void> {
        if (!this.indexer) {
            Logger.warn('SharedWorkerAPI: reindexPopulator called but no indexer available');
            return;
        }
        await this.indexer.reindexPopulator(uid);
    }

    async search(query: SearchQuery, onEvent?: (event: WorkerSearchResultEvent) => void): Promise<void> {
        const stopTimer = startSearchTimer();

        const searcher = this.searcher;
        if (!searcher) {
            this.searchMetrics?.markSearchQueryFailed({
                error: new Error('No searcher available'),
                diagnostics: this.db ? await gatherSearchDiagnostics(this.db, this.indexRegistry) : undefined,
            });
            onEvent?.({ type: 'done' });
            return;
        }
        try {
            for await (const item of searcher.performSearch(query)) {
                onEvent?.({ type: 'item', ...item });
            }
            this.searchMetrics?.markSearchQuerySucceeded({ durationInSeconds: stopTimer() });
        } catch (error) {
            this.searchMetrics?.markSearchQueryFailed({
                error,
                diagnostics: this.db ? await gatherSearchDiagnostics(this.db, this.indexRegistry) : undefined,
            });
            // Search bypasses the task queue entirely (see SearchQueryExecutor), so nothing else
            // would ever surface a permanent error from this path - without this, the rebuild
            // banner (driven by `permanentError`) would never appear for a failure hit mid-query.
            // A searcher replaced meanwhile no longer speaks for the worker.
            const permanentError = classifyPermanentError(error);
            if (permanentError && this.searcher === searcher) {
                this.broadcastState({ permanentError });
            }
            throw error;
        } finally {
            onEvent?.({ type: 'done' });
        }
    }

    /**
     * Stream every entry of a given index to the caller. Emits one event per
     * entry, followed by a single `done` event. Diagnostics-only.
     */
    async exportIndexEntries(kind: IndexKind, onEvent?: (event: WorkerIndexExportEvent) => void): Promise<void> {
        if (!this.indexRegistry || !this.db) {
            Logger.warn('SharedWorkerAPI: exportIndexEntries called before indexer was available');
            onEvent?.({ type: 'done' });
            return;
        }
        const instance = await this.indexRegistry.get(kind, this.db);
        const controller = new AbortController();
        try {
            for await (const entry of exportEntries(instance, controller.signal)) {
                onEvent?.({ type: 'entry', ...serializeEntry(entry) });
            }
        } finally {
            onEvent?.({ type: 'done' });
        }
    }

    /** Sum of encrypted blob byte lengths for the given index. Diagnostics-only. */
    async getIndexByteSize(kind: IndexKind): Promise<number> {
        if (!this.db) {
            Logger.warn('SharedWorkerAPI: getIndexByteSize called before DB was available');
            return 0;
        }
        return this.db.getIndexBlobsByteSize(kind);
    }

    /** Remove a single document by identifier from the given index. Diagnostics-only. */
    async removeIndexEntry(kind: IndexKind, identifier: string): Promise<void> {
        if (!this.indexRegistry || !this.db) {
            Logger.warn('SharedWorkerAPI: removeIndexEntry called before indexer was available');
            return;
        }
        const instance = await this.indexRegistry.get(kind, this.db);
        await removeDocumentIds(instance, [identifier], new AbortController().signal);
    }

    private handleActiveClientChanged(newClientContext: ClientContext | null) {
        if (newClientContext) {
            // onClientAvailable already reports classified errors to stateChannel/Sentry
            // internally before re-throwing; this catch only stops that re-throw from
            // becoming an unhandled rejection.
            const logFailure = (error: unknown) => Logger.error('SharedWorkerAPI: onClientAvailable failed', error);
            this.queueClientChange(async () => {
                // Another tab became active meanwhile: its own change follows.
                if (this.clientsCoordinator.getActiveClientId() !== newClientContext.clientId) {
                    return;
                }
                const { running } = await this.onClientAvailable(newClientContext);
                // The indexer runs until it's stopped, outside the change.
                running.catch(logFailure);
            }).catch(logFailure);
        } else {
            this.queueClientChange(() => this.disposeInternals()).catch((error: unknown) =>
                searchMetrics.markSearchOtherError({
                    error,
                    message: 'SharedWorkerAPI: disposeInternals failed after last client disconnected',
                })
            );
        }
    }

    // Runs the change after the previous ones, even if they failed.
    private queueClientChange(change: () => Promise<void>): Promise<void> {
        this.pendingClientChanges++;
        const run = this.clientChange.then(change).finally(() => {
            this.pendingClientChanges--;
        });
        this.clientChange = run.catch(() => {});
        return run;
    }

    private async disposeInternals(): Promise<void> {
        await this.stopIndexer();
        this.stateChannel?.close();
        this.stateChannel = null;
        this.indexRegistry?.disposeAll();
        this.indexRegistry = null;
        this.searchMetrics = null;
        this.releaseEngineLock?.();
        this.releaseEngineLock = null;
    }

    /**
     * Lazily creates the IndexRegistry, resolving the crypto key on first call.
     *
     * Only one SharedWorker instance for a given user may hold the engine at a time -
     * acquiring `search-engine:${userId}` here blocks until any stale worker (e.g. from a
     * previous deploy, see appVersionChannel above) has released it, so two engines never
     * touch the same IndexedDB blobs concurrently. The lock is released in disposeInternals.
     */
    private async getRegistry(db: SearchDB, bridge: MainThreadBridge): Promise<IndexRegistry> {
        if (this.indexRegistry) {
            return this.indexRegistry;
        }

        await this.acquireEngineLock();

        const { cryptoKey } = await SearchIndexKeyManager.getOrCreateKey(db, bridge);
        await db.ensureCompatibleBlobVersion(SEARCH_LIBRARY_BLOB_VERSION);

        this.indexRegistry = new IndexRegistry(cryptoKey);
        return this.indexRegistry;
    }

    private async acquireEngineLock(): Promise<void> {
        if (this.releaseEngineLock) {
            return;
        }
        await new Promise<void>((acquired, rejected) => {
            navigator.locks
                .request(`search-engine:${this.userId}`, () => {
                    acquired();
                    return new Promise<void>((release) => {
                        this.releaseEngineLock = release;
                    });
                })
                .catch(rejected);
        });
    }

    private async stopIndexer(): Promise<void> {
        // Dropped before stopping, so a tab joining meanwhile never gets the old indexer's state.
        const indexer = this.indexer;
        this.indexer = null;
        this.searcher = null;
        this.broadcastedState = {};
        if (indexer) {
            this.indexerStopped = indexer.stop();
        }
        await this.indexerStopped;
    }

    private broadcastState(patch: Partial<SearchModuleState>) {
        if (!this.stateChannel) {
            return;
        }
        this.broadcastedState = { ...this.broadcastedState, ...patch };
        this.stateChannel.postMessage(patch);
    }

    private broadcastIndexerState(state: IndexerState) {
        this.broadcastState({
            isIndexing: state.isIndexing,
            isSearchable: state.isSearchable,
            permanentError: state.permanentError,
            indexPopulatorStatuses: state.indexPopulatorStatuses,
            incrementalUpdateCount: state.incrementalUpdateCount,
            isIndexPartial: state.isIndexPartial,
        });
    }

    /**
     * Starts the indexer for the client. Resolves once it's created, with its
     * run, which ends when it's stopped.
     */
    private async onClientAvailable(clientContext: ClientContext): Promise<{ running: Promise<void> }> {
        await this.disposeInternals();

        // Opened before any of the work below so a startup failure still has a channel to report
        // itself on (resolving the search key is the first thing that can fail permanently).
        this.stateChannel = createSearchModuleStateUpdateChannel(clientContext.userId);

        try {
            const db = await this.getDb(clientContext.userId);
            const indexRegistry = await this.getRegistry(db, clientContext.bridge);

            // Build a metrics proxy bound to the active tab's bridge. Forwards every mark*
            // call to the main thread so metrics flow through the bootstrap-initialized
            // `@proton/metrics` singleton (with current auth + version headers).
            this.searchMetrics = createBridgedSearchMetrics(clientContext.bridge);

            const treeSubscriptionRegistry = await TreeSubscriptionRegistry.create(clientContext.bridge, db);
            this.searcher = new SearchQueryExecutor(indexRegistry, db);
            const indexer = new IndexerTaskQueue(
                clientContext.userId,
                indexRegistry,
                clientContext.bridge,
                db,
                treeSubscriptionRegistry,
                this.searchMetrics
            );

            this.indexer = indexer;

            // Ignore a stopping indexer, it no longer speaks for the worker.
            indexer.onStateChange((state) => {
                if (this.indexer === indexer) {
                    this.broadcastIndexerState(state);
                }
            });

            const running = indexer.start().catch((error: unknown) => {
                // Ignore a stopping indexer, it no longer speaks for the worker.
                if (this.indexer === indexer) {
                    this.reportStartupFailure(error);
                }
                throw error;
            });
            return { running };
        } catch (error) {
            this.reportStartupFailure(error);
            throw error;
        }
    }

    private reportStartupFailure(error: unknown) {
        Logger.error('SharedWorkerAPI: failed to start indexer', error);
        // Startup runs outside the task queue, so nothing else would ever set permanentError:
        // without this the indexer just silently never starts and the user gets no explanation
        // and no recovery action.
        const permanentError = classifyPermanentError(error);
        if (permanentError) {
            this.broadcastState({ isIndexing: false, isSearchable: false, permanentError });
        }
    }
}

function serializeEntry(entry: Entry): SerializedIndexEntry {
    return engineCall('serialize entry', () => {
        const attributes: Record<string, SerializedAttributeValue[]> = {};
        for (const name of entry.attributes()) {
            const values = entry.attribute(name);
            attributes[name] = values.map((v) => {
                const raw = v.value();
                v.free();
                return toSerializedAttributeValue(raw, name);
            });
        }
        return { identifier: entry.identifier(), attributes };
    });
}

function toSerializedAttributeValue(raw: unknown, attributeName: string): SerializedAttributeValue {
    if (typeof raw === 'string' || typeof raw === 'number' || typeof raw === 'bigint' || typeof raw === 'boolean') {
        return raw;
    }
    if (raw !== null && typeof raw === 'object') {
        try {
            return JSON.stringify(raw);
        } catch {}
    }
    Logger.warn(`serializeEntry: unexpected attribute value for <${attributeName}>: type=${typeof raw}`);
    return String(raw);
}
