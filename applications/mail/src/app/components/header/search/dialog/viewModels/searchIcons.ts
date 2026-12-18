import type { SearchFolder } from './searchDialogSources';
import type { SearchFilter } from './searchFilters';

export type SearchIconName = 'paperClip' | 'envelopeDot' | 'star' | 'tag';

/** The icon of a pill or a menu item, as view models describe it. */
export type SearchIcon = SearchIconName | { folder: SearchFolder };

export const getSearchFilterIcon = (filter: SearchFilter): SearchIcon => {
    switch (filter.kind) {
        case 'hasAttachments':
            return 'paperClip';
        case 'unread':
            return 'envelopeDot';
        case 'starred':
            return 'star';
        case 'label':
            return 'tag';
    }
};
