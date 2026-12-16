import type { MessageCacheEntry } from '../indexation/MessageCache';
import type { Logger } from '../utils/logger';
import type { HighlightOutcome, HighlightRequest, ResultHighlights } from './highlights';

/** How many results a background preload highlights per worker call. */
const PRELOAD_CHUNK_SIZE = 50;
/** How many records a background preload fills the store up to: past that, results show without highlights. */
const PRELOAD_CAP = 500;

/** The worker's `highlightResults` for one search. */
type HighlightResults = (requests: HighlightRequest[]) => Promise<HighlightOutcome[]>;

/**
 * The highlights of a search's results, loaded from the search worker. Owned by `Search`, which decides when to load
 * what: this keeps the records, and makes sure none outlives an invalidation of its message.
 */
export class HighlightStore {
    private readonly records = new Map<string, ResultHighlights>();
    /** results the worker had nothing to highlight for (`no-entry`, `not-in-cache`): not asked again until invalidated */
    private readonly unhighlightable = new Set<string>();
    /** bumped when a message's record is invalidated: a reply requested before is not stored */
    private readonly generations = new Map<string, number>();
    /** bumped by `clear`, for the replies of every message at once */
    private epoch = 0;
    /**
     * the ids a request runs for, and that request: another doesn't ask for them meanwhile. An invalidation drops
     * them, as the reply won't be stored.
     */
    private readonly inFlight = new Map<string, object>();
    private preload?: { stopped: boolean };

    constructor(
        private readonly highlightResults: HighlightResults,
        private readonly logger: Logger,
        /** called with the ids each preload chunk stored records for */
        private readonly onPreloaded: (ids: string[]) => void
    ) {}

    get(id: string): ResultHighlights | undefined {
        return this.records.get(id);
    }

    /**
     * Highlights those of `results` that have no record yet and aren't being highlighted already, in one worker call,
     * and returns the ids it stored a record for. Doesn't notify.
     */
    async load(results: MessageCacheEntry[]): Promise<string[]> {
        return this.request(results.filter(this.isMissing));
    }

    /**
     * Highlights `sortedResults()` in order, chunk by chunk, until the store holds `PRELOAD_CAP` records, reading the
     * results again for each chunk so it follows the updates. Replaces a preload that runs.
     */
    startPreload(sortedResults: () => MessageCacheEntry[]) {
        this.stopPreload();
        const preload = { stopped: false };
        this.preload = preload;
        void this.runPreload(sortedResults, preload);
    }

    stopPreload() {
        if (this.preload) {
            this.preload.stopped = true;
            this.preload = undefined;
        }
    }

    /** Drops what is known of `ids`: a reply requested before is not stored. Returns those that had a record. */
    invalidate(ids: string[]): string[] {
        const dropped: string[] = [];
        for (const id of ids) {
            this.generations.set(id, this.generationOf(id) + 1);
            this.unhighlightable.delete(id);
            this.inFlight.delete(id);
            if (this.records.delete(id)) {
                dropped.push(id);
            }
        }
        return dropped;
    }

    /** Stops the preload and drops every record: no reply requested before is stored. Returns the dropped ids. */
    clear(): string[] {
        this.stopPreload();
        this.epoch += 1;
        const dropped = [...this.records.keys()];
        this.records.clear();
        this.unhighlightable.clear();
        this.generations.clear();
        this.inFlight.clear();
        return dropped;
    }

    private readonly isMissing = ({ ID }: MessageCacheEntry) => {
        return !this.records.has(ID) && !this.unhighlightable.has(ID) && !this.inFlight.has(ID);
    };

    private generationOf(id: string) {
        return this.generations.get(id) ?? 0;
    }

    private async runPreload(sortedResults: () => MessageCacheEntry[], preload: { stopped: boolean }) {
        /** asked once per preload, whatever came of it, so a failing chunk isn't asked again */
        const asked = new Set<string>();
        while (!preload.stopped && this.records.size < PRELOAD_CAP) {
            const size = Math.min(PRELOAD_CHUNK_SIZE, PRELOAD_CAP - this.records.size);
            const chunk = sortedResults()
                .filter((result) => {
                    return !asked.has(result.ID) && this.isMissing(result);
                })
                .slice(0, size);
            if (chunk.length === 0) {
                break;
            }
            for (const { ID } of chunk) {
                asked.add(ID);
            }
            const stored = await this.request(chunk);
            if (!preload.stopped && stored.length > 0) {
                this.onPreloaded(stored);
            }
        }
        if (this.preload === preload) {
            this.preload = undefined;
        }
    }

    /** Like `requestUnguarded`, with `results` in flight until it is done. */
    private async request(results: MessageCacheEntry[]): Promise<string[]> {
        if (results.length === 0) {
            return [];
        }
        const owner = {};
        for (const { ID } of results) {
            this.inFlight.set(ID, owner);
        }
        try {
            return await this.requestUnguarded(results);
        } finally {
            for (const { ID } of results) {
                if (this.inFlight.get(ID) === owner) {
                    this.inFlight.delete(ID);
                }
            }
        }
    }

    /** Highlights `results`, and returns the ids it stored a record for. */
    private async requestUnguarded(results: MessageCacheEntry[]): Promise<string[]> {
        const epoch = this.epoch;
        const generations = new Map(
            results.map(({ ID }) => {
                return [ID, this.generationOf(ID)];
            })
        );
        let outcomes: HighlightOutcome[];
        try {
            outcomes = await this.highlightResults(
                results.map(({ ID, Time }) => {
                    return { id: ID, time: Time };
                })
            );
        } catch (err) {
            this.logger.error(`failed to highlight ${results.length} search results`, err);
            return [];
        }
        if (epoch !== this.epoch) {
            return [];
        }
        const stored: string[] = [];
        for (const outcome of outcomes) {
            if (generations.get(outcome.id) !== this.generationOf(outcome.id)) {
                continue;
            }
            if (outcome.kind === 'highlighted') {
                this.records.set(outcome.id, outcome.highlights);
                stored.push(outcome.id);
            } else {
                this.unhighlightable.add(outcome.id);
            }
        }
        return stored;
    }
}
