import { c } from 'ttag';

import { getSearchFilterLabel } from './searchFilters';
import type { CurrentSearch } from './useCurrentSearch';

/** The accessible name of the closed search box, which only shows pills and words. */
export const getSearchBoxLabel = (search: CurrentSearch | undefined): string => {
    if (!search) {
        return c('Action').t`Search messages`;
    }
    const { folder, query } = search;
    const parts = [folder.name, ...query.filters.map(getSearchFilterLabel), query.keyword.trim()]
        .filter(Boolean)
        .join(', ');
    // translator: Label of the closed search box on a results page, e.g. "Current search: All mail, Has attachment, invoice. Change search"
    return c('Action').t`Current search: ${parts}. Change search`;
};
