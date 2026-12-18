import type { Location } from 'history';

import { getHumanLabelID, isCategoryLabel } from '@proton/mail/helpers/location';
import type { CategoryLabelID } from '@proton/shared/lib/constants';
import { changeSearchParams } from '@proton/shared/lib/helpers/url';
import { HUMAN_TO_LABEL_IDS } from '@proton/shared/lib/mail/constants';

import { isSearch } from '../../../../../helpers/elementSearch';
import {
    extractSearchParameters,
    filterFromUrl,
    getParamsFromPathname,
    keywordToString,
} from '../../../../../helpers/mailboxUrl';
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

/** Nothing typed and no filter pill: there is nothing to search for. */
export const isEmptySearchQuery = ({ keyword, filters }: SearchQuery): boolean => {
    return !keyword.trim() && filters.length === 0;
};

/**
 * The URL of the results page for a query. It starts from an empty hash, so nothing from the page the search was
 * opened on (sort, page, list filter, category) carries over into the new search.
 *
 * Unread is the `unread=1` criterion, which the list applies as its Unread filter: both engines already apply that
 * filter to search results.
 */
export const getSearchUrl = ({ folderID, keyword, filters }: SearchQuery): string => {
    return changeSearchParams(`/${getHumanLabelID(folderID)}`, '', {
        keyword: keywordToString(keyword),
        attachments: hasSearchFilter(filters, 'hasAttachments') ? '1' : undefined,
        unread: hasSearchFilter(filters, 'unread') ? '1' : undefined,
        starred: hasSearchFilter(filters, 'starred') ? '1' : undefined,
        label: findSearchFilter(filters, 'label')?.label.id,
        searchCategory: getCategoryParam(findSearchFilter(filters, 'category')?.categoryID),
    });
};

/**
 * The query of the results page the URL shows, so search opens again on it, ready to refine. Undefined when the
 * page isn't a search. A label that no longer exists is left out.
 */
export const getSearchQueryFromUrl = (location: Location, labelSource: SearchLabelSource): SearchQuery | undefined => {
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
    return {
        folderID: HUMAN_TO_LABEL_IDS[rawLabelID] ?? rawLabelID,
        keyword: search.keyword ?? '',
        filters,
    };
};
