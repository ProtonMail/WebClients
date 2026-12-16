import {
    Highlighting,
    ImplicitTermFunction,
    QueryOptions,
    Ranking,
    ScoringMethod,
} from '@proton/proton-foundation-search';

import { LOCAL_SEARCH_MAXIMUM_DISTANCE, LOCAL_SEARCH_MINIMUM_SIMILARITY } from '../../engine/config';

/**
 * Query options for local mail search — aligned with
 * `mail-search/src/trigram_cache.rs::local_search_query_options`.
 *
 * Keeps ranking off so queries stay on the trigram fast path. `QueryHighlighter` stays on it too: it only keeps the
 * query's highlighters in the result set, for `ResultSet.highlight`. Terms typed without a function stay fuzzy (`~`),
 * as they were before 3.0 made them exact.
 *
 * @param highlighting `QueryHighlighter` for a search whose results are highlighted, `Off` for one that only needs ids
 */
export function createLocalSearchQueryOptions({
    highlighting = Highlighting.Off,
}: { highlighting?: Highlighting.Off | Highlighting.QueryHighlighter } = {}): QueryOptions {
    const options = new QueryOptions();
    options.setMinimumSimilarity(LOCAL_SEARCH_MINIMUM_SIMILARITY);
    options.setMaximumDistance(LOCAL_SEARCH_MAXIMUM_DISTANCE);
    options.setScoringMethod(ScoringMethod.TrigramSimilarity);
    options.setImplicitTermFunction(ImplicitTermFunction.Matches);
    options.setRanking(Ranking.Off);
    options.setHighlighting(highlighting);
    return options;
}
