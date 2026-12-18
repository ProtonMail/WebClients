import { MAILBOX_LABEL_IDS } from '@proton/shared/lib/constants';
import type { Filter, SearchParameters, Sort } from '@proton/shared/lib/mail/search';

export const isSearch = (searchParams: SearchParameters) =>
    !!searchParams.address ||
    !!searchParams.begin ||
    !!searchParams.end ||
    !!searchParams.from ||
    !!searchParams.keyword ||
    !!searchParams.to ||
    !!searchParams.wildcard ||
    !!searchParams.attachments ||
    !!searchParams.unread ||
    !!searchParams.starred ||
    !!searchParams.label ||
    !!searchParams.category;

/**
 * Every criterion a search is made of. The `satisfies` makes adding a field to `SearchParameters`
 * a compile error here, so a new criterion can't silently drop out of the comparison below.
 */
const SEARCH_KEYS = Object.keys({
    address: true,
    begin: true,
    end: true,
    from: true,
    keyword: true,
    to: true,
    wildcard: true,
    attachments: true,
    unread: true,
    starred: true,
    label: true,
    category: true,
} satisfies Record<keyof SearchParameters, true>) as (keyof SearchParameters)[];

/** Compares the criteria themselves, not the object identity: two separately parsed URLs match. */
export const isSameSearch = (a: SearchParameters, b: SearchParameters) => SEARCH_KEYS.every((key) => a[key] === b[key]);

/**
 * The search without a `label` the user doesn't have (deleted, or from an old URL), which the search box shows no
 * pill for either: the results match what search says it filters by.
 */
export const withoutUnknownLabel = (search: SearchParameters, labelIDs: readonly string[]): SearchParameters => {
    if (search.label === undefined || labelIDs.includes(search.label)) {
        return search;
    }
    return { ...search, label: undefined };
};

export const isEmpty = (filter: Filter) => !Object.keys(filter).length;

export const hasAttachmentsFilter = (filter?: Filter) => filter?.Attachments === 1;

/** Whether only messages with attachments are listed, through the list filter or the search. */
export const isAttachmentsOnly = (filter: Filter | undefined, search: SearchParameters) =>
    hasAttachmentsFilter(filter) || search.attachments === 1;

/**
 * The order of a list. The server rejects a keyword search between dates sorted by snooze time, the sort of the inbox
 * and Snoozed, so such a search sorts by time. The server query and the list share it, so they agree on the order.
 */
export const getSearchSort = (sort: Sort, search: SearchParameters, labelID: string): Sort => {
    const hasDates = search.begin !== undefined || search.end !== undefined;
    if (sort.sort !== 'SnoozeTime' || !search.keyword || !hasDates) {
        return sort;
    }
    // Snoozed reverses the order to list what comes back first, which means nothing by time
    const desc = labelID === MAILBOX_LABEL_IDS.SNOOZED ? !sort.desc : sort.desc;
    return { sort: 'Time', desc };
};
