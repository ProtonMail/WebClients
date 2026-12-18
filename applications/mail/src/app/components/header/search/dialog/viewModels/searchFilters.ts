import { c } from 'ttag';

import { getLabelFromCategoryId } from '@proton/mail/features/categoriesView/categoriesStringHelpers';
import type { CategoryLabelID } from '@proton/shared/lib/constants';

import type { SearchDatePreset } from './searchDates';
import { getSearchDatePresetName } from './searchDates';
import type { SearchLabel } from './searchDialogSources';

/** A filter pill. Each kind appears at most once in a search. */
export type SearchFilter =
    | { kind: 'hasAttachments' }
    | { kind: 'unread' }
    | { kind: 'starred' }
    | { kind: 'label'; label: SearchLabel }
    | { kind: 'category'; categoryID: CategoryLabelID }
    | { kind: 'date'; preset: SearchDatePreset };

export type SearchFilterKind = SearchFilter['kind'];

/** What a pill shows: an optional weak prefix ("From:") and its value. */
export interface SearchFilterText {
    prefix?: string;
    value: string;
}

export const getSearchFilterText = (filter: SearchFilter): SearchFilterText => {
    switch (filter.kind) {
        case 'hasAttachments':
            return { value: c('Search filter').t`Has attachment` };
        case 'unread':
            return { value: c('Search filter').t`Unread` };
        case 'starred':
            return { value: c('Search filter').t`Starred` };
        case 'label':
            // translator: Prefix of a search filter pill, followed by a label name: "Label: Work"
            return { prefix: c('Search filter').t`Label:`, value: filter.label.name };
        case 'category':
            // translator: Prefix of a search filter pill, followed by a category name: "Category: Social"
            return { prefix: c('Search filter').t`Category:`, value: getLabelFromCategoryId(filter.categoryID) };
        case 'date':
            // translator: Prefix of a search filter pill, followed by a date range: "Date: Last 7 days"
            return { prefix: c('Search filter').t`Date:`, value: getSearchDatePresetName(filter.preset) };
    }
};

/** The pill's text in one string, for labels and announcements. */
export const getSearchFilterLabel = (filter: SearchFilter): string => {
    const { prefix, value } = getSearchFilterText(filter);
    return prefix ? `${prefix} ${value}` : value;
};

export const hasSearchFilter = (filters: readonly SearchFilter[], kind: SearchFilterKind): boolean => {
    return filters.some((filter) => {
        return filter.kind === kind;
    });
};

export const findSearchFilter = <Kind extends SearchFilterKind>(
    filters: readonly SearchFilter[],
    kind: Kind
): Extract<SearchFilter, { kind: Kind }> | undefined => {
    return filters.find((filter): filter is Extract<SearchFilter, { kind: Kind }> => {
        return filter.kind === kind;
    });
};

/** Adds the filter after the others, or in place of the filter of the same kind. */
export const withSearchFilter = (filters: readonly SearchFilter[], filter: SearchFilter): SearchFilter[] => {
    const index = filters.findIndex(({ kind }) => {
        return kind === filter.kind;
    });
    if (index === -1) {
        return [...filters, filter];
    }
    return filters.map((existing, existingIndex) => {
        return existingIndex === index ? filter : existing;
    });
};
