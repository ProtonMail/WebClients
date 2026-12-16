import type { IDBPDatabase } from 'idb';

import type { Engine, Entry, ExportEvent, Expression, ResultSet } from '@proton/proton-foundation-search';
import { ExportEventKind, Highlighting, SerDes } from '@proton/proton-foundation-search';

import { BlobCache } from '../../cache/BlobCache';
import type { OpenBlobTransaction } from '../../crypto/EncryptedBlobTransaction';
import { EncryptedBlobTransaction } from '../../crypto/EncryptedBlobTransaction';
import type { Database } from '../../db/schema';
import { isLoadEvent } from '../../utils/eventTypeGuards';
import { SearchLoop } from './SearchLoop';
import { createLocalSearchQueryOptions } from './queryOptions';
import { getResultSetIds } from './resultSets';
import { generateTimeBuckets } from './timeBuckets';

// The values are the same as what mobile has set in their codebase
const SMALLISH_CARDINALITY = 80;
const BUCKET_SIZE_SECONDS = 60n * 60n * 24n * 90n;

export class IndexReader {
    /**
     * @param engine `createMailSearchEngine()`'s, which lives in wasm memory: whoever creates it frees it, once done
     * with the reader. A writer passes the one it writes with: writes run one at a time, and it only reads between them.
     */
    constructor(
        private db: IDBPDatabase<Database>,
        private indexKey: CryptoKey,
        private readonly engine: Engine
    ) {}

    async count(): Promise<number> {
        let count = 0;
        await this.runExport(() => {
            count += 1;
        });
        return count;
    }

    async getAllIds(): Promise<string[]> {
        const ids: string[] = [];
        await this.runExport((entry) => {
            ids.push(entry.identifier());
        });
        return ids;
    }

    async getDocumentById(id: string): Promise<undefined | Record<string, any[]>> {
        return this.runExport((entry) => {
            if (entry.identifier() === id) {
                return JSON.parse(new TextDecoder('utf-8').decode(entry.serialize(SerDes.Json)));
            }
        });
    }

    /** note that the callback should not keep a reference to
     * any entry after runExport has finished, it will point
     * to invalid wasm memory. */
    private async runExport<T>(callback: (entry: Entry) => T | undefined): Promise<T | undefined> {
        const e = this.engine.export();
        const txn = await EncryptedBlobTransaction.start(undefined, this.db, this.indexKey);
        try {
            let event: ExportEvent | undefined;
            while ((event = e.next())) {
                if (isLoadEvent(event)) {
                    await txn.handleLoadEvent(event);
                } else if (event.kind() === ExportEventKind.Entry) {
                    const entry = event.entry();
                    if (entry) {
                        const predicateResult = callback(entry);
                        if (predicateResult !== undefined) {
                            return predicateResult;
                        }
                    }
                }
            }
        } finally {
            e.free();
        }
    }

    /**
     * Runs `exp` over the whole index, and sends the ids it finds through `resultCallback`, time bucket by time bucket
     * for a large result. Frees `exp`.
     *
     * @param oldestFirst walk the time buckets of a large result set from the oldest to the most recent,
     * so that the results streamed first are the ones listed first in an ascending time sort
     * @param keep run with `Highlighting.QueryHighlighter` and hand each bucket's result set to `keep`, which takes
     * ownership of it, right after its ids went to `resultCallback`: the caller grows the search's result set as it
     * runs, to highlight with. On abort or failure, what it was handed is partial.
     */
    async search(
        exp: Expression,
        resultCallback: (results: string[]) => void,
        abortSignal: AbortSignal,
        { oldestFirst = false, keep }: { oldestFirst?: boolean; keep?: (results: ResultSet) => void } = {}
    ): Promise<void> {
        performance.mark('search-foundation-start');
        const highlighting = keep ? Highlighting.QueryHighlighter : Highlighting.Off;
        const receive = (results: ResultSet | undefined) => {
            if (!results) {
                resultCallback([]);
                return;
            }
            resultCallback(getResultSetIds(results));
            if (keep) {
                keep(results);
            } else {
                results.free();
            }
        };

        try {
            await this.withSearchTxn(async (txn) => {
                const searchLoop = new SearchLoop(
                    this.engine,
                    txn,
                    exp.clone(),
                    createLocalSearchQueryOptions({ highlighting })
                );
                try {
                    const { cardinality, results } = await searchLoop.runUntilCardinality(abortSignal);
                    if (results) {
                        receive(results);
                    } else if (cardinality) {
                        if (cardinality.estimate().atMost <= SMALLISH_CARDINALITY) {
                            receive(await searchLoop.continueAfterCardinality(abortSignal));
                        } else {
                            const r = cardinality.range();
                            const range = { high: r.high, low: r.low };
                            searchLoop.dispose();
                            await this.runBucketedSearch(
                                range,
                                txn,
                                exp,
                                highlighting,
                                receive,
                                abortSignal,
                                oldestFirst
                            );
                        }
                    }
                } finally {
                    searchLoop.dispose();
                }
            });
        } finally {
            exp.free();
        }

        performance.measure('search-foundation', 'search-foundation-start');
    }

    /**
     * The hits of one search over the inclusive range of range keys (`Time`, in seconds) `range`, read through `txn`:
     * a caller that just wrote the index passes a transaction on the blob cache it warmed. The caller keeps owning
     * `exp`. Throws if aborted or if the search fails, rather than returning the hits found until then.
     */
    async searchRange(
        exp: Expression,
        range: { low: bigint; high: bigint },
        txn: OpenBlobTransaction,
        abortSignal: AbortSignal
    ): Promise<string[]> {
        const searchLoop = new SearchLoop(this.engine, txn, exp.clone(), createLocalSearchQueryOptions());
        const results = await searchLoop.runBucketedSearch(range, abortSignal);
        if (!results) {
            return [];
        }
        try {
            return getResultSetIds(results);
        } finally {
            results.free();
        }
    }

    /**
     * Runs `exp` over the messages of one `Time` second, with `Highlighting.QueryHighlighter`: for the messages live
     * updates add to a search that keeps its results to highlight (see `SearchWorker.addToResultSet`). The caller keeps
     * owning `exp`, and owns the returned set, which holds every message of that second that matches.
     */
    async searchAt(exp: Expression, time: number, abortSignal: AbortSignal): Promise<ResultSet> {
        const results = await this.withSearchTxn(
            async (txn) => {
                const searchLoop = new SearchLoop(
                    this.engine,
                    txn,
                    exp.clone(),
                    createLocalSearchQueryOptions({ highlighting: Highlighting.QueryHighlighter })
                );
                return searchLoop.runBucketedSearch({ low: BigInt(time), high: BigInt(time) }, abortSignal);
            },
            (found) => {
                found?.free();
            }
        );
        return results ?? this.engine.resultSet();
    }

    /**
     * Runs `search` on a blob transaction of its own, and verifies that the index didn't change under it once done.
     * The one place a search's blob reads are set up: a blob cache shared across searches goes here.
     *
     * @param discard frees what `search` returned, when the verification fails
     */
    private async withSearchTxn<T>(
        search: (txn: OpenBlobTransaction) => Promise<T>,
        discard?: (result: T) => void
    ): Promise<T> {
        const blobCache = new BlobCache();
        try {
            const txn = await EncryptedBlobTransaction.start(blobCache, this.db, this.indexKey);
            const result = await search(txn);
            try {
                await txn.verify(this.db.transaction('config'));
            } catch (err) {
                discard?.(result);
                throw err;
            }
            return result;
        } finally {
            blobCache.free();
        }
    }

    private async runBucketedSearch(
        range: { high: bigint; low: bigint },
        txn: OpenBlobTransaction,
        exp: Expression,
        highlighting: Highlighting.Off | Highlighting.QueryHighlighter,
        receive: (results: ResultSet | undefined) => void,
        abortSignal: AbortSignal,
        oldestFirst: boolean
    ) {
        const newestFirstBuckets = generateTimeBuckets(range.low, range.high, BUCKET_SIZE_SECONDS);
        const buckets = oldestFirst ? [...newestFirstBuckets].reverse() : newestFirstBuckets;
        let anyBucketHadHits = false;
        for (const bucket of buckets) {
            const searchLoop = new SearchLoop(
                this.engine,
                txn,
                exp.clone(),
                createLocalSearchQueryOptions({ highlighting })
            );
            const results = await searchLoop.runBucketedSearch(bucket, abortSignal);
            if (results && !results.isEmpty()) {
                anyBucketHadHits = true;
                receive(results);
            } else {
                results?.free();
            }
        }

        if (!anyBucketHadHits) {
            receive(undefined);
        }
    }

    close() {
        this.db.close();
    }
}
