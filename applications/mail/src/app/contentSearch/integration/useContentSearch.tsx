import { useEffect, useMemo, useRef, useState } from 'react';

import { c } from 'ttag';

import { useAddresses } from '@proton/account/addresses/hooks';
import { useUser } from '@proton/account/user/hooks';
import { useGetUserKeys } from '@proton/account/userKeys/hooks';
import { useApi } from '@proton/app-context/useApi';
import { useConfig } from '@proton/app-context/useConfig';
import { useNotifications } from '@proton/app-context/useNotifications';
import { defaultESIndexingState, defaultESStatus } from '@proton/encrypted-search/constants';
import type { IndexingMetrics } from '@proton/encrypted-search/esHelpers/esProgress';
import type { ESCallbacks } from '@proton/encrypted-search/models/esCallbacks';
import type { EncryptedSearchFunctions } from '@proton/encrypted-search/models/esFunctions';
import type { ESIndexingState, ESTimepoint } from '@proton/encrypted-search/models/interfaces';
import type { NormalizedSearchParams } from '@proton/encrypted-search/models/mail';

import { isSearch } from '../../helpers/elements';
import { useGetMessageKeys } from '../../hooks/message/useGetMessageKeys';
import type { ESBaseMessage, ESMessageContent } from '../../models/encryptedSearch';
import { esSearching, selectPage, selectPageSize, selectSearch } from '../../store/elements/elementsSelectors';
import { useMailSelector } from '../../store/hooks';
import { getSharedIndexService, retainSharedIndexService } from '../indexation/IndexService';
import type { MetricService } from '../metrics/MetricService';
import type { ContentSearchEndReason } from '../metrics/interface';
import { SearchService } from '../search/SearchService';
import { createTabLogger } from '../utils/logger';
import { ESAdapter, type ESStatusConcrete } from './ESAdapter';

type FunctionsV1 = EncryptedSearchFunctions<ESBaseMessage, NormalizedSearchParams, ESMessageContent>;
// The reactive surface (esStatus/esIndexingProgressState/progressRecorderRef) is owned by the hook,
// not the adapter, so the hook can rebuild the functions object when it changes — mirroring V1.
export type FunctionsV2 = Omit<FunctionsV1, 'esStatus' | 'esIndexingProgressState' | 'progressRecorderRef'> & {
    /** v2-only: not part of the generic `EncryptedSearchFunctions` surface v1 also implements. */
    reportResultOpened: (...args: Parameters<MetricService['resultOpened']>) => void;
    reportResultAction: (...args: Parameters<MetricService['resultActionPerformed']>) => void;
    endSearchSession: (endReason: ContentSearchEndReason) => void;
    startSearchSession: () => void;
};
/** `useContentSearch`'s return type: the generic v1 surface plus the v2-only additions above. */
export type ContentSearchFunctions = FunctionsV1 &
    Pick<FunctionsV2, 'reportResultOpened' | 'reportResultAction' | 'endSearchSession' | 'startSearchSession'>;

interface Props {
    refreshMask: number;
    esCallbacks: ESCallbacks<ESBaseMessage, NormalizedSearchParams, ESMessageContent>;
    onMetadataIndexed?: (metrics: IndexingMetrics) => void;
    /**
     * Whether v2 is the engine in charge this session (`ContentSearch` flag + the `OVERRIDE_SEARCH_V2`
     * debug toggle, see `EncryptedSearchProvider`). When it isn't, nothing here may drive an indexing
     * job or push status/progress: the provider hands v1's functions to the UI, so anything this hook
     * reports goes nowhere.
     */
    isActive: boolean;
    metricService: MetricService;
}

/**
 * The provider spreads the returned functions into the context value, and consumers destructure and
 * call them detached (e.g. `const { encryptedSearch } = useEncryptedSearchContext()`). Both require
 * own, `this`-bound properties, so we expose the {@link ESAdapter} (whose methods live on the
 * prototype) as a plain object literal of instance-bound methods.
 */
const toBoundFunctions = (adapter: ESAdapter): FunctionsV2 => ({
    encryptedSearch: adapter.encryptedSearch.bind(adapter),
    cacheIndexedDB: adapter.cacheIndexedDB.bind(adapter),
    handleEvent: adapter.handleEvent.bind(adapter),
    shouldHighlight: adapter.shouldHighlight.bind(adapter),
    highlightString: adapter.highlightString.bind(adapter),
    highlightMetadata: adapter.highlightMetadata.bind(adapter),
    enableEncryptedSearch: adapter.enableEncryptedSearch.bind(adapter),
    enableContentSearch: adapter.enableContentSearch.bind(adapter),
    isSearchResult: adapter.isSearchResult.bind(adapter),
    esDelete: adapter.esDelete.bind(adapter),
    initializeES: adapter.initializeES.bind(adapter),
    pauseContentIndexing: adapter.pauseContentIndexing.bind(adapter),
    pauseMetadataIndexing: adapter.pauseMetadataIndexing.bind(adapter),
    correctDecryptionErrors: adapter.correctDecryptionErrors.bind(adapter),
    toggleEncryptedSearch: adapter.toggleEncryptedSearch.bind(adapter),
    getCache: adapter.getCache.bind(adapter),
    resetCache: adapter.resetCache.bind(adapter),
    reportResultOpened: adapter.reportResultOpened.bind(adapter),
    reportResultAction: adapter.reportResultAction.bind(adapter),
    endSearchSession: adapter.endSearchSession.bind(adapter),
    startSearchSession: adapter.startSearchSession.bind(adapter),
});

/**
 * Content-search counterpart of {@link useEncryptedSearch}. It exposes the same
 * {@link EncryptedSearchFunctions} surface — implemented, hook-free, in {@link ESAdapter} — so it can
 * be swapped in behind the `ContentSearch` feature flag. This hook owns the adapter's lifecycle and,
 * mirroring V1, the reactive surface (esStatus/esIndexingProgressState/progressRecorderRef): the
 * adapter drives these through the setters passed at construction, and the hook rebuilds the returned
 * functions object whenever they change so consumers re-render — exactly like `useEncryptedSearch`.
 */
export const useContentSearch = ({ esCallbacks, isActive, metricService }: Props): ContentSearchFunctions => {
    const api = useApi();
    const { APP_VERSION } = useConfig();
    const [user] = useUser();
    const getUserKeys = useGetUserKeys();
    const [addresses] = useAddresses();
    const getMessageKeys = useGetMessageKeys();
    const { createNotification } = useNotifications();

    // The reactive surface, owned by the hook. The adapter pushes updates into these via the setters
    // passed at construction (see below). progressRecorderRef stays a ref like in V1 — it's the raw
    // [indexed, total] counter — but it's paired with the esIndexingProgressState state update so a
    // progress tick still triggers a re-render (a ref write alone wouldn't).
    // Created once per tab, so the lines of each tab carry an id of their own.
    const [logger] = useState(createTabLogger);
    const [esStatus, setESStatus] = useState<ESStatusConcrete>(defaultESStatus);
    const [esIndexingProgressState, setESIndexingProgressState] = useState<ESIndexingState>(defaultESIndexingState);
    const progressRecorderRef = useRef<ESTimepoint>([0, 0]);
    // Bumped when the adapter's highlight functions may return something else: a new functions object re-renders the
    // views that highlight, as they key their memos on those functions.
    const [highlightsVersion, setHighlightsVersion] = useState(0);

    // A ref, not useMemo: the adapter owns imperative state that must survive every render — the
    // lazily cold-started search worker and the current search state (see ESAdapter.searchService/lastSearch).
    // useMemo is only a hint (React may drop and recompute it), which would silently re-cold-start
    // the worker and lose the cache. The ref also lets us keep a single stable instance while the
    // per-render deps (esCallbacks, which change most renders) are refreshed
    // onto it below — rather than recreating it, which is what encoding them as memo deps would do.
    // It only depends on the userID which doesn't change within the lifetime of the app.
    const adapterRef = useRef<ESAdapter>(undefined);
    // A singleton, so the same instance on every render.
    const indexService = getSharedIndexService(user.ID, APP_VERSION, api, getUserKeys, getMessageKeys, logger);
    if (!adapterRef.current) {
        const searchService = new SearchService(
            user.ID,
            getUserKeys,
            indexService.dbLock,
            logger,
            metricService,
            (expression, listener) => {
                return indexService.subscribeToExpressionUpdates(expression, listener);
            }
        );
        adapterRef.current = new ESAdapter({
            searchService,
            indexService,
            metricService,
            esCallbacks,
            updateESStatus: setESStatus,
            updateESProgress: (timepoint, progressState) => {
                progressRecorderRef.current = timepoint;
                setESIndexingProgressState(progressState);
            },
            notifyIndexingFailed: () => {
                createNotification({
                    text: c('Error').t`A problem occurred, please try again.`,
                    type: 'error',
                });
            },
            logger,
            onHighlightsChange: () => {
                setHighlightsVersion((version) => {
                    return version + 1;
                });
            },
        });
    }
    const adapter = adapterRef.current;
    // Refresh the per-render dependencies on the (stable) adapter so its bound methods never read stale values.
    adapter.updateESCallbacks(esCallbacks);
    adapter.metricService.addresses = addresses;

    // The index service takes part in electing the tab that indexes once initialized: it leaves when the app goes.
    useEffect(() => {
        return retainSharedIndexService();
    }, []);

    const isSearchOpen = isSearch(useMailSelector(selectSearch));
    useEffect(() => {
        if (isActive && !isSearchOpen) {
            adapter.leaveSearch();
        }
    }, [isActive, adapter, isSearchOpen]);

    const page = useMailSelector(selectPage);
    const pageSize = useMailSelector(selectPageSize);
    useEffect(() => {
        adapter.showPage(page, pageSize);
    }, [adapter, page, pageSize]);

    const isSearching = useMailSelector(esSearching);

    // Rebuild the functions object whenever the reactive surface changes — the same mechanism V1 uses
    // (its `useMemo` keyed on esStatus/esIndexingProgressState). The bound method surface is stable, so
    // a new object identity here is what propagates fresh status/progress to consumers.
    return useMemo<ContentSearchFunctions>(
        () => ({
            ...toBoundFunctions(adapter),
            esStatus: {
                ...esStatus,
                // we don't have a cache and doesn't do partial searches
                getCacheStatus: () => ({ isCacheReady: true, isCacheLimited: false }),
                isSearchPartial: false,
                // Whether a search is in flight is counted around every `encryptedSearch` call by
                // `useApplyEncryptedSearch` — for v2 that is this adapter, and the count spans the
                // whole search, since `encryptedSearch` doesn't resolve until the search is done.
                isSearching,
            },
            esIndexingProgressState,
            progressRecorderRef,
        }),
        // eslint-disable-next-line react-hooks/exhaustive-deps -- highlightsVersion renews the bound functions
        [adapter, esStatus, esIndexingProgressState, isSearching, highlightsVersion]
    );
};
