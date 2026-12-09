import initText2HtmlWasm from '@protontech/mail-html-to-text-fast-wasm';

import type { NormalizedSearchParams } from '@proton/encrypted-search/models/mail';
import type { Engine, Expression, ResultSet } from '@proton/proton-foundation-search';

import { openContentSearchDB } from '../db/open';
import { createMailSearchEngine } from '../engine/create';
import { initWasm } from '../init';
import { IndexReader } from './IndexReader';
import { SearchSession } from './SearchSession';
import { buildQuery } from './query';

/** A safety net against searches that are never released: past this many kept, the oldest is freed. */
const MAX_KEPT_SEARCHES = 4;

export interface SearchOptions {
    /**
     * Keep the search's result set from when it starts, to highlight its results with, until `releaseSearch`. Off for
     * searches that never show highlights.
     */
    keepForHighlighting?: boolean;
}

/** A batch of results, sent while the search runs. An object, so it can carry more than ids later (scores). */
export interface SearchResultBatch {
    ids: string[];
}

export default class SearchWorker {
    private reader?: IndexReader;
    /** the kept searches, by `searchId`, oldest kept first */
    private readonly sessions = new Map<string, SearchSession>();
    /** the reader's, for as long as the worker lives */
    private engine?: Engine;
    private initPromise?: Promise<void>;
    private abortController?: AbortController;

    /** `onConnectionClosed` is called when the reader's connection is closed, after which every search fails. */
    async init(userId: string, indexKey: CryptoKey, onConnectionClosed: () => void): Promise<void> {
        // NOTE: if we ever use the reader here,
        // we also need to guard worker.init with the dbLock in Search.ts
        this.initPromise = (async () => {
            // html-to-text rebuilds the body text that highlights point into, as it was indexed
            await Promise.all([initWasm(), initText2HtmlWasm()]);
            const db = await openContentSearchDB(userId, () => {
                void onConnectionClosed();
            });
            // the kept result sets are bound to the engine they were found with
            for (const searchId of [...this.sessions.keys()]) {
                this.releaseSearch(searchId);
            }
            this.engine?.free();
            this.engine = createMailSearchEngine();
            this.reader = new IndexReader(db, indexKey, this.engine);
        })();
        await this.initPromise;
        this.initPromise = undefined;
    }

    private async getReader(): Promise<IndexReader> {
        if (this.initPromise) {
            await this.initPromise;
        }
        if (!this.reader) {
            throw new Error('init not called');
        }
        return this.reader;
    }

    /**
     * The query `params` run as, in the query language: what a search sends the leader's index worker to be told
     * about the messages it writes that match (see `OpenSearchMatcher`), without loading the engine in the tab.
     */
    getExpression(params: NormalizedSearchParams): string {
        const expression = buildQuery(params);
        try {
            return expression.toString();
        } finally {
            expression.free();
        }
    }

    /**
     * Runs the search `params` describe, under `searchId`, and sends the results as they come in.
     *
     * `searchId` is chosen by the caller and identifies the search in every later call. With `keepForHighlighting`,
     * the result set is kept from when the search starts, replacing the one kept under the same id (a run again after
     * missed updates), and grows with every batch: the results of the batches already sent can be highlighted while
     * the search still runs. An aborted or failed search frees what it kept, as its set is partial.
     *
     * Must run under `dbLock.runSearch`: it reads index blobs.
     *
     * `resultCallback` is a Comlink proxy: its calls go over their own port, so without waiting for them the
     * reply of this method could reach the main thread before the results, which closes the database once
     * the search is done. Across Comlink, each call returns a promise that resolves once the main thread has
     * handled it.
     */
    async search(
        searchId: string,
        params: NormalizedSearchParams,
        resultCallback: (batch: SearchResultBatch) => Promise<void>,
        { keepForHighlighting = false }: SearchOptions = {}
    ): Promise<void> {
        // if search is already running, abort it as we won't use the results anymore
        this.abortController?.abort();
        const reader = await this.getReader();
        const expression = buildQuery(params);
        const session = keepForHighlighting ? this.startSession(searchId, expression) : undefined;
        const abortController = new AbortController();
        this.abortController = abortController;
        const deliveries: Promise<void>[] = [];
        try {
            await reader.search(
                expression,
                (ids) => {
                    deliveries.push(resultCallback({ ids }));
                },
                this.abortController.signal,
                {
                    oldestFirst: params.sort.sort === 'Time' && !params.sort.desc,
                    keep: session
                        ? (results) => {
                              this.extendSession(searchId, session, results);
                          }
                        : undefined,
                }
            );
        } catch (err) {
            if (session && this.sessions.get(searchId) === session) {
                this.releaseSearch(searchId);
            }
            if (!(err instanceof Error && err.name === 'AbortError')) {
                throw err;
            }
        } finally {
            if (this.abortController === abortController) {
                this.abortController = undefined;
            }
            // Also when aborted or failing: batches sent before that are still on their way.
            await Promise.allSettled(deliveries);
        }
    }

    /**
     * Frees the kept result set of `searchId`. Does nothing for an unknown id, so a search can release whether or
     * not it kept anything.
     */
    releaseSearch(searchId: string): void {
        this.sessions.get(searchId)?.free();
        this.sessions.delete(searchId);
    }

    /** Keeps an empty result set with a copy of `expression` under `searchId`, for the search to grow. */
    private startSession(searchId: string, expression: Expression): SearchSession {
        if (!this.engine) {
            throw new Error('init not called');
        }
        const session = new SearchSession(this.engine.resultSet(), expression.clone());
        this.keep(searchId, session);
        return session;
    }

    /** Released meanwhile (or replaced, or evicted): `session` is freed, so the results go too. */
    private extendSession(searchId: string, session: SearchSession, results: ResultSet) {
        if (this.sessions.get(searchId) === session) {
            session.extend(results);
        } else {
            results.free();
        }
    }

    private keep(searchId: string, session: SearchSession) {
        this.releaseSearch(searchId);
        this.sessions.set(searchId, session);
        for (const [oldestId] of this.sessions) {
            if (this.sessions.size <= MAX_KEPT_SEARCHES) {
                break;
            }
            this.releaseSearch(oldestId);
        }
    }
}
