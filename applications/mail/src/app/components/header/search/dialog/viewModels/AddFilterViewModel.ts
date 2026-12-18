import { c } from 'ttag';

import type { PublicOf } from '../../../../../viewModel/PublicOf';
import { ViewModel } from '../../../../../viewModel/ViewModel';
import { MenuViewModel } from './MenuViewModel';
import type { SearchMenuOwner, SearchMenuParent } from './SearchMenuOwner';
import type { SearchLabelSource } from './searchDialogSources';
import type { SearchFilter } from './searchFilters';
import type { SearchIcon } from './searchIcons';

/** A filter + offers: added as soon as it is picked, or chosen in a menu of its own. */
type AddFilterOption = { id: string; label: string; icon: SearchIcon } & (
    | { filter: SearchFilter }
    | { openMenu: () => void }
);

/** Only one of the menus of the filters is set at a time, in place of the list of filters. */
interface AddFilterState {
    /** The filters, set while + is open. */
    menu: PublicOf<MenuViewModel> | undefined;
    labelMenu: PublicOf<MenuViewModel> | undefined;
}

const NO_FILTER_MENU = { labelMenu: undefined };

/** What + asks of the search it adds filters to. */
export interface AddFilterParent extends SearchMenuParent {
    addFilter: (filter: SearchFilter) => void;
}

/** Where the menus of the filters get their choices from. */
export interface AddFilterSources {
    labelSource: SearchLabelSource;
}

/**
 * The + button of search, and its menu: the filters it can add. A filter with choices of its own opens its menu in
 * place of the list, and ← goes back to the list.
 */
export class AddFilterViewModel extends ViewModel<AddFilterState> implements SearchMenuOwner {
    private readonly parent: AddFilterParent;

    private readonly sources: AddFilterSources;

    constructor(parent: AddFilterParent, sources: AddFilterSources) {
        super({ menu: undefined, ...NO_FILTER_MENU });
        this.parent = parent;
        this.sources = sources;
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
                return { id: option.id, label: option.label, icon: option.icon, opensMenu: 'openMenu' in option };
            }),
            onPick: (index) => {
                this.pickOption(options[index]);
            },
        });
        this.update({ menu, ...NO_FILTER_MENU });
    }

    closeMenu() {
        if (!this.state.menu) {
            return;
        }
        this.update({ menu: undefined, ...NO_FILTER_MENU });
        this.parent.menuClosed(this);
    }

    /** ←: back to the list of filters. Returns false in the list, which has nothing to go back to. */
    back(): boolean {
        if (!this.state.labelMenu) {
            return false;
        }
        this.update(NO_FILTER_MENU);
        this.parent.requestFieldFocus();
        return true;
    }

    highlightNext() {
        const { labelMenu, menu } = this.state;
        (labelMenu ?? menu)?.highlightNext();
    }

    highlightPrevious() {
        const { labelMenu, menu } = this.state;
        (labelMenu ?? menu)?.highlightPrevious();
    }

    pickHighlighted() {
        const { labelMenu, menu } = this.state;
        (labelMenu ?? menu)?.pickHighlighted();
    }

    private pickOption(option: AddFilterOption) {
        if ('filter' in option) {
            this.parent.addFilter(option.filter);
            return;
        }
        option.openMenu();
        this.parent.requestFieldFocus();
    }

    private openLabelMenu() {
        const labels = this.sources.labelSource.getLabels();
        const labelMenu = new MenuViewModel({
            items: labels.map(({ id, name }) => {
                return { id, label: name, icon: 'tag' };
            }),
            onPick: (index) => {
                this.parent.addFilter({ kind: 'label', label: labels[index] });
            },
        });
        this.update({ ...NO_FILTER_MENU, labelMenu });
    }

    private getOptions(): AddFilterOption[] {
        // Label has nothing to offer without labels
        const hasLabels = this.sources.labelSource.getLabels().length > 0;
        return [
            {
                id: 'hasAttachments',
                label: c('Search filter').t`Has attachments`,
                icon: 'paperClip',
                filter: { kind: 'hasAttachments' },
            },
            ...(hasLabels
                ? [
                      {
                          id: 'label',
                          label: c('Search filter').t`Label`,
                          icon: 'tag',
                          openMenu: () => {
                              this.openLabelMenu();
                          },
                      } satisfies AddFilterOption,
                  ]
                : []),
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
