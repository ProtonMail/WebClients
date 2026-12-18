import { MAILBOX_LABEL_IDS } from '@proton/shared/lib/constants';

import type { PublicOf } from '../../../../../viewModel/PublicOf';
import type { MenuViewModel } from './MenuViewModel';
import { SearchViewModel } from './SearchViewModel';
import type { SearchFolder } from './searchDialogSources';
import { createFolderSource, customFolder } from './testSources';
import type { CurrentSearch } from './useCurrentSearch';

const ALL_MAIL = { id: MAILBOX_LABEL_IDS.ALL_MAIL, name: 'All mail', isCustom: false, depth: 0 };

const SEARCH: CurrentSearch = { query: { folderID: ALL_MAIL.id, keyword: 'invoice' }, folder: ALL_MAIL };

interface Options {
    search?: CurrentSearch;
    loading?: boolean;
    customFolders?: SearchFolder[];
}

const createSearch = ({ search, loading = false, customFolders = [] }: Options = {}) => {
    const navigation = { showResults: vi.fn() };
    const prepareSearch = vi.fn();
    const onClosed = vi.fn();
    const onCleared = vi.fn();
    const viewModel = new SearchViewModel({
        search,
        loading,
        folderSource: createFolderSource(customFolders),
        navigation,
        prepareSearch,
        onClosed,
        onCleared,
    });
    return { viewModel, navigation, prepareSearch, onClosed, onCleared };
};

/** Search, opened. */
const openSearch = (options: Options = {}) => {
    const created = createSearch(options);
    created.viewModel.open();
    return created;
};

const getFolderPill = (viewModel: SearchViewModel) => {
    return viewModel.getSnapshot().folderPill;
};

const openFolderMenu = (viewModel: SearchViewModel) => {
    getFolderPill(viewModel).toggleMenu();
    const menu = getFolderPill(viewModel).getSnapshot().menu;
    if (!menu) {
        throw new Error('folder menu did not open');
    }
    return menu;
};

/** The menus that are set, which the view checks in turn: never more than one. */
const getOpenMenus = (viewModel: SearchViewModel) => {
    return Object.entries({
        folder: getFolderPill(viewModel).getSnapshot().menu,
    }).filter(([, menu]) => {
        return !!menu;
    });
};

const getOpenMenuNames = (viewModel: SearchViewModel) => {
    return getOpenMenus(viewModel).map(([name]) => {
        return name;
    });
};

const itemLabels = (menu: PublicOf<MenuViewModel>) => {
    return menu.getSnapshot().items.map(({ label }) => {
        return label;
    });
};

describe('SearchViewModel', () => {
    describe('closed', () => {
        it('invites to search when the page is not a search', () => {
            const { viewModel } = createSearch();

            expect(viewModel.getSnapshot()).toMatchObject({
                isOpen: false,
                showsSearch: false,
                label: 'Search messages',
            });
        });

        it('shows the current search, read in its label', () => {
            const { viewModel } = createSearch({ search: SEARCH });

            expect(viewModel.getSnapshot()).toMatchObject({
                showsSearch: true,
                keyword: 'invoice',
                label: 'Current search: All mail, invoice. Change search',
            });
            expect(getFolderPill(viewModel).getSnapshot()).toMatchObject({
                text: { value: 'All mail' },
                menu: undefined,
            });
        });

        it('opens search with the folder menu when the folder pill is clicked', () => {
            const { viewModel, navigation } = createSearch({ search: SEARCH });

            getFolderPill(viewModel).toggleMenu();

            expect(viewModel.getSnapshot().isOpen).toBe(true);
            expect(getOpenMenuNames(viewModel)).toEqual(['folder']);
            expect(navigation.showResults).not.toHaveBeenCalled();
        });

        it('does nothing when the folder pill is clicked while loading', () => {
            const { viewModel } = createSearch({ loading: true, search: SEARCH });

            getFolderPill(viewModel).toggleMenu();

            expect(viewModel.getSnapshot().isOpen).toBe(false);
            expect(getOpenMenus(viewModel)).toEqual([]);
        });

        it('shows the search of the next page, even after a clear', () => {
            const { viewModel } = createSearch({ search: SEARCH });
            viewModel.clear();
            viewModel.close();

            const nextSearch = { ...SEARCH, query: { ...SEARCH.query, keyword: 'receipt' } };
            viewModel.setSearch(nextSearch);

            expect(viewModel.getSnapshot()).toMatchObject({ showsSearch: true, keyword: 'receipt' });
        });
    });

    describe('opening and closing', () => {
        it('opens on the current search, getting content search ready first', () => {
            const { viewModel, prepareSearch } = createSearch({ search: SEARCH });

            viewModel.open();

            expect(prepareSearch).toHaveBeenCalledTimes(1);
            expect(viewModel.getSnapshot()).toMatchObject({ isOpen: true, keyword: 'invoice' });
        });

        it('opens on the folder of the results page', () => {
            const work = customFolder('w', 'Work');
            const { viewModel } = openSearch({
                search: { query: { folderID: 'w', keyword: 'invoice' }, folder: work },
                customFolders: [work],
            });

            expect(getFolderPill(viewModel).folder).toEqual(work);
        });

        it('opens on All mail with an empty field without a current search', () => {
            const { viewModel } = openSearch();

            expect(viewModel.getSnapshot().keyword).toBe('');
            expect(getOpenMenus(viewModel)).toEqual([]);
            expect(getFolderPill(viewModel).folder.name).toBe('All mail');
        });

        it('opens only once, and not while loading', () => {
            const { viewModel, prepareSearch } = createSearch({ loading: true });

            viewModel.open();
            expect(viewModel.getSnapshot().isOpen).toBe(false);

            viewModel.setLoading(false);
            viewModel.open();
            viewModel.open();
            expect(prepareSearch).toHaveBeenCalledTimes(1);
        });

        it('goes back to the current search when it closes without searching', () => {
            const { viewModel, onClosed } = openSearch({ search: SEARCH });
            openFolderMenu(viewModel).pick(1);
            viewModel.setKeyword('receipt');

            viewModel.close();

            expect(onClosed).toHaveBeenCalledTimes(1);
            expect(viewModel.getSnapshot()).toMatchObject({ isOpen: false, keyword: 'invoice' });
            expect(getFolderPill(viewModel).getSnapshot()).toMatchObject({
                text: { value: 'All mail' },
                menu: undefined,
            });
        });

        it('keeps what is typed when the page changes while open', () => {
            const { viewModel } = openSearch({ search: SEARCH });
            viewModel.setKeyword('receipt');

            viewModel.setSearch(undefined);

            expect(viewModel.getSnapshot().keyword).toBe('receipt');
        });

        it('clears the search until the next page, and opens an empty search', () => {
            const { viewModel, onCleared } = createSearch({ search: SEARCH });

            viewModel.clear();

            expect(onCleared).toHaveBeenCalledTimes(1);
            expect(viewModel.getSnapshot()).toMatchObject({
                isOpen: true,
                showsSearch: false,
                label: 'Search messages',
                keyword: '',
            });
        });
    });

    describe('folder menu', () => {
        it('lists the standard folders, then the custom folders in tree order under a heading', () => {
            const { viewModel } = openSearch({
                customFolders: [customFolder('w', 'Work'), customFolder('t', 'Taxes', 1)],
            });

            const menu = openFolderMenu(viewModel);

            expect(itemLabels(menu)).toEqual([
                'All mail',
                'Inbox',
                'Sent',
                'Drafts',
                'Starred',
                'Archive',
                'Work',
                'Taxes',
            ]);
            expect(menu.getSnapshot().items[6]).toMatchObject({ startsGroup: { heading: 'Folders' } });
            expect(menu.getSnapshot().items[7]).toMatchObject({ depth: 1, startsGroup: undefined });
        });

        it('checks and highlights the current folder when it opens', () => {
            const { viewModel } = openSearch({ customFolders: [customFolder('w', 'Work')] });
            openFolderMenu(viewModel).pick(6);

            const menu = openFolderMenu(viewModel);
            const checked = menu.getSnapshot().items.filter(({ checked }) => {
                return checked;
            });

            expect(menu.getSnapshot().highlightedIndex).toBe(6);
            expect(
                checked.map(({ label }) => {
                    return label;
                })
            ).toEqual(['Work']);
        });

        it('changes the folder and closes when a folder is picked', () => {
            const { viewModel } = openSearch();

            openFolderMenu(viewModel).pick(1);

            expect(getFolderPill(viewModel).getSnapshot()).toMatchObject({
                text: { value: 'Inbox' },
                label: 'Searching in Inbox. Change folder',
                menu: undefined,
            });
            expect(getOpenMenus(viewModel)).toEqual([]);
        });

        it('only closes when the current folder is picked again', () => {
            const { viewModel } = openSearch();
            const folderBefore = getFolderPill(viewModel).folder;
            openFolderMenu(viewModel);
            const listener = vi.fn();
            getFolderPill(viewModel).subscribe(listener);

            viewModel.confirm();

            expect(getFolderPill(viewModel).folder).toBe(folderBefore);
            expect(getOpenMenus(viewModel)).toEqual([]);
            // Only the menu closed
            expect(listener).toHaveBeenCalledTimes(1);
        });

        it('closes when toggled again', () => {
            const { viewModel } = openSearch();

            getFolderPill(viewModel).toggleMenu();
            getFolderPill(viewModel).toggleMenu();

            expect(getOpenMenus(viewModel)).toEqual([]);
        });

        it('moves the highlight and picks it with Enter', () => {
            const { viewModel } = openSearch();
            openFolderMenu(viewModel);

            viewModel.highlightNext();
            viewModel.highlightNext();
            viewModel.highlightPrevious();
            viewModel.confirm();

            expect(getFolderPill(viewModel).folder.name).toBe('Inbox');
        });

        it('keeps the typed text when it closes', () => {
            const { viewModel } = openSearch();
            viewModel.setKeyword('invoice');

            openFolderMenu(viewModel);
            viewModel.closeMenu();

            expect(viewModel.getSnapshot().keyword).toBe('invoice');
        });
    });

    describe('focus', () => {
        it('goes back to the field when the folder menu opens or closes with the folder pill', () => {
            const { viewModel } = openSearch();
            const before = viewModel.getSnapshot().fieldFocusRequest;

            getFolderPill(viewModel).toggleMenu();
            const afterOpen = viewModel.getSnapshot().fieldFocusRequest;
            getFolderPill(viewModel).toggleMenu();

            expect(afterOpen).not.toBe(before);
            expect(viewModel.getSnapshot().fieldFocusRequest).not.toBe(afterOpen);
        });

        it('goes back to the field when Esc closes a menu', () => {
            const { viewModel } = openSearch();
            openFolderMenu(viewModel);
            const before = viewModel.getSnapshot().fieldFocusRequest;

            viewModel.cancel();

            expect(viewModel.getSnapshot().fieldFocusRequest).not.toBe(before);
        });

        it('stays where it is while typing', () => {
            const { viewModel } = openSearch();
            const before = viewModel.getSnapshot().fieldFocusRequest;

            viewModel.setKeyword('invoice');

            expect(viewModel.getSnapshot().fieldFocusRequest).toBe(before);
        });
    });

    describe('Esc', () => {
        it('closes the open menu first, then search', () => {
            const { viewModel, onClosed } = openSearch();
            openFolderMenu(viewModel);

            viewModel.cancel();
            expect(getOpenMenus(viewModel)).toEqual([]);
            expect(onClosed).not.toHaveBeenCalled();

            viewModel.cancel();
            expect(viewModel.getSnapshot().isOpen).toBe(false);
            expect(onClosed).toHaveBeenCalledTimes(1);
        });
    });

    describe('search', () => {
        it('shows the results for the folder and words, and closes', () => {
            const { viewModel, navigation } = openSearch();
            openFolderMenu(viewModel).pick(2);
            viewModel.setKeyword('invoice');

            viewModel.confirm();

            expect(navigation.showResults).toHaveBeenCalledWith({ folderID: '7', keyword: 'invoice' });
            expect(viewModel.getSnapshot().isOpen).toBe(false);
        });

        it('does nothing without words', () => {
            const { viewModel, navigation } = openSearch();
            viewModel.setKeyword('   ');

            viewModel.confirm();

            expect(navigation.showResults).not.toHaveBeenCalled();
            expect(viewModel.getSnapshot().isOpen).toBe(true);
        });
    });
});
