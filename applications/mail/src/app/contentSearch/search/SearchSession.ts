import type { Expression, FoundEntry, ResultSet } from '@proton/proton-foundation-search';

/**
 * What the search worker keeps of a search whose results are highlighted: its result set, which highlights them, and
 * its query, to add the messages live updates bring in. Kept from when the search starts, it grows as the search finds
 * results. Lives in wasm memory: `free` it once the search is released.
 */
export class SearchSession {
    /** Each id's entry and the set it comes from, read once: `results()` recomputes every entry on each call. */
    private entries?: Map<string, { set: ResultSet; entry: FoundEntry }>;

    constructor(
        private readonly set: ResultSet,
        /** owned by the session */
        readonly expression: Expression
    ) {}

    /**
     * Adds the results of one more time bucket, as the search finds them: it takes ownership of `results`. The time
     * buckets are disjoint, so this never throws `Overlap`.
     */
    extend(results: ResultSet) {
        this.set.extend(results);
        this.freeEntries();
    }

    /** The entry of `id` and the set to highlight it with, `undefined` when the search holds none for it. */
    find(id: string): { set: ResultSet; entry: FoundEntry } | undefined {
        return this.readEntries().get(id);
    }

    free() {
        this.freeEntries();
        this.set.free();
        this.expression.free();
    }

    private readEntries() {
        if (!this.entries) {
            const entries = new Map<string, { set: ResultSet; entry: FoundEntry }>();
            for (const entry of this.set.results()) {
                entries.set(entry.identifier(), { set: this.set, entry });
            }
            this.entries = entries;
        }
        return this.entries;
    }

    private freeEntries() {
        for (const { entry } of this.entries?.values() ?? []) {
            entry.free();
        }
        this.entries = undefined;
    }
}
