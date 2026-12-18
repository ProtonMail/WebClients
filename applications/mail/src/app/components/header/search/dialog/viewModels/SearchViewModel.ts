import { c } from 'ttag';

import type { PublicOf } from '../../../../../viewModel/PublicOf';
import { ViewModel } from '../../../../../viewModel/ViewModel';
import type { AddFilterParent } from './AddFilterViewModel';
import { AddFilterViewModel } from './AddFilterViewModel';
import { COLLAPSED_FILTERS_MIN, CollapsedFiltersPillViewModel } from './CollapsedFiltersPillViewModel';
import { FolderPillViewModel } from './FolderPillViewModel';
import { PillViewModel } from './PillViewModel';
import type { SearchMenuOwner } from './SearchMenuOwner';
import { getSearchBoxLabel } from './searchBoxLabel';
import { isSearchDayRange } from './searchDates';
import type {
    SearchAnnouncer,
    SearchCategorySource,
    SearchClock,
    SearchFolderSource,
    SearchLabelSource,
    SearchNavigation,
} from './searchDialogSources';
import type { SearchFilter } from './searchFilters';
import { findSearchFilter, getSearchFilterLabel, getSearchFilterText, withSearchFilter } from './searchFilters';
import { getSearchFilterIcon } from './searchIcons';
import type { SearchQuery } from './searchQuery';
import { isEmptySearchQuery } from './searchQuery';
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
    /** One pill per filter, in the order they were added. */
    filterPills: readonly PublicOf<PillViewModel>[];
    /** With several filters, the closed box shows this one pill in place of the folder and filter pills. */
    collapsedFiltersPill: PublicOf<CollapsedFiltersPillViewModel> | undefined;
    /** The + button, while search is open. */
    addFilter: PublicOf<AddFilterViewModel> | undefined;
    keyword: string;
    /** Changes each time the focus has to go back to the field, with the caret at the end. */
    fieldFocusRequest: number;
}

interface Dependencies {
    /** The search of the results page, if any: the closed box shows it, and search opens on it. */
    search: CurrentSearch | undefined;
    loading: boolean;
    folderSource: SearchFolderSource;
    labelSource: SearchLabelSource;
    categorySource: SearchCategorySource;
    navigation: SearchNavigation;
    announcer: SearchAnnouncer;
    clock: SearchClock;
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

    private readonly labelSource: SearchLabelSource;

    private readonly categorySource: SearchCategorySource;

    private readonly navigation: SearchNavigation;

    private readonly announcer: SearchAnnouncer;

    private readonly clock: SearchClock;

    private readonly prepareSearch: () => void;

    private readonly onClosed: () => void;

    private readonly onCleared: () => void;

    private readonly pillParent: AddFilterParent;

    private currentSearch: CurrentSearch | undefined;

    private filters: readonly SearchFilter[] = [];

    private menuOwner: SearchMenuOwner | undefined;

    constructor({
        search,
        loading,
        folderSource,
        labelSource,
        categorySource,
        navigation,
        announcer,
        clock,
        prepareSearch,
        onClosed,
        onCleared,
    }: Dependencies) {
        // The pills exist before `this` does, and only call search back once it does
        let self: SearchViewModel | undefined;
        const pillParent: AddFilterParent = {
            menuOpening: (owner) => {
                return self?.menuOpening(owner) ?? false;
            },
            menuClosed: (owner) => {
                self?.menuClosed(owner);
            },
            requestFieldFocus: () => {
                self?.requestFieldFocus();
            },
            addFilter: (filter) => {
                self?.addFilter(filter);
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
            filterPills: [],
            collapsedFiltersPill: undefined,
            addFilter: undefined,
            keyword: '',
            fieldFocusRequest: 0,
        });
        self = this;
        this.pillParent = pillParent;
        this.folderSource = folderSource;
        this.labelSource = labelSource;
        this.categorySource = categorySource;
        this.navigation = navigation;
        this.announcer = announcer;
        this.clock = clock;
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
            filters: this.filters,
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
        this.update({
            isOpen: true,
            addFilter: new AddFilterViewModel(this.pillParent, {
                labelSource: this.labelSource,
                categorySource: this.categorySource,
                clock: this.clock,
                getDayRange: () => {
                    return this.getDayRange();
                },
            }),
        });
        return true;
    }

    close() {
        if (!this.state.isOpen) {
            return;
        }
        this.closeMenu();
        this.update({ isOpen: false, addFilter: undefined });
        this.showSearch(this.currentSearch);
        this.onClosed();
    }

    /** Leaves search, back to the folder it ran in. */
    clear() {
        this.onCleared();
        this.leaveSearch();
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

    /** →: picks the highlighted menu item. Returns false when no menu is open, leaving the key to the field. */
    goForward(): boolean {
        if (!this.menuOwner) {
            return false;
        }
        this.menuOwner.pickHighlighted();
        this.requestFieldFocus();
        return true;
    }

    /** ←: back out of the menu of a filter, to the filters of +. Returns false when there is nothing to go back to. */
    goBack(): boolean {
        const addFilter = this.state.addFilter;
        if (!addFilter || this.menuOwner !== addFilter) {
            return false;
        }
        return addFilter.back();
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

    /** Backspace with the caret at the start of the field. The folder pill stays. */
    removeLastFilter() {
        const lastFilter = this.filters[this.filters.length - 1];
        if (lastFilter) {
            this.removeFilter(lastFilter);
        }
    }

    search() {
        if (isEmptySearchQuery(this.query)) {
            return;
        }
        this.navigation.showResults(this.query);
        this.close();
    }

    /** The days of the Date pill, if they were picked in the custom range picker. */
    private getDayRange() {
        const range = findSearchFilter(this.filters, 'date')?.range;
        return range && isSearchDayRange(range) ? range : undefined;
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
        this.setFilters(search?.query.filters ?? []);
    }

    private setFilters(filters: readonly SearchFilter[]) {
        this.filters = filters;
        this.update({
            collapsedFiltersPill:
                filters.length >= COLLAPSED_FILTERS_MIN
                    ? new CollapsedFiltersPillViewModel({
                          folder: this.state.folderPill.folder,
                          filters,
                          onRemove: () => {
                              this.removeAllFilters();
                          },
                          onOpen: () => {
                              this.open();
                          },
                      })
                    : undefined,
            filterPills: filters.map((filter) => {
                return new PillViewModel({
                    id: filter.kind,
                    icon: getSearchFilterIcon(filter),
                    text: getSearchFilterText(filter),
                    label: getSearchFilterLabel(filter),
                    onRemove: () => {
                        this.removeFilter(filter);
                    },
                });
            }),
        });
    }

    private addFilter(filter: SearchFilter) {
        this.closeMenu();
        this.setFilters(withSearchFilter(this.filters, filter));
        const label = getSearchFilterLabel(filter);
        // translator: Read by screen readers when a search filter is added, e.g. "Has attachment filter added"
        this.announcer.announce(c('Info').t`${label} filter added`);
    }

    /** In the closed box, the search runs again without the filter. */
    private removeFilter(removed: SearchFilter) {
        const filters = this.filters.filter((filter) => {
            return filter !== removed;
        });
        if (this.state.isOpen) {
            this.setFilters(filters);
            this.requestFieldFocus();
        } else if (!this.searchAgain(filters)) {
            return;
        }
        const label = getSearchFilterLabel(removed);
        // translator: Read by screen readers when a search filter is removed, e.g. "Has attachment filter removed"
        this.announcer.announce(c('Info').t`${label} filter removed`);
    }

    /** The × of the closed box's "N filters" pill: the search runs again with only its folder and words. */
    private removeAllFilters() {
        if (this.searchAgain([])) {
            // translator: Read by screen readers when the × of the "N filters" search pill removed every filter
            this.announcer.announce(c('Info').t`All filters removed`);
        }
    }

    /** Runs the closed box's search again with these filters, or leaves search when nothing is left. */
    private searchAgain(filters: readonly SearchFilter[]): boolean {
        if (this.state.loading) {
            return false;
        }
        this.setFilters(filters);
        if (isEmptySearchQuery(this.query)) {
            this.leaveSearch();
        } else {
            this.navigation.showResults(this.query);
        }
        return true;
    }

    /** Empties the box until the next page, which is the folder the search ran in. */
    private leaveSearch() {
        const { folder } = this.state.folderPill;
        this.currentSearch = undefined;
        this.showSearch(undefined);
        this.navigation.showFolder(folder.id);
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
