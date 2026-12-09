import type { ResultSet } from '@proton/proton-foundation-search';

/** The ids of the entries `set` holds. Frees the entries it reads; the set stays its owner's. */
export const getResultSetIds = (set: ResultSet): string[] => {
    return set.results().map((entry) => {
        try {
            return entry.identifier();
        } finally {
            // `results()` returns copies of the set's entries (foundation-search 3.0.1, `ResultSet::results` clones
            // them), each in a wasm allocation the caller owns: freeing them leaves `set` intact for whoever keeps it.
            entry.free();
        }
    });
};
