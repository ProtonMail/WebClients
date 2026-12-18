import type { PublicOf } from '../../../../../viewModel/PublicOf';
import { ViewModel } from '../../../../../viewModel/ViewModel';
import { FolderPillViewModel } from './FolderPillViewModel';
import type { SearchMenuOwner, SearchMenuParent } from './SearchMenuOwner';
import { getSearchBoxLabel } from './searchBoxLabel';
import type { SearchFolderSource, SearchNavigation } from './searchDialogSources';
import type { SearchQuery } from './searchQuery';
import type { CurrentSearch } from './useCurrentSearch';

interface SearchState {
    /** Search is open: the dialog shows over the box, and its pills and words can be changed. */
    isOpen: boolean;
    /** Search can't open until the folders and labels it offers are loaded. */
    loading: boolean;
    /** Whether the closed box shows a search, or invites to search. */
    showsSearch: boolean;
    /** The closed box's accessible name, which reads the search it shows. */
    label: string;
    folderPill: PublicOf<FolderPillViewModel>;
    keyword: string;
    /** Changes each time the focus has to go back to the field, with the caret at the end. */
    fieldFocusRequest: number;
}

interface Dependencies {
    /** The search of the results page, if any: the closed box shows it, and search opens on it. */
    search: CurrentSearch | undefined;
    loading: boolean;
    folderSource: SearchFolderSource;
    navigation: SearchNavigation;
    /** Runs before search opens, to get content search ready. */
    prepareSearch: () => void;
    /** Runs once search closed. */
    onClosed: () => void;
    /** Ends the search session when the search is cleared. */
    onCleared: () => void;
}

/**
 * The header search: while closed, the box shows the search of the results page; open, the dialog edits it. Closing
 * without searching goes back to the search of the results page.
 */
export class SearchViewModel extends ViewModel<SearchState> {
    private readonly folderSource: SearchFolderSource;

    private readonly navigation: SearchNavigation;

    private readonly prepareSearch: () => void;

    private readonly onClosed: () => void;

    private readonly onCleared: () => void;

    private readonly pillParent: SearchMenuParent;

    private currentSearch: CurrentSearch | undefined;

    private menuOwner: SearchMenuOwner | undefined;

    constructor({ search, loading, folderSource, navigation, prepareSearch, onClosed, onCleared }: Dependencies) {
        // The pills exist before `this` does, and only call search back once it does
        let self: SearchViewModel | undefined;
        const pillParent: SearchMenuParent = {
            menuOpening: (owner) => {
                return self?.menuOpening(owner) ?? false;
            },
            menuClosed: (owner) => {
                self?.menuClosed(owner);
            },
            requestFieldFocus: () => {
                self?.requestFieldFocus();
            },
        };
        const folderPill = new FolderPillViewModel(
            search?.folder ?? folderSource.getStandardFolder('allMail'),
            pillParent,
            folderSource
        );
        super({
            isOpen: false,
            loading,
            showsSearch: false,
            label: getSearchBoxLabel(undefined),
            folderPill,
            keyword: '',
            fieldFocusRequest: 0,
        });
        self = this;
        this.pillParent = pillParent;
        this.folderSource = folderSource;
        this.navigation = navigation;
        this.prepareSearch = prepareSearch;
        this.onClosed = onClosed;
        this.onCleared = onCleared;
        this.currentSearch = search;
        this.showSearch(search, folderPill);
    }

    get query(): SearchQuery {
        return {
            folderID: this.state.folderPill.folder.id,
            keyword: this.state.keyword,
        };
    }

    /** The page changed: the closed box shows its search, even if the previous one was cleared. */
    setSearch(search: CurrentSearch | undefined) {
        if (search === this.currentSearch) {
            return;
        }
        this.currentSearch = search;
        if (!this.state.isOpen) {
            this.showSearch(search);
        }
    }

    setLoading(loading: boolean) {
        if (loading !== this.state.loading) {
            this.update({ loading });
        }
    }

    /** Returns false when search can't open yet. */
    open(): boolean {
        if (this.state.isOpen) {
            return true;
        }
        if (this.state.loading) {
            return false;
        }
        this.prepareSearch();
        this.update({ isOpen: true });
        return true;
    }

    close() {
        if (!this.state.isOpen) {
            return;
        }
        this.closeMenu();
        this.update({ isOpen: false });
        this.showSearch(this.currentSearch);
        this.onClosed();
    }

    /** Empties the box until the next page, and opens an empty search. */
    clear() {
        this.onCleared();
        this.currentSearch = undefined;
        this.showSearch(undefined);
        this.open();
    }

    setKeyword(keyword: string) {
        this.update({ keyword });
    }

    closeMenu() {
        this.menuOwner?.closeMenu();
    }

    /** ↓: moves the highlight of the open menu. Returns false when no menu is open, leaving the key to the field. */
    highlightNext(): boolean {
        this.menuOwner?.highlightNext();
        return !!this.menuOwner;
    }

    highlightPrevious(): boolean {
        this.menuOwner?.highlightPrevious();
        return !!this.menuOwner;
    }

    /** Enter: picks the highlighted menu item when a menu is open, and runs the search otherwise. */
    confirm() {
        if (this.menuOwner) {
            this.menuOwner.pickHighlighted();
            return;
        }
        this.search();
    }

    /** Esc: closes the open menu, or search when no menu is open. */
    cancel() {
        if (this.menuOwner) {
            this.closeMenu();
            this.requestFieldFocus();
            return;
        }
        this.close();
    }

    search() {
        if (!this.state.keyword.trim()) {
            return;
        }
        this.navigation.showResults(this.query);
        this.close();
    }

    /** Shows the pills and words of this search, or of an empty one, as they were before any change. */
    private showSearch(
        search: CurrentSearch | undefined,
        folderPill = new FolderPillViewModel(
            search?.folder ?? this.folderSource.getStandardFolder('allMail'),
            this.pillParent,
            this.folderSource
        )
    ) {
        this.update({
            showsSearch: !!search,
            label: getSearchBoxLabel(search),
            keyword: search?.query.keyword ?? '',
            folderPill,
        });
    }

    /** Opens search first when the folder pill was clicked in the closed box. */
    private menuOpening(owner: SearchMenuOwner): boolean {
        if (!this.open()) {
            return false;
        }
        if (this.menuOwner !== owner) {
            this.closeMenu();
        }
        this.menuOwner = owner;
        this.requestFieldFocus();
        return true;
    }

    private menuClosed(owner: SearchMenuOwner) {
        if (this.menuOwner === owner) {
            this.menuOwner = undefined;
        }
    }

    private requestFieldFocus() {
        this.update({ fieldFocusRequest: this.state.fieldFocusRequest + 1 });
    }
}
