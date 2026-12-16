import type { Expression, FoundEntry, ResultSet } from '@proton/proton-foundation-search';

import { getResultSetIds } from './resultSets';

/**
 * What the search worker keeps of a search whose results are highlighted: its result set, which highlights them, and
 * its query, to add the messages live updates bring in. Kept from when the search starts, it grows as the search finds
 * results. Lives in wasm memory: `free` it once the search is released.
 *
 * ## Why more than one result set
 *
 * The search itself only ever needs one set: its time buckets cover disjoint ranges of `Time`, so each bucket is
 * `extend`ed into `set`, which sums their statistics as if one search had run over the whole index.
 *
 * Messages added by live updates are the exception. The search's set holds no entry for them, so `addToResultSet`
 * runs the query again over the message's `Time` only. That is as narrow as a query gets (the range key is the only
 * restriction below a query, and messages have no indexed id), so the set it returns holds every match of that
 * second, which can include messages the search already holds. foundation-search (3.0.1) then leaves no way to fold
 * that set into `set`:
 * - `extend` takes disjoint sets only: it throws `Overlap`, and consumes its argument either way.
 * - `merge`, for sets over the same documents, refuses a set that has been extended, which `set` always is.
 * - A set can't be filtered down to the entries wanted: there is no API to remove or retain entries.
 *
 * So `add` extends `set` when the new set shares no message with the session, and otherwise keeps it in `apart`,
 * whole. `find` reads the entries of `set` and then of each set in `apart`, in the order they were added, the later
 * winning: theirs is the most recent copy of a message. An entry is highlighted with the set it comes from, which holds
 * the query's highlighters, so highlights work the same for every set.
 *
 * What this doesn't solve: an entry of an `apart` set is scored relative to its own small set, and the copy in `set`
 * it replaced still counts in `set`'s statistics. Neither matters to highlighting. Both matter to sorting by score:
 * that needs foundation-search to remove or replace entries of a set (e.g. a `retain(ids)`, or an `extend` that
 * replaces overlapping entries), which would also make `apart` unnecessary.
 */
export class SearchSession {
    /**
     * Sets added next to `set` because they share a message with it: their highlights work, their scores don't
     * compare. The later added the newer.
     */
    private readonly apart: ResultSet[] = [];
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

    /**
     * Adds the results a live update brought in, and takes ownership of `results`: into the search's set when it
     * shares no message with the session, which keeps scores comparable, otherwise next to it, its entries winning.
     */
    add(results: ResultSet) {
        if (results.isEmpty()) {
            results.free();
            return;
        }
        const entries = this.readEntries();
        const overlaps = getResultSetIds(results).some((id) => {
            return entries.has(id);
        });
        this.freeEntries();
        if (overlaps) {
            this.apart.push(results);
        } else {
            this.set.extend(results);
        }
    }

    /** The entry of `id` and the set to highlight it with, `undefined` when the search holds none for it. */
    find(id: string): { set: ResultSet; entry: FoundEntry } | undefined {
        return this.readEntries().get(id);
    }

    free() {
        this.freeEntries();
        this.set.free();
        for (const set of this.apart) {
            set.free();
        }
        this.expression.free();
    }

    private readEntries() {
        if (!this.entries) {
            const entries = new Map<string, { set: ResultSet; entry: FoundEntry }>();
            // the sets added last win: theirs is the most recent copy of a message
            for (const set of [this.set, ...this.apart]) {
                for (const entry of set.results()) {
                    const id = entry.identifier();
                    entries.get(id)?.entry.free();
                    entries.set(id, { set, entry });
                }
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
