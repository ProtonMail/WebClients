import { fromUnixTime, getUnixTime, subDays } from 'date-fns';
import type { Location } from 'history';

import { getHumanLabelID, isCategoryLabel } from '@proton/mail/helpers/location';
import type { CategoryLabelID } from '@proton/shared/lib/constants';
import { changeSearchParams, getSearchParams } from '@proton/shared/lib/helpers/url';
import { HUMAN_TO_LABEL_IDS } from '@proton/shared/lib/mail/constants';

import { isSearch } from '../../../../../helpers/elementSearch';
import {
    extractSearchParameters,
    filterFromUrl,
    getParamsFromPathname,
    keywordToString,
} from '../../../../../helpers/mailboxUrl';
import type { SearchDateRange } from './searchDates';
import { getSearchDateRangeBounds, isSearchDatePreset, isSearchDayRange } from './searchDates';
import type { SearchLabelSource } from './searchDialogSources';
import type { SearchFilter } from './searchFilters';
import { findSearchFilter, hasSearchFilter } from './searchFilters';

/** What the search dialog searches for. */
export interface SearchQuery {
    folderID: string;
    keyword: string;
    /** In the order they were added. */
    filters: readonly SearchFilter[];
}

const getCategoryParam = (categoryID: string | undefined): string | undefined => {
    return categoryID ? getHumanLabelID(categoryID) : undefined;
};

/**
 * The date range as the results page reads it, in seconds: `begin` inclusive, `end` the start of the day after the
 * last one, like the advanced search form. A preset's name goes along so the pill can be shown again.
 */
const getDateParams = (filters: readonly SearchFilter[], now: Date) => {
    const date = findSearchFilter(filters, 'date');
    if (!date) {
        return {};
    }
    const { begin, end } = getSearchDateRangeBounds(date.range, now);
    return {
        begin: String(getUnixTime(begin)),
        end: end ? String(getUnixTime(end)) : undefined,
        datePreset: isSearchDayRange(date.range) ? undefined : date.range.preset,
    };
};

/** Nothing typed and no filter pill: there is nothing to search for. */
export const isEmptySearchQuery = ({ keyword, filters }: SearchQuery): boolean => {
    return !keyword.trim() && filters.length === 0;
};

/** The URL of a folder, without any search. */
export const getFolderUrl = (folderID: string): string => {
    return `/${getHumanLabelID(folderID)}`;
};

/**
 * The URL of the results page for a query. It starts from an empty hash, so nothing from the page the search was
 * opened on (sort, page, list filter, category) carries over into the new search.
 *
 * Unread is the `unread=1` criterion, which the list applies as its Unread filter: both engines already apply that
 * filter to search results. Date presets are relative to `now`, the moment the search runs.
 */
export const getSearchUrl = ({ folderID, keyword, filters }: SearchQuery, now: Date): string => {
    return changeSearchParams(getFolderUrl(folderID), '', {
        keyword: keywordToString(keyword),
        attachments: hasSearchFilter(filters, 'hasAttachments') ? '1' : undefined,
        unread: hasSearchFilter(filters, 'unread') ? '1' : undefined,
        starred: hasSearchFilter(filters, 'starred') ? '1' : undefined,
        label: findSearchFilter(filters, 'label')?.label.id,
        searchCategory: getCategoryParam(findSearchFilter(filters, 'category')?.categoryID),
        ...getDateParams(filters, now),
    });
};

/**
 * A preset is shown again by its name rather than the days it covered then. Other dates are the days from `begin` to
 * the day before `end`, or to today without `end`.
 */
const getDateRangeFromUrl = (
    location: Location,
    begin: number | undefined,
    end: number | undefined,
    now: Date
): SearchDateRange | undefined => {
    // A hash writer that doesn't know about `datePreset` may have cleared the dates alone
    if (!begin) {
        return undefined;
    }
    const { datePreset } = getSearchParams(location.hash);
    if (isSearchDatePreset(datePreset)) {
        return { preset: datePreset };
    }
    return { from: fromUnixTime(begin), to: end ? subDays(fromUnixTime(end), 1) : now };
};

/**
 * The query of the results page the URL shows, so search opens again on it, ready to refine. Undefined when the
 * page isn't a search. A label that no longer exists is left out.
 */
export const getSearchQueryFromUrl = (
    location: Location,
    labelSource: SearchLabelSource,
    now: Date
): SearchQuery | undefined => {
    const search = extractSearchParameters(location);
    if (!isSearch(search)) {
        return undefined;
    }
    const rawLabelID = getParamsFromPathname(location.pathname)?.params.labelID ?? '';
    // The URL doesn't keep the order the pills were added in, so they come back in the + menu's order
    const filters: SearchFilter[] = [];
    if (search.attachments === 1) {
        filters.push({ kind: 'hasAttachments' });
    }
    if (filterFromUrl(location).Unread === 1) {
        filters.push({ kind: 'unread' });
    }
    if (search.starred === 1) {
        filters.push({ kind: 'starred' });
    }
    const label = labelSource.getLabels().find(({ id }) => {
        return id === search.label;
    });
    if (label) {
        filters.push({ kind: 'label', label });
    }
    if (search.category && isCategoryLabel(search.category)) {
        filters.push({ kind: 'category', categoryID: search.category as CategoryLabelID });
    }
    const dateRange = getDateRangeFromUrl(location, search.begin, search.end, now);
    if (dateRange) {
        filters.push({ kind: 'date', range: dateRange });
    }
    return {
        folderID: HUMAN_TO_LABEL_IDS[rawLabelID] ?? rawLabelID,
        keyword: search.keyword ?? '',
        filters,
    };
};
