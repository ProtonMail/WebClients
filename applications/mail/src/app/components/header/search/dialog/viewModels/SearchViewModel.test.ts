import type { CategoryLabelID } from '@proton/shared/lib/constants';
import { MAILBOX_LABEL_IDS } from '@proton/shared/lib/constants';

import type { PublicOf } from '../../../../../viewModel/PublicOf';
import type { MenuViewModel } from './MenuViewModel';
import { SearchViewModel } from './SearchViewModel';
import type { SearchFolder, SearchLabel } from './searchDialogSources';
import { createFolderSource, customFolder } from './testSources';
import type { CurrentSearch } from './useCurrentSearch';

const ALL_MAIL = { id: MAILBOX_LABEL_IDS.ALL_MAIL, name: 'All mail', isCustom: false, depth: 0 };

const LABELS = [
    { id: 'l-work', name: 'Work' },
    { id: 'l-invoices', name: 'Invoices' },
];

const TABS: CategoryLabelID[] = [
    MAILBOX_LABEL_IDS.CATEGORY_DEFAULT,
    MAILBOX_LABEL_IDS.CATEGORY_SOCIAL,
    MAILBOX_LABEL_IDS.CATEGORY_PROMOTIONS,
    MAILBOX_LABEL_IDS.CATEGORY_NEWSLETTERS,
];

const SEARCH: CurrentSearch = { query: { folderID: ALL_MAIL.id, keyword: 'invoice', filters: [] }, folder: ALL_MAIL };

interface Options {
    search?: CurrentSearch;
    loading?: boolean;
    customFolders?: SearchFolder[];
    labels?: SearchLabel[];
    categories?: CategoryLabelID[];
}

const createSearch = ({
    search,
    loading = false,
    customFolders = [],
    labels = LABELS,
    categories = TABS,
}: Options = {}) => {
    const navigation = { showResults: vi.fn(), showFolder: vi.fn() };
    const announcer = { announce: vi.fn() };
    const prepareSearch = vi.fn();
    const onClosed = vi.fn();
    const onCleared = vi.fn();
    const viewModel = new SearchViewModel({
        search,
        loading,
        folderSource: createFolderSource(customFolders),
        labelSource: {
            getLabels: () => {
                return labels;
            },
        },
        categorySource: {
            getCategories: () => {
                return categories;
            },
        },
        navigation,
        clock: {
            now: () => {
                return new Date(2026, 8, 15, 14, 30);
            },
        },
        announcer,
        prepareSearch,
        onClosed,
        onCleared,
    });
    return { viewModel, navigation, announcer, prepareSearch, onClosed, onCleared };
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

const getFilterPills = (viewModel: SearchViewModel) => {
    return viewModel.getSnapshot().filterPills;
};

const getFilters = (viewModel: SearchViewModel) => {
    return viewModel.query.filters;
};

const getAddFilter = (viewModel: SearchViewModel) => {
    const addFilter = viewModel.getSnapshot().addFilter;
    if (!addFilter) {
        throw new Error('search is not open');
    }
    return addFilter;
};

/** The menus that are set, which the view checks in turn: never more than one. */
const getOpenMenus = (viewModel: SearchViewModel) => {
    const addFilter = viewModel.getSnapshot().addFilter?.getSnapshot();
    return Object.entries({
        folder: getFolderPill(viewModel).getSnapshot().menu,
        addFilter: addFilter?.menu,
    }).filter(([, menu]) => {
        return !!menu;
    });
};

/** The menus of + set in place of its list of filters: never more than one. */
const getFilterMenus = (viewModel: SearchViewModel) => {
    const { dateMenu, labelMenu, categoryMenu } = getAddFilter(viewModel).getSnapshot();
    return [dateMenu, labelMenu, categoryMenu].filter((menu) => {
        return !!menu;
    });
};

const getOpenMenuNames = (viewModel: SearchViewModel) => {
    return getOpenMenus(viewModel).map(([name]) => {
        return name;
    });
};

const openAddFilter = (viewModel: SearchViewModel) => {
    const addFilter = getAddFilter(viewModel);
    addFilter.toggleMenu();
    const menu = addFilter.getSnapshot().menu;
    if (!menu) {
        throw new Error('+ did not open');
    }
    return { addFilter, menu };
};

const addHasAttachments = (viewModel: SearchViewModel) => {
    openAddFilter(viewModel);
    viewModel.confirm();
};

/** Highlights the item with this id in the menu on screen, and confirms it. */
const pickItem = (viewModel: SearchViewModel, menu: PublicOf<MenuViewModel>, id: string) => {
    const index = menu.getSnapshot().items.findIndex((item) => {
        return item.id === id;
    });
    menu.highlight(index);
    viewModel.confirm();
};

const openLabelMenu = (viewModel: SearchViewModel) => {
    const { addFilter, menu } = openAddFilter(viewModel);
    pickItem(viewModel, menu, 'label');
    const labelMenu = addFilter.getSnapshot().labelMenu;
    if (!labelMenu) {
        throw new Error('label menu did not open');
    }
    return { addFilter, labelMenu };
};

const openCategoryMenu = (viewModel: SearchViewModel) => {
    const { addFilter, menu } = openAddFilter(viewModel);
    pickItem(viewModel, menu, 'category');
    const categoryMenu = addFilter.getSnapshot().categoryMenu;
    if (!categoryMenu) {
        throw new Error('category menu did not open');
    }
    return { addFilter, categoryMenu };
};

const openDateMenu = (viewModel: SearchViewModel) => {
    const { addFilter, menu } = openAddFilter(viewModel);
    pickItem(viewModel, menu, 'date');
    const dateMenu = addFilter.getSnapshot().dateMenu;
    if (!dateMenu) {
        throw new Error('date menu did not open');
    }
    return { addFilter, dateMenu };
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
                removable: false,
                menu: undefined,
            });
        });

        it('shows the filters of the current search as removable pills, without +', () => {
            const { viewModel } = createSearch({
                search: { ...SEARCH, query: { ...SEARCH.query, filters: [{ kind: 'hasAttachments' }] } },
            });

            expect(getFilterPills(viewModel)[0].getSnapshot()).toMatchObject({
                label: 'Has attachment',
                removable: true,
            });
            expect(viewModel.getSnapshot().addFilter).toBeUndefined();
        });

        it('opens search with the folder menu when the folder pill is clicked', () => {
            const { viewModel, navigation } = createSearch({ search: SEARCH });

            getFolderPill(viewModel).toggleMenu();

            expect(viewModel.getSnapshot().isOpen).toBe(true);
            expect(getOpenMenuNames(viewModel)).toEqual(['folder']);
            expect(navigation.showResults).not.toHaveBeenCalled();
        });

        it('searches again without the filter when its × is clicked, without opening search', () => {
            const { viewModel, navigation, announcer } = createSearch({
                search: {
                    ...SEARCH,
                    query: { ...SEARCH.query, filters: [{ kind: 'hasAttachments' }, { kind: 'unread' }] },
                },
            });

            getFilterPills(viewModel)[0].remove();

            expect(viewModel.getSnapshot().isOpen).toBe(false);
            expect(navigation.showResults).toHaveBeenCalledWith({
                folderID: ALL_MAIL.id,
                keyword: 'invoice',
                filters: [{ kind: 'unread' }],
            });
            expect(announcer.announce).toHaveBeenLastCalledWith('Has attachment filter removed');
        });

        it('leaves search for its folder when the × of the last filter leaves no words', () => {
            const { viewModel, navigation } = createSearch({
                search: { ...SEARCH, query: { ...SEARCH.query, keyword: '', filters: [{ kind: 'hasAttachments' }] } },
            });

            getFilterPills(viewModel)[0].remove();

            expect(navigation.showResults).not.toHaveBeenCalled();
            expect(navigation.showFolder).toHaveBeenCalledWith(ALL_MAIL.id);
            expect(viewModel.getSnapshot()).toMatchObject({ isOpen: false, showsSearch: false });
        });

        it('does nothing when a pill is clicked while loading', () => {
            const { viewModel } = createSearch({
                loading: true,
                search: { ...SEARCH, query: { ...SEARCH.query, filters: [{ kind: 'hasAttachments' }] } },
            });

            getFolderPill(viewModel).toggleMenu();
            getFilterPills(viewModel)[0].remove();

            expect(viewModel.getSnapshot().isOpen).toBe(false);
            expect(getOpenMenus(viewModel)).toEqual([]);
            expect(getFilters(viewModel)).toEqual([{ kind: 'hasAttachments' }]);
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

    describe('collapsed filters', () => {
        const withFilters = (keyword = 'invoice'): CurrentSearch => {
            return {
                ...SEARCH,
                query: { ...SEARCH.query, keyword, filters: [{ kind: 'hasAttachments' }, { kind: 'unread' }] },
            };
        };

        const getCollapsedPill = (viewModel: SearchViewModel) => {
            const pill = viewModel.getSnapshot().collapsedFiltersPill;
            if (!pill) {
                throw new Error('filters are not collapsed');
            }
            return pill;
        };

        it('does not collapse a single filter', () => {
            const { viewModel } = createSearch({
                search: { ...SEARCH, query: { ...SEARCH.query, filters: [{ kind: 'hasAttachments' }] } },
            });

            expect(viewModel.getSnapshot().collapsedFiltersPill).toBeUndefined();
        });

        it('collapses two filters into one pill that lists the folder and each filter', () => {
            const { viewModel } = createSearch({ search: withFilters() });

            expect(getCollapsedPill(viewModel).getSnapshot()).toMatchObject({
                text: { value: '2 filters' },
                label: '2 filters',
                removable: true,
                details: ['All mail', 'Has attachment', 'Unread'],
            });
            expect(getFilterPills(viewModel)).toHaveLength(2);
        });

        it('searches again with only the folder and words when its × is clicked', () => {
            const { viewModel, navigation, announcer } = createSearch({ search: withFilters() });

            getCollapsedPill(viewModel).remove();

            expect(viewModel.getSnapshot().isOpen).toBe(false);
            expect(navigation.showResults).toHaveBeenCalledWith({
                folderID: ALL_MAIL.id,
                keyword: 'invoice',
                filters: [],
            });
            expect(viewModel.getSnapshot().collapsedFiltersPill).toBeUndefined();
            expect(announcer.announce).toHaveBeenLastCalledWith('All filters removed');
        });

        it('leaves search for its folder when its × leaves no words', () => {
            const { viewModel, navigation } = createSearch({ search: withFilters('') });

            getCollapsedPill(viewModel).remove();

            expect(navigation.showResults).not.toHaveBeenCalled();
            expect(navigation.showFolder).toHaveBeenCalledWith(ALL_MAIL.id);
        });

        it('does nothing when its × is clicked while loading', () => {
            const { viewModel, navigation } = createSearch({ search: withFilters(), loading: true });

            getCollapsedPill(viewModel).remove();

            expect(navigation.showResults).not.toHaveBeenCalled();
            expect(getFilters(viewModel)).toHaveLength(2);
        });
    });

    describe('opening and closing', () => {
        it('opens on the current search, getting content search ready first', () => {
            const { viewModel, prepareSearch } = createSearch({ search: SEARCH });

            viewModel.open();

            expect(prepareSearch).toHaveBeenCalledTimes(1);
            expect(viewModel.getSnapshot()).toMatchObject({ isOpen: true, keyword: 'invoice' });
            expect(viewModel.getSnapshot().addFilter).toBeDefined();
        });

        it('opens on the folder of the results page', () => {
            const work = customFolder('w', 'Work');
            const { viewModel } = openSearch({
                search: { query: { folderID: 'w', keyword: 'invoice', filters: [] }, folder: work },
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

        it('clears the search and goes back to its folder, without opening search', () => {
            const folder = customFolder('f-work', 'Work');
            const { viewModel, onCleared, navigation } = createSearch({
                search: {
                    query: { folderID: folder.id, keyword: 'invoice', filters: [{ kind: 'unread' }] },
                    folder,
                },
                customFolders: [folder],
            });

            viewModel.clear();

            expect(onCleared).toHaveBeenCalledTimes(1);
            expect(navigation.showFolder).toHaveBeenCalledWith(folder.id);
            expect(navigation.showResults).not.toHaveBeenCalled();
            expect(viewModel.getSnapshot()).toMatchObject({
                isOpen: false,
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

        it('moves the highlight and picks it with Enter or →', () => {
            const { viewModel } = openSearch();
            openFolderMenu(viewModel);

            viewModel.highlightNext();
            viewModel.highlightNext();
            viewModel.highlightPrevious();
            viewModel.confirm();
            expect(getFolderPill(viewModel).folder.name).toBe('Inbox');

            openFolderMenu(viewModel);
            viewModel.highlightNext();
            expect(viewModel.goForward()).toBe(true);
            expect(getFolderPill(viewModel).folder.name).toBe('Sent');
        });

        it('leaves → to the field when no menu is open', () => {
            const { viewModel } = openSearch();

            expect(viewModel.goForward()).toBe(false);
        });

        it('keeps the typed text when it closes', () => {
            const { viewModel } = openSearch();
            viewModel.setKeyword('invoice');

            openFolderMenu(viewModel);
            viewModel.closeMenu();

            expect(viewModel.getSnapshot().keyword).toBe('invoice');
        });
    });

    describe('+ menu', () => {
        it('replaces the folder menu, and closes when toggled again', () => {
            const { viewModel } = openSearch();
            openFolderMenu(viewModel);

            const { addFilter } = openAddFilter(viewModel);
            expect(getOpenMenuNames(viewModel)).toEqual(['addFilter']);

            addFilter.toggleMenu();
            expect(getOpenMenus(viewModel)).toEqual([]);

            openAddFilter(viewModel);
            openFolderMenu(viewModel);
            expect(getOpenMenuNames(viewModel)).toEqual(['folder']);
            expect(addFilter.getSnapshot()).toMatchObject({ menu: undefined, labelMenu: undefined });
        });

        it('lists the filters, with Label opening a menu of its own, the first one highlighted', () => {
            const { viewModel } = openSearch();

            const { menu } = openAddFilter(viewModel);

            expect(itemLabels(menu)).toEqual(['Has attachments', 'Date', 'Label', 'Category', 'Unread', 'Starred']);
            expect(
                menu.getSnapshot().items.map(({ opensMenu }) => {
                    return opensMenu;
                })
            ).toEqual([false, true, true, true, false, false]);
            expect(menu.getSnapshot().highlightedIndex).toBe(0);
        });

        it('leaves Label out when there are no labels', () => {
            const { viewModel } = openSearch({ labels: [] });

            const { menu } = openAddFilter(viewModel);

            expect(itemLabels(menu)).not.toContain('Label');
            expect(itemLabels(menu)).toContain('Has attachments');
        });

        it('leaves Category out when the category view is off', () => {
            const { viewModel } = openSearch({ categories: [] });

            const { menu } = openAddFilter(viewModel);

            expect(itemLabels(menu)).not.toContain('Category');
            expect(itemLabels(menu)).toContain('Has attachments');
        });

        it('adds the picked filter as a pill and closes', () => {
            const { viewModel } = openSearch();

            addHasAttachments(viewModel);

            expect(getFilters(viewModel)).toEqual([{ kind: 'hasAttachments' }]);
            expect(getOpenMenus(viewModel)).toEqual([]);
        });

        it('adds Unread after the pills already there', () => {
            const { viewModel } = openSearch();
            addHasAttachments(viewModel);

            pickItem(viewModel, openAddFilter(viewModel).menu, 'unread');

            expect(getFilters(viewModel)).toEqual([{ kind: 'hasAttachments' }, { kind: 'unread' }]);
        });

        it('replaces a pill of the same kind instead of adding a second one', () => {
            const { viewModel } = openSearch();

            addHasAttachments(viewModel);
            addHasAttachments(viewModel);

            expect(getFilters(viewModel)).toEqual([{ kind: 'hasAttachments' }]);
        });
    });

    describe('Label menu', () => {
        it('opens in place of the filters, the first label highlighted', () => {
            const { viewModel } = openSearch();

            const { labelMenu } = openLabelMenu(viewModel);

            expect(getFilterMenus(viewModel)).toEqual([labelMenu]);
            expect(itemLabels(labelMenu)).toEqual(['Work', 'Invoices']);
            expect(labelMenu.getSnapshot().highlightedIndex).toBe(0);
        });

        it('moves its own highlight with the arrow keys', () => {
            const { viewModel } = openSearch();
            const { labelMenu } = openLabelMenu(viewModel);

            viewModel.highlightNext();

            expect(labelMenu.getSnapshot().highlightedIndex).toBe(1);
        });

        it('goes back to the filters with ←, and the focus goes back to the field', () => {
            const { viewModel } = openSearch();
            const { addFilter } = openLabelMenu(viewModel);
            const before = viewModel.getSnapshot().fieldFocusRequest;

            expect(viewModel.goBack()).toBe(true);

            expect(getFilterMenus(viewModel)).toEqual([]);
            expect(addFilter.getSnapshot().menu).toBeDefined();
            expect(viewModel.getSnapshot().fieldFocusRequest).not.toBe(before);
            expect(viewModel.goBack()).toBe(false);
        });

        it('adds a Label pill, and replaces it in place when another label is picked', () => {
            const { viewModel } = openSearch();
            addHasAttachments(viewModel);
            openLabelMenu(viewModel);
            viewModel.confirm();
            pickItem(viewModel, openAddFilter(viewModel).menu, 'unread');

            openLabelMenu(viewModel);
            viewModel.highlightNext();
            viewModel.confirm();

            expect(getFilters(viewModel)).toEqual([
                { kind: 'hasAttachments' },
                { kind: 'label', label: { id: 'l-invoices', name: 'Invoices' } },
                { kind: 'unread' },
            ]);
            expect(getOpenMenus(viewModel)).toEqual([]);
        });

        it('starts from the filters again when + reopens', () => {
            const { viewModel } = openSearch();
            const { addFilter } = openLabelMenu(viewModel);
            viewModel.cancel();

            addFilter.toggleMenu();

            expect(getFilterMenus(viewModel)).toEqual([]);
        });
    });

    describe('Category menu', () => {
        it('lists the inbox tabs', () => {
            const { viewModel } = openSearch();

            const { categoryMenu } = openCategoryMenu(viewModel);

            expect(itemLabels(categoryMenu)).toEqual(['Primary', 'Social', 'Promotions', 'Newsletters']);
        });

        it('leaves out the categories without a tab, whose mail shows in Primary', () => {
            const { viewModel } = openSearch({
                categories: [MAILBOX_LABEL_IDS.CATEGORY_DEFAULT, MAILBOX_LABEL_IDS.CATEGORY_NEWSLETTERS],
            });

            const { categoryMenu } = openCategoryMenu(viewModel);

            expect(itemLabels(categoryMenu)).toEqual(['Primary', 'Newsletters']);
        });

        it('changes menu in place when going back and picking another filter', () => {
            const { viewModel } = openSearch();
            const { addFilter } = openCategoryMenu(viewModel);

            viewModel.goBack();
            const { menu } = addFilter.getSnapshot();
            if (!menu) {
                throw new Error('+ closed');
            }
            pickItem(viewModel, menu, 'label');

            expect(getFilterMenus(viewModel)).toEqual([addFilter.getSnapshot().labelMenu]);
        });

        it('adds a Category pill with the icon of the category', () => {
            const { viewModel } = openSearch();
            openCategoryMenu(viewModel);

            viewModel.highlightNext();
            viewModel.confirm();

            expect(getFilters(viewModel)).toEqual([{ kind: 'category', categoryID: '20' }]);
            expect(getFilterPills(viewModel)[0].getSnapshot().icon).toEqual({ categoryID: '20' });
        });
    });

    describe('Date menu', () => {
        it('lists the presets, and adds the picked one as a Date pill', () => {
            const { viewModel } = openSearch();
            const { menu } = openDateMenu(viewModel).dateMenu.getSnapshot();

            // The two presets, then Custom range…
            expect(menu.getSnapshot().items).toHaveLength(3);
            expect(menu.getSnapshot().items[2]).toMatchObject({
                id: 'customRange',
                opensMenu: true,
                startsGroup: {},
            });

            pickItem(viewModel, menu, 'last30Days');

            expect(getFilters(viewModel)).toEqual([{ kind: 'date', range: { preset: 'last30Days' } }]);
            expect(getOpenMenus(viewModel)).toEqual([]);
        });
    });

    describe('Custom range picker', () => {
        const openPicker = (viewModel: SearchViewModel) => {
            const { addFilter, dateMenu } = openDateMenu(viewModel);
            pickItem(viewModel, dateMenu.getSnapshot().menu, 'customRange');
            const { picker } = dateMenu.getSnapshot();
            if (!picker) {
                throw new Error('the picker did not open');
            }
            return { addFilter, dateMenu, picker };
        };

        it('opens in place of the presets, with a back header to them', () => {
            const { viewModel } = openSearch();
            const { addFilter, dateMenu } = openPicker(viewModel);

            expect(viewModel.goBack()).toBe(true);
            expect(dateMenu.getSnapshot().picker).toBeUndefined();
            expect(addFilter.getSnapshot().dateMenu).toBe(dateMenu);
        });

        it('adds the applied range as a Date pill, replacing a preset in place', () => {
            const { viewModel } = openSearch();
            addHasAttachments(viewModel);
            pickItem(viewModel, openDateMenu(viewModel).dateMenu.getSnapshot().menu, 'last7Days');

            const { picker } = openPicker(viewModel);
            picker.pickDay(new Date(2026, 8, 1));
            picker.pickDay(new Date(2026, 8, 30));
            picker.apply();

            expect(getFilters(viewModel)).toEqual([
                { kind: 'hasAttachments' },
                { kind: 'date', range: { from: new Date(2026, 8, 1), to: new Date(2026, 8, 30) } },
            ]);
            expect(getOpenMenus(viewModel)).toEqual([]);
        });

        it('closes without changes on Cancel, and the focus goes back to the field', () => {
            const { viewModel } = openSearch();
            const { picker } = openPicker(viewModel);
            picker.pickDay(new Date(2026, 8, 1));
            const before = viewModel.getSnapshot().fieldFocusRequest;

            picker.cancel();

            expect(getFilters(viewModel)).toEqual([]);
            expect(getOpenMenus(viewModel)).toEqual([]);
            expect(viewModel.getSnapshot().fieldFocusRequest).not.toBe(before);
        });

        it("reopens on the Date pill's custom range", () => {
            const { viewModel } = openSearch();
            const first = openPicker(viewModel).picker;
            first.pickDay(new Date(2026, 5, 3));
            first.pickDay(new Date(2026, 6, 20));
            first.apply();

            const { picker } = openPicker(viewModel);

            expect(picker.getSnapshot()).toMatchObject({
                from: new Date(2026, 5, 3),
                to: new Date(2026, 6, 20),
                activeField: 'to',
            });
            expect(picker.calendar.getSnapshot().month).toEqual(new Date(2026, 6, 1));
        });
    });

    describe('removing pills', () => {
        it('removes a pill with its ×, announces it, and the focus goes back to the field', () => {
            const { viewModel, announcer } = openSearch();
            addHasAttachments(viewModel);
            const [pill] = getFilterPills(viewModel);
            const before = viewModel.getSnapshot().fieldFocusRequest;

            expect(pill.getSnapshot()).toMatchObject({ label: 'Has attachment', removable: true });
            pill.remove();

            expect(getFilters(viewModel)).toEqual([]);
            expect(viewModel.getSnapshot().fieldFocusRequest).not.toBe(before);
            expect(announcer.announce).toHaveBeenLastCalledWith('Has attachment filter removed');
        });

        it('announces added pills', () => {
            const { viewModel, announcer } = openSearch();

            addHasAttachments(viewModel);

            expect(announcer.announce).toHaveBeenCalledWith('Has attachment filter added');
        });

        it('removes the last pill on Backspace, but never the folder', () => {
            const { viewModel, announcer } = openSearch();
            openFolderMenu(viewModel).pick(1);
            addHasAttachments(viewModel);

            viewModel.removeLastFilter();
            viewModel.removeLastFilter();

            expect(getFilters(viewModel)).toEqual([]);
            expect(getFolderPill(viewModel).folder.name).toBe('Inbox');
            expect(announcer.announce).toHaveBeenCalledTimes(2);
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
            openAddFilter(viewModel);

            viewModel.cancel();
            expect(getOpenMenus(viewModel)).toEqual([]);
            expect(onClosed).not.toHaveBeenCalled();

            viewModel.cancel();
            expect(viewModel.getSnapshot().isOpen).toBe(false);
            expect(onClosed).toHaveBeenCalledTimes(1);
        });
    });

    describe('search', () => {
        it('shows the results for the folder, pills and words, and closes', () => {
            const { viewModel, navigation } = openSearch();
            openFolderMenu(viewModel).pick(2);
            addHasAttachments(viewModel);
            viewModel.setKeyword('invoice');

            viewModel.confirm();

            expect(navigation.showResults).toHaveBeenCalledWith({
                folderID: '7',
                keyword: 'invoice',
                filters: [{ kind: 'hasAttachments' }],
            });
            expect(viewModel.getSnapshot().isOpen).toBe(false);
        });

        it('searches with pills and no words', () => {
            const { viewModel, navigation } = openSearch();
            addHasAttachments(viewModel);

            viewModel.confirm();

            expect(navigation.showResults).toHaveBeenCalled();
        });

        it('does nothing without words or pills', () => {
            const { viewModel, navigation } = openSearch();
            viewModel.setKeyword('   ');

            viewModel.confirm();

            expect(navigation.showResults).not.toHaveBeenCalled();
            expect(viewModel.getSnapshot().isOpen).toBe(true);
        });
    });
});
