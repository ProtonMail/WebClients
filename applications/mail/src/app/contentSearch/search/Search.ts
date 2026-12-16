import * as Comlink from 'comlink';
import isDeepEqual from 'lodash/isEqual';

import type { NormalizedSearchParams } from '@proton/encrypted-search/models/mail';
import createListeners from '@proton/shared/lib/helpers/listeners';
import { MAIL_PAGE_SIZE } from '@proton/shared/lib/mail/mailSettings';
import generateUID from '@proton/utils/generateUID';

import { sort as sortElements } from '../../helpers/elements';
import type { DatabaseLock } from '../db/DatabaseLock';
import { openContentSearchDB } from '../db/open.ts';
import { MessageCache, type MessageCacheEntry } from '../indexation/MessageCache.ts';
import type { ExpressionUpdates, ExpressionUpdatesListener } from '../indexation/OpenSearchSubscriptions.ts';
import type { Logger } from '../utils/logger.ts';
import { HighlightStore } from './HighlightStore';
import type { ResultHighlights } from './highlights';
import type SearchWorker from './worker/SearchWorker';

type SearchResult = MessageCacheEntry;

/** How many of the sorted results are highlighted before they are published: the largest page the list shows. */
const HIGHLIGHTED_BEFORE_PUBLISHING = MAIL_PAGE_SIZE.TWO_HUNDRED;

/** A page of the element list: `page` is 0-based, it shows the sorted results `[page * pageSize, (page + 1) * pageSize)`. */
interface ListPage {
    page: number;
    pageSize: number;
}

/**
 * The sorted results to highlight for `page`, with half a page on each side: the element list leaves out results it
 * omits (deleted, moved, filtered out), so its indexes can be off by a few from those of the sorted results.
 */
const resultsAround = (sorted: SearchResult[], { page, pageSize }: ListPage): SearchResult[] => {
    const margin = Math.ceil(pageSize / 2);
    return sorted.slice(Math.max(0, page * pageSize - margin), (page + 1) * pageSize + margin);
};

/** see `IndexService.subscribeToExpressionUpdates` */
export type SubscribeToExpressionUpdates = (
    expression: string,
    listener: ExpressionUpdatesListener
) => Promise<() => void>;

/** what an update does to the results of a search */
interface ResultChanges {
    /** matched, and not among the results yet */
    added: string[];
    /** matched, and among the results already */
    updated: string[];
    /** deleted, or among the results and not matched anymore */
    removed: string[];
}

const classifyUpdates = (
    { matched, unmatched, removed }: ExpressionUpdates,
    isResult: (id: string) => boolean
): ResultChanges => {
    return {
        added: matched.filter((id) => {
            return !isResult(id);
        }),
        updated: matched.filter(isResult),
        removed: [...removed, ...unmatched.filter(isResult)],
    };
};

/**
 * How a search ended. `no-index` means the query never ran because there was nothing to run it
 * against, which is not the same as finding no matches: the caller has to send the query elsewhere
 * (the server) rather than present an empty result set.
 */
export type SearchOutcome = 'completed' | 'no-index' | 'failed';

/** represents a single search */
export class Search {
    public readonly onResults = createListeners<[SearchResult[]]>();
    public readonly onError = createListeners<[Error]>();
    public readonly onDisposed = createListeners<[]>();
    /** The ids whose highlights were loaded or dropped after their results were published. */
    public readonly onHighlightsChange = createListeners<[ids: string[]]>();
    public readonly done: Promise<SearchOutcome>;

    /** Every result found so far, in the order they came in */
    private foundResults?: SearchResult[];
    /** `foundResults`, sorted */
    private sortedResults?: SearchResult[];
    private resolveDone?: (outcome: SearchOutcome) => void;
    private disposed = false;
    private unsubscribeFromUpdates?: () => void;
    /**
     * Updates apply one after the other, from once the initial search is done: until then, they wait their turn.
     */
    private updates: Promise<void>;
    private resolveInitialSearchDone?: () => void;
    /** a run again is queued and hasn't started: another missed-updates report has nothing to add */
    private runAgainQueued = false;
    /** how updates read the messages they add or update */
    private updatesMessageCache?: MessageCache;
    /** what the worker keeps this search's result set under, to highlight its results */
    private readonly searchId = generateUID('content-search');
    private readonly highlights: HighlightStore;
    /** the page the list shows, its results are highlighted first */
    private page?: ListPage;
    /** the initial search completed: a page shown from now on is highlighted right away */
    private completed = false;

    constructor(
        private readonly params: NormalizedSearchParams,
        private dbLock: DatabaseLock,
        private workerPromise: Promise<
            | {
                  worker: Comlink.Remote<SearchWorker>;
                  indexKey: CryptoKey;
              }
            | undefined
        >,
        private readonly userId: string,
        private readonly logger: Logger,
        /** keeps the results up to date as the index changes, only given when this session indexes */
        private readonly subscribeToExpressionUpdates?: SubscribeToExpressionUpdates
    ) {
        this.done = new Promise((resolve) => {
            this.resolveDone = resolve;
        });
        this.updates = new Promise((resolve) => {
            this.resolveInitialSearchDone = resolve;
        });
        this.highlights = new HighlightStore(
            async (requests) => {
                const result = await this.workerPromise;
                if (!result) {
                    return [];
                }
                return result.worker.highlightResults(this.searchId, requests);
            },
            logger,
            (ids) => {
                this.onHighlightsChange.notify(ids);
            }
        );
    }

    containsMessage(id: string): boolean {
        return !!this.sortedResults?.some((m) => m.ID === id);
    }

    /**
     * Whether this search's results can serve a list with `params` instead of running a new search. Unread isn't part
     * of the query (it isn't indexed, as it changes too often): the element list applies the Unread filter on the
     * results itself, against up to date read statuses, so params that only differ in Unread are served by the same
     * results. Compare non-mutating copies with Unread normalized on both sides, so a missing key and a
     * present-but-undefined key don't read as a difference (lodash isEqual treats { Unread: undefined } and {} as unequal).
     */
    canServe(params: NormalizedSearchParams): boolean {
        return isDeepEqual(
            { ...this.params, filter: { ...this.params.filter, Unread: undefined } },
            { ...params, filter: { ...params.filter, Unread: undefined } }
        );
    }

    get results(): SearchResult[] | undefined {
        return this.sortedResults;
    }

    /** What the search matched in the result `id`, if loaded: `onHighlightsChange` tells when that changes. */
    highlightsOf(id: string): ResultHighlights | undefined {
        return this.highlights.get(id);
    }

    /**
     * The list shows `page`: its results are highlighted before the others, even past the preload cap. Before the
     * search completes, they are highlighted with the first results when the batches found them.
     */
    showPage(page: number, pageSize: number) {
        this.page = { page, pageSize };
        if (this.completed) {
            void this.loadPage();
        }
    }

    /** @internal called by SearchService */
    public start() {
        this.execute()
            .then((outcome) => {
                this.resolveDone?.(outcome);
            })
            .catch((err) => {
                this.onError.notify(err as Error);
                this.resolveDone?.('failed');
            })
            .finally(() => {
                this.resolveInitialSearchDone?.();
            });
    }

    /**
     * Run a search against the content-search-v2 index and return the matching messages
     * as elements, ready to be handed to the encrypted-search results callback. The hit
     * ids are resolved into renderable metadata via the message cache the indexer writes.
     */
    private async execute(): Promise<SearchOutcome> {
        const result = await this.workerPromise;
        // The index doesn't exist yet. Report that rather than notifying an empty result set: no
        // results were *found*, the query simply never ran, and only the caller can decide where to
        // send it instead.
        if (!result) {
            return 'no-index';
        }
        const { worker, indexKey } = result;

        const messageCache = new MessageCache(indexKey);
        // before the search runs, so no index change falls in between
        await this.subscribeToUpdates(worker, messageCache);

        performance.mark('search-worker-start');
        await this.runQuery(worker, messageCache, async (foundMessages) => {
            this.foundResults = this.foundResults ? this.foundResults.concat(foundMessages) : foundMessages;
            // batches are handled one after the other, and updates wait for the initial search: still the results
            const sorted = this.sort(this.foundResults);
            await this.highlights.load(this.highlightedBeforePublishing(sorted));
            if (this.disposed) {
                return;
            }
            this.publishResults(sorted);
        });
        this.logger.info(`ran search with ${this.foundResults?.length} results`);
        this.completed = true;
        // a page shown after the last batch: before the preload, which then skips its results
        void this.loadPage();
        this.preloadHighlights();
        return 'completed';
    }

    /**
     * Runs the query in the worker, and hands over the messages it finds as they come in: one batch after the other,
     * in the order the worker found them, while the messages of the next batches are read.
     */
    private async runQuery(
        worker: Comlink.Remote<SearchWorker>,
        messageCache: MessageCache,
        onFound: (messages: SearchResult[]) => Promise<void>
    ) {
        let handled = Promise.resolve();
        const db = await openContentSearchDB(this.userId);
        try {
            const handleBatch = (ids: string[]) => {
                const reading = messageCache.readMessages(ids, db);
                handled = handled.then(async () => {
                    const storeMessages = await reading;
                    await onFound(
                        ids
                            .map((id) => {
                                return storeMessages.get(id);
                            })
                            .filter((m) => {
                                return m !== undefined;
                            })
                    );
                });
            };
            await this.dbLock.runSearch(() =>
                worker.search(
                    this.searchId,
                    this.params,
                    Comlink.proxy(async ({ ids }) => {
                        handleBatch(ids);
                    }),
                    { keepForHighlighting: true }
                )
            );
            await handled;
        } finally {
            db.close();
            // disposed while running: the release of `dispose` may have reached the worker before the search kept its set
            if (this.disposed) {
                this.releaseSearch(worker);
            }
        }
    }

    /**
     * Runs the query again and replaces the results, for when the leader may have stopped seeing this search for a
     * while, so updates may have been missed. Queued like the updates: those that come in meanwhile apply after it.
     */
    private async runAgain(worker: Comlink.Remote<SearchWorker>, messageCache: MessageCache) {
        this.runAgainQueued = false;
        if (this.disposed) {
            return;
        }
        // the worker replaces the result set as this starts: stop preloading from it
        this.highlights.stopPreload();
        const found: SearchResult[] = [];
        await this.runQuery(worker, messageCache, async (messages) => {
            found.push(...messages);
        });
        // a newer search aborts this one in the worker, and replaces it: what it found so far is incomplete
        if (this.disposed) {
            return;
        }
        // dropped once the new results are in rather than when it starts, so the results show theirs meanwhile
        const dropped = this.highlights.clear();
        const sorted = this.sort(found);
        await this.highlights.load(this.highlightedBeforePublishing(sorted));
        if (this.disposed) {
            return;
        }
        this.foundResults = found;
        this.publishResults(sorted);
        this.notifyHighlightsChange(dropped);
        this.preloadHighlights();
        this.logger.info(`ran search again with ${found.length} results, as it may have missed index updates`);
    }

    private async subscribeToUpdates(worker: Comlink.Remote<SearchWorker>, messageCache: MessageCache) {
        if (!this.subscribeToExpressionUpdates) {
            return;
        }
        let expression: string;
        try {
            expression = await worker.getExpression(this.params);
        } catch (err) {
            this.logger.error(
                'failed to get the expression of the search, its results will not be kept up to date',
                err
            );
            return;
        }
        if (this.disposed) {
            return;
        }
        this.updatesMessageCache = messageCache;
        let unsubscribe: () => void;
        try {
            unsubscribe = await this.subscribeToExpressionUpdates(expression, {
                onUpdates: (updates) => {
                    this.queueUpdate(() => {
                        return this.applyUpdates(updates);
                    });
                },
                onMissedUpdates: () => {
                    if (this.runAgainQueued) {
                        return;
                    }
                    this.runAgainQueued = true;
                    this.queueUpdate(() => {
                        return this.runAgain(worker, messageCache);
                    });
                },
            });
        } catch (err) {
            this.logger.error(
                'failed to subscribe the search to index updates, its results will not be kept up to date',
                err
            );
            return;
        }
        if (this.disposed) {
            unsubscribe();
            return;
        }
        this.unsubscribeFromUpdates = unsubscribe;
    }

    /** runs after the initial search and every update queued before */
    private queueUpdate(update: () => Promise<void>) {
        this.updates = this.updates.then(update).catch((err) => {
            this.logger.error('failed to apply an index update to the search results', err);
        });
    }

    private async applyUpdates(updates: ExpressionUpdates) {
        const messageCache = this.updatesMessageCache;
        if (this.disposed || !messageCache) {
            return;
        }
        const resultIds = new Set(
            (this.foundResults ?? []).map(({ ID }) => {
                return ID;
            })
        );
        const { added, updated, removed } = classifyUpdates(updates, (id) => {
            return resultIds.has(id);
        });
        if (added.length + updated.length + removed.length === 0) {
            return;
        }
        const messages = await this.readMessages([...added, ...updated], messageCache);
        if (this.disposed) {
            return;
        }
        const removedIds = new Set(removed);
        const kept = (this.foundResults ?? [])
            .filter(({ ID }) => {
                return !removedIds.has(ID);
            })
            .map((result) => {
                // an updated message the cache misses keeps its previous copy
                return messages.get(result.ID) ?? result;
            });
        const newResults = added.flatMap((id) => {
            const message = messages.get(id);
            return message ? [message] : [];
        });
        const changed = this.highlights.invalidate([...updated, ...removed]);
        await this.addToResultSet(newResults);
        if (this.disposed) {
            return;
        }
        const updatedIds = new Set(updated);
        await this.highlights.load(
            kept
                .filter(({ ID }) => {
                    return updatedIds.has(ID);
                })
                .concat(newResults)
        );
        if (this.disposed) {
            return;
        }
        this.foundResults = kept.concat(newResults);
        this.publishResults();
        this.notifyHighlightsChange([...new Set([...changed, ...updated])]);
    }

    /**
     * Adds messages live updates added to the worker's result set, so it can highlight them. A failure only costs
     * their highlights.
     */
    private async addToResultSet(added: SearchResult[]) {
        if (added.length === 0) {
            return;
        }
        const result = await this.workerPromise;
        if (!result) {
            return;
        }
        const requests = added.map(({ ID, Time }) => {
            return { id: ID, time: Time };
        });
        try {
            await this.dbLock.runSearch(() => {
                return result.worker.addToResultSet(this.searchId, requests);
            });
        } catch (err) {
            this.logger.error(`failed to add ${requests.length} messages to the search result set`, err);
        }
    }

    private async readMessages(ids: string[], messageCache: MessageCache) {
        if (ids.length === 0) {
            return new Map<string, SearchResult>();
        }
        const db = await openContentSearchDB(this.userId);
        try {
            return await messageCache.readMessages(ids, db);
        } finally {
            db.close();
        }
    }

    private releaseSearch(worker: Comlink.Remote<SearchWorker>) {
        worker.releaseSearch(this.searchId).catch((err) => {
            this.logger.error('failed to release the search in the worker', err);
        });
    }

    /** The first results, and those of the page shown when the batches so far cover it. */
    private highlightedBeforePublishing(sorted: SearchResult[]): SearchResult[] {
        const first = sorted.slice(0, HIGHLIGHTED_BEFORE_PUBLISHING);
        if (!this.page) {
            return first;
        }
        const firstIds = new Set(
            first.map(({ ID }) => {
                return ID;
            })
        );
        return resultsAround(sorted, this.page)
            .filter(({ ID }) => {
                return !firstIds.has(ID);
            })
            .concat(first);
    }

    /** Highlights the results of the page shown that have no record yet, and tells. */
    private async loadPage() {
        if (this.disposed || !this.page || !this.sortedResults) {
            return;
        }
        const stored = await this.highlights.load(resultsAround(this.sortedResults, this.page));
        if (!this.disposed) {
            this.notifyHighlightsChange(stored);
        }
    }

    /** Highlights the rest of the results in the background, in the order they are listed. */
    private preloadHighlights() {
        if (this.disposed) {
            return;
        }
        this.highlights.startPreload(() => {
            return this.sortedResults ?? [];
        });
    }

    private notifyHighlightsChange(ids: string[]) {
        if (ids.length > 0) {
            this.onHighlightsChange.notify(ids);
        }
    }

    private sort(results: SearchResult[]): SearchResult[] {
        // Hits arrive bucket by bucket, in no particular order within a bucket. The element list takes
        // the results as their final order (see `providesOrderedResults`), so sort them here.
        return sortElements(results, this.params.sort, this.params.labelIDs[0] ?? '') as SearchResult[];
    }

    /** @param sorted `foundResults` sorted already */
    private publishResults(sorted?: SearchResult[]) {
        if (this.foundResults === undefined) {
            return;
        }
        this.sortedResults = sorted ?? this.sort(this.foundResults);
        this.onResults.notify(this.sortedResults);
    }

    /** disposes of all search related resources.
     * after this, none of the event (onResults, onError, onDisposed, onHighlightsChange) callbacks will be called anymore */
    dispose() {
        if (this.disposed) {
            return;
        }
        // TODO: cancel ongoing search, if any
        this.disposed = true;
        void this.workerPromise
            .then((result) => {
                if (result) {
                    this.releaseSearch(result.worker);
                }
            })
            .catch(() => {
                // no worker, nothing kept
            });
        this.highlights.clear();
        this.unsubscribeFromUpdates?.();
        this.unsubscribeFromUpdates = undefined;
        this.onDisposed.notify();
        this.onDisposed.clear();
        this.onResults.clear();
        this.onError.clear();
        this.onHighlightsChange.clear();
    }
}
