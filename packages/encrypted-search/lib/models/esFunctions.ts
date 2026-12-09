import type { JSX, MutableRefObject } from 'react';

import type { DecryptedKey } from '@proton/shared/lib/interfaces/Key';

import type { CachedItem, ESEvent, ESIndexingState, ESItem, ESItemInfo, ESStatus, ESTimepoint } from './interfaces';

/**
 * What the initial checks concluded about the index: enough to tell whether it can serve searches
 */
export interface ESSettledState {
    dbExists: boolean;
    esEnabled: boolean;
    contentIndexingDone: boolean;
}

/**
 * Options for the initial checks run at startup
 */
export interface ESInitializeOptions {
    /**
     * Called with what the checks concluded, which happens earlier than the returned promise resolves
     * whenever indexing has to be resumed or restarted. Consumers that need to know where they stand -
     * rather than when the work is over - should wait on this.
     */
    onStateSettled?: (state: ESSettledState) => void;
}

/**
 * Show or update the search results in the UI
 */
export type ESSetResultsList<ESItemMetadata, ESItemContent> = (
    Elements: ESItem<ESItemMetadata, ESItemContent>[]
) => void;

/**
 * Return the user keys
 */
export type GetUserKeys = () => Promise<DecryptedKey[]>;

/**
 * Extract ID and timepoint from an item, encrypted or otherwise
 */
export type GetItemInfo<ESItemMetadata> = (item: ESItemMetadata) => ESItemInfo;

/**
 * Types of ES functions
 */
export type EncryptedSearch<ESItemMetadata, ESItemContent> = (
    setResultsList: ESSetResultsList<ESItemMetadata, ESItemContent>,
    minimumItems?: number
) => Promise<boolean>;

export type EncryptedSearchExecution<ESItemMetadata, ESItemContent, ESSearchParameters> = (
    setResultsList: ESSetResultsList<ESItemMetadata, ESItemContent>,
    esSearchParams: ESSearchParameters,
    minimumItems: number | undefined,
    sendMetricsOnSearch?: boolean
) => Promise<boolean>;
export type HighlightField = 'subject' | 'body' | 'address' | 'oneTimeCode';

/**
 * The message and field being highlighted, so that highlighting can depend on the matches of that
 * message rather than only on the search keywords
 */
export interface HighlightTarget {
    id: string;
    field: HighlightField;
}

export type HighlightString = (target: HighlightTarget, content: string, setAutoScroll: boolean) => string;

export type HighlightMetadata = (
    target: HighlightTarget,
    metadata: string,
    isBold?: boolean,
    trim?: boolean
) => { numOccurrences: number; resultJSX: JSX.Element };

export type EnableContentSearch = (options?: {
    isRefreshed?: boolean | undefined;
    isBackgroundIndexing?: boolean;
    notify?: boolean | undefined;
}) => Promise<void>;

export type EnableEncryptedSearch = (options?: {
    isRefreshed?: boolean | undefined;
    isBackgroundIndexing?: boolean;
    showErrorNotification?: boolean;
    notify?: boolean;
}) => Promise<boolean>;

/**
 * Core functionalities of ES to be used in the product
 */
export interface EncryptedSearchFunctions<ESItemMetadata, ESSearchParameters, ESItemContent = void> {
    /**
     * Run a new encrypted search or increment an existing one (the difference is handled internally).
     * @param setResultsList a callback that will be given the items to show, i.e. those found as search
     * results, and that should handle the UI part of displaying them to the users
     * @param minimumItems is the optional smallest number of items that the search is expected to produce.
     * If specified this parameter instructs the search to try finding at least this number of items from disk,
     * both in case of a new search with limited cache and in case of an incremented search
     * @returns a boolean indicating the success of the search
     */
    encryptedSearch: EncryptedSearch<ESItemMetadata, ESItemContent>;

    /**
     * Insert the <mark></mark> highlighting markdown in a string and returns a string containing it,
     * which then needs to be displayed in the UI. Note that the keywords to highlight are extracted
     * directly with the getSearchParams callback
     * @param target the message and field the content belongs to
     * @param content the string where to insert the markdown
     * @param setAutoScroll whether to insert the data-auto-scroll attribute to the first istance of
     * the inserted mark tags. The UI should automatically scroll, if possible, to said first tag
     * @returns the string containing the markdown
     */
    highlightString: HighlightString;

    /**
     * Inserts the <mark></mark> highlighting markdown in a string and returns directly the JSX node
     * to be used in React
     * @param target the message and field the metadata belongs to
     * @param metadata the string where to insert the markdown
     * @param isBold specifies whether the text should also be bolded (e.g. in some headers)
     * @param trim specifies whether to substitute the initial portion of the string by an ellipsis
     * if it's too long
     * @returns an object containing two properties: numOccurrences is the total number of times the
     * markdown tag has been added to the given string, while resultJSX is the actual React node to be
     * displayed
     */
    highlightMetadata: HighlightMetadata;

    /**
     * Start indexing metadata only
     * @param isRefreshed is only used to be forward to the metrics route for statistical purposes.
     * Whenever the user manually starts indexing, the latter shouldn't be specified (and defaults to false)
     */
    enableEncryptedSearch: EnableEncryptedSearch;

    /**
     * Start indexing for the first time or resume it after the user paused it. It optionally accepts
     * an object with two properties.
     * @param notify specifies whether any pop-up banner will be displayed to the user indicating success
     * or failure of the indexing process
     * @param isRefreshed is only used to be forward to the metrics route for statistical purposes.
     * Whenever the user manually starts indexing, the latter shouldn't be specified (and defaults to false).
     * @param isResumed specifies whether to resume previously paused indexing processes. The difference is that
     * if it's not specified only those processes that were halted and, therefore, have the INDEXING status
     * saved will be resumed. If it's set to true, instead, also those that were paused, i.e. have the PAUSED
     * status, are resumed as well
     */
    enableContentSearch: EnableContentSearch;

    /**
     * Process events (according to the provided callbacks). It should be used in whatever event handling
     * system the product uses to correctly sync the ES database.
     * @param event a single event containing a change to the items stored in the ES database
     */
    handleEvent: (event: ESEvent<ESItemMetadata> | undefined) => Promise<void>;

    /**
     * Resolve once the events currently queued by `handleEvent` have finished syncing to the ES
     * database. `handleEvent` only enqueues the sync (it returns before the DB write happens), so
     * awaiting this is the only way for a caller to know the ES database actually reflects the events
     * it has forwarded — e.g. before reading from it to feed another index.
     */
    waitForSyncing?: () => Promise<void>;

    /**
     * @param ID the item ID
     * @returns whether a given item, specified by its ID, is part of the currently shown search results or not.
     * It returns false if a search is not happening on going
     */
    isSearchResult: (ID: string) => boolean;

    /**
     * Wipe all local data related to ES, both from IndexedDB and local storage
     */
    esDelete: () => Promise<void>;

    /**
     * @returns whether some conditions to apply highlighting are met, i.e. whether a search is
     * on and there are keywords. For example in cases where the user only specifies filters
     * and not keywords, this function returns false
     */
    shouldHighlight: () => boolean;

    /**
     * Run some initial checks on the status of ES. This must be the first function that
     * the EncryptedSearchProvider runs, as it checks for new events, continues indexing in
     * case a previous one was started, checks whether the index key is still accessible
     */
    initializeES: (options?: ESInitializeOptions) => Promise<void>;

    /**
     * Pause the currently ongoing content indexing process, if any
     */
    pauseContentIndexing: () => Promise<void>;

    /**
     * Pause the currently ongoing metadata indexing process, if any
     */
    pauseMetadataIndexing: () => Promise<void>;

    /**
     * Wrapper around `correctDecryptionErrors` es callback, used to correct previous decryption errors after a key recovery
     */
    correctDecryptionErrors: () => Promise<number>;

    /**
     * Start the caching routine, i.e. fetching and decrypting as many items from the ES
     * database as possible to be stored in memory for quick access
     * @returns the reference to the current cache
     */
    cacheIndexedDB: () => Promise<void>;

    /**
     * Deactivates ES. This does not remove anything, and the database keeps being synced.
     * It is used to switch ES temporarily off in cases when server side search is available.
     */
    toggleEncryptedSearch: () => Promise<void>;

    /**
     * Returns the ES cache, a map of indexed items. If the cache is not initialized, the return will be an empty map
     */
    getCache: () => Map<string, CachedItem<ESItemMetadata, ESItemContent>>;

    /**
     * Reset the cache to its default empty state
     */
    resetCache: () => void;

    /**
     * An object containing the different variables related to Encrypted Search status
     */
    esStatus: ESStatus<ESItemMetadata, ESItemContent, ESSearchParameters>;

    /**
     * A reference object to two values related to an IndexedDB operation status.
     * The first number in the returned list is the current number of items processed while
     * the second is the total number of items to process. It is useful to show a progress bar.
     */
    progressRecorderRef: MutableRefObject<ESTimepoint>;

    /**
     * An object containing variables describing the status of the indexing progress
     */
    esIndexingProgressState: ESIndexingState;
}
