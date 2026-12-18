import { c } from 'ttag';

import type { CurrentSearch } from './useCurrentSearch';

/** The accessible name of the closed search box, which only shows pills and words. */
export const getSearchBoxLabel = (search: CurrentSearch | undefined): string => {
    if (!search) {
        return c('Action').t`Search messages`;
    }
    const parts = [search.folder.name, search.query.keyword.trim()].filter(Boolean).join(', ');
    // translator: Label of the closed search box on a results page, e.g. "Current search: All mail, invoice. Change search"
    return c('Action').t`Current search: ${parts}. Change search`;
};
