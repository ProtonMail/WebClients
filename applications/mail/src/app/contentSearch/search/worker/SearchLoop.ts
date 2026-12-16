import type {
    CollectionCardinality,
    Engine,
    Expression,
    QueryOptions,
    ResultSet,
    SearchEvent,
    SearchRun,
} from '@proton/proton-foundation-search';
import { SearchEventKind } from '@proton/proton-foundation-search';

import type { OpenBlobTransaction } from '../../crypto/EncryptedBlobTransaction';
import { isLoadEvent } from '../../utils/eventTypeGuards';

/**
 * Drives one query run: answers its blob loads through `blobTxn` and hands back its result set. Whoever receives a
 * `ResultSet` from it owns it: read the ids with `getResultSetIds`, keep it to highlight, and free it.
 */
export class SearchLoop {
    private searchRun?: SearchRun;
    private cardinality?: CollectionCardinality;

    constructor(
        private readonly engine: Engine,
        private readonly blobTxn: OpenBlobTransaction,
        private readonly exp: Expression,
        private readonly queryOptions: QueryOptions
    ) {}

    /** Runs until the size of the result is predicted, unless the results come first. */
    public runUntilCardinality(abortSignal: AbortSignal) {
        return this.run(true, abortSignal);
    }

    public async continueAfterCardinality(abortSignal: AbortSignal): Promise<ResultSet | undefined> {
        if (!this.cardinality) {
            throw new Error('Missing cardinality');
        }
        const { results } = await this.run(false, abortSignal);
        return results;
    }

    public async runBucketedSearch(
        range: { low: bigint; high: bigint },
        abortSignal: AbortSignal
    ): Promise<ResultSet | undefined> {
        if (this.searchRun) {
            throw new Error('Search already created');
        }

        performance.mark('search-bucket-start');
        this.queryOptions.setRangeLookup(range.low, range.high);
        const { results } = await this.run(false, abortSignal);

        performance.measure('search-bucket', {
            start: 'search-bucket-start',
            detail: {
                hits: results?.len(),
                low: range.low.toString(),
                high: range.high.toString(),
            },
        });
        return results;
    }

    private async run(
        stopAtCardinality: boolean,
        abortSignal: AbortSignal
    ): Promise<{
        results?: ResultSet | undefined;
        cardinality?: CollectionCardinality | undefined;
    }> {
        if (!this.searchRun) {
            this.searchRun = this.engine
                .query()
                .withStructuredExpression(this.exp)
                .withOptions(this.queryOptions)
                .run();
        }

        let results: ResultSet | undefined;
        let event: SearchEvent | undefined;
        try {
            while ((event = this.searchRun.next())) {
                abortSignal.throwIfAborted();
                if (isLoadEvent(event)) {
                    performance.mark('search-foundation-read-blob');
                    await this.blobTxn.handleLoadEvent(event);
                } else if (event.kind() === SearchEventKind.Results) {
                    performance.mark('search-foundation-results');
                    const resultSet = event.results();
                    // A run ends with one result set: foundation-search (3.0.1, `SearchRun::next`) emits `Results`
                    // once, when the search is exhausted. It doesn't promise that no event follows, which is why the
                    // run is still driven to its end. A second set would break that contract, and nothing says it
                    // would be disjoint from the first, so it isn't combined: the first is the query's result set.
                    if (results) {
                        resultSet?.free();
                        console.warn(
                            '[ContentSearch] a search run reported more than one result set, ignored the later one'
                        );
                    } else {
                        results = resultSet;
                    }
                } else if (event.kind() === SearchEventKind.Cardinality) {
                    if (stopAtCardinality) {
                        const cardinality = event.cardinality();
                        this.cardinality = cardinality;
                        return { cardinality };
                    }
                }
                abortSignal.throwIfAborted();
            }
        } catch (e) {
            // An abort or a failure must reach the caller: partial hits would read as messages that don't match
            results?.free();
            if (stopAtCardinality) {
                this.dispose();
            }
            throw e;
        } finally {
            if (!stopAtCardinality) {
                this.dispose();
            }
        }

        return { results };
    }

    public dispose() {
        this.searchRun?.free();
        this.cardinality?.free();
        this.searchRun = undefined;
        this.cardinality = undefined;
    }
}
