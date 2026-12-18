import { c } from 'ttag';

import type { PublicOf } from '../../../../../viewModel/PublicOf';
import { ViewModel } from '../../../../../viewModel/ViewModel';
import { MenuViewModel } from './MenuViewModel';
import type { SearchMenuOwner, SearchMenuParent } from './SearchMenuOwner';
import type { SearchFilter } from './searchFilters';
import type { SearchIcon } from './searchIcons';

/** A filter + offers, added as soon as it is picked. */
interface AddFilterOption {
    id: string;
    label: string;
    icon: SearchIcon;
    filter: SearchFilter;
}

interface AddFilterState {
    /** The filters, set while + is open. */
    menu: PublicOf<MenuViewModel> | undefined;
}

/** What + asks of the search it adds filters to. */
export interface AddFilterParent extends SearchMenuParent {
    addFilter: (filter: SearchFilter) => void;
}

/** The + button of search, and its menu: the filters it can add. */
export class AddFilterViewModel extends ViewModel<AddFilterState> implements SearchMenuOwner {
    private readonly parent: AddFilterParent;

    constructor(parent: AddFilterParent) {
        super({ menu: undefined });
        this.parent = parent;
    }

    toggleMenu() {
        if (this.state.menu) {
            this.closeMenu();
            this.parent.requestFieldFocus();
            return;
        }
        if (!this.parent.menuOpening(this)) {
            return;
        }
        const options = this.getOptions();
        const menu = new MenuViewModel({
            items: options.map((option) => {
                return { id: option.id, label: option.label, icon: option.icon };
            }),
            onPick: (index) => {
                this.parent.addFilter(options[index].filter);
            },
        });
        this.update({ menu });
    }

    closeMenu() {
        if (!this.state.menu) {
            return;
        }
        this.update({ menu: undefined });
        this.parent.menuClosed(this);
    }

    highlightNext() {
        this.state.menu?.highlightNext();
    }

    highlightPrevious() {
        this.state.menu?.highlightPrevious();
    }

    pickHighlighted() {
        this.state.menu?.pickHighlighted();
    }

    private getOptions(): AddFilterOption[] {
        return [
            {
                id: 'hasAttachments',
                label: c('Search filter').t`Has attachments`,
                icon: 'paperClip',
                filter: { kind: 'hasAttachments' },
            },
            {
                id: 'unread',
                label: c('Search filter').t`Unread`,
                icon: 'envelopeDot',
                filter: { kind: 'unread' },
            },
            {
                id: 'starred',
                label: c('Search filter').t`Starred`,
                icon: 'star',
                filter: { kind: 'starred' },
            },
        ];
    }
}
