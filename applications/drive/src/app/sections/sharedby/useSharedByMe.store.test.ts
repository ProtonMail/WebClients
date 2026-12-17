import {
    type SortConfig,
    SortField,
    dateComparator,
    nodeTypeComparator,
    numberComparator,
    stringComparator,
} from '@proton/drive/modules/sorting';
import { NodeType } from '@proton/drive/sdk';
import { SORT_DIRECTION } from '@proton/shared/lib/constants';

import { defaultSharedByMeSortConfig } from './sharedByMe.sorting';
import type { SharedByMeItem } from './sharedByMe.types';
import { useSharedByMeStore } from './useSharedByMe.store';

// Same levels as the Created and Access count columns of the Shared by me view
const creationTimeSortConfig: SortConfig = [
    { field: SortField.creationTime, comparator: dateComparator },
    { field: SortField.nodeType, comparator: nodeTypeComparator },
    { field: SortField.name, comparator: stringComparator, direction: SORT_DIRECTION.ASC },
];
const accessCountSortConfig: SortConfig = [
    { field: SortField.numberOfInitializedDownloads, comparator: numberComparator },
    { field: SortField.nodeType, comparator: nodeTypeComparator },
    { field: SortField.name, comparator: stringComparator, direction: SORT_DIRECTION.ASC },
];

const makeItem = (nodeUid: string, name: string, overrides: Partial<SharedByMeItem> = {}): SharedByMeItem => ({
    nodeUid,
    name,
    type: NodeType.File,
    mediaType: 'text/plain',
    activeRevisionUid: `revision-${nodeUid}`,
    size: 10,
    parentUid: 'parent',
    haveSignatureIssues: false,
    ...overrides,
});

const makePublicLink = (numberOfInitializedDownloads: number): SharedByMeItem['publicLink'] => ({
    expirationTime: undefined,
    numberOfInitializedDownloads,
    url: 'https://drive.proton.me/urls/link',
});

const getSortedUids = () => Array.from(useSharedByMeStore.getState().sortedItemUids);

describe('useSharedByMeStore', () => {
    beforeEach(() => {
        useSharedByMeStore.setState(useSharedByMeStore.getInitialState(), true);
    });

    it('starts sorted by name, ascending, with the default sort config', () => {
        const { sortField, direction, sortConfig } = useSharedByMeStore.getState();

        expect(sortField).toBe(SortField.name);
        expect(direction).toBe(SORT_DIRECTION.ASC);
        expect(sortConfig).toBe(defaultSharedByMeSortConfig);
    });

    describe('setSharedByMeItem', () => {
        it('adds the item', () => {
            const item = makeItem('a', 'Alpha');

            useSharedByMeStore.getState().setSharedByMeItem(item);

            expect(useSharedByMeStore.getState().getSharedByMeItem('a')).toEqual(item);
            expect(getSortedUids()).toEqual(['a']);
        });

        it('lists folders first, then by name', () => {
            const store = useSharedByMeStore.getState();
            store.setSharedByMeItem(makeItem('file-b', 'Beta'));
            store.setSharedByMeItem(makeItem('folder-z', 'Zeta', { type: NodeType.Folder }));
            store.setSharedByMeItem(makeItem('file-a', 'alpha'));
            store.setSharedByMeItem(makeItem('file-10', 'file10'));
            store.setSharedByMeItem(makeItem('file-2', 'file2'));

            expect(getSortedUids()).toEqual(['folder-z', 'file-a', 'file-b', 'file-2', 'file-10']);
        });

        it('replaces an item with the same uid and sorts it by its new data', () => {
            const store = useSharedByMeStore.getState();
            store.setSharedByMeItem(makeItem('a', 'Alpha'));
            store.setSharedByMeItem(makeItem('b', 'Beta'));

            const renamed = makeItem('a', 'Omega');
            store.setSharedByMeItem(renamed);

            expect(useSharedByMeStore.getState().getSharedByMeItem('a')).toEqual(renamed);
            expect(useSharedByMeStore.getState().sharedByMeItems.size).toBe(2);
            expect(getSortedUids()).toEqual(['b', 'a']);
        });

        it('sorts a new item with the current sorting', () => {
            useSharedByMeStore.getState().setSorting({
                sortField: SortField.numberOfInitializedDownloads,
                direction: SORT_DIRECTION.DESC,
                sortConfig: accessCountSortConfig,
            });
            const store = useSharedByMeStore.getState();
            store.setSharedByMeItem(makeItem('few', 'Few', { publicLink: makePublicLink(1) }));
            store.setSharedByMeItem(makeItem('many', 'Many', { publicLink: makePublicLink(9) }));
            store.setSharedByMeItem(makeItem('some', 'Some', { publicLink: makePublicLink(5) }));

            expect(getSortedUids()).toEqual(['many', 'some', 'few']);
        });
    });

    describe('updateSharedByMeItem', () => {
        it('merges the updates and keeps the other fields', () => {
            const item = makeItem('a', 'Alpha');
            useSharedByMeStore.getState().setSharedByMeItem(item);

            const creationTime = new Date('2024-01-01T00:00:00Z');
            useSharedByMeStore.getState().updateSharedByMeItem('a', { location: '/My files', creationTime });

            expect(useSharedByMeStore.getState().getSharedByMeItem('a')).toEqual({
                ...item,
                location: '/My files',
                creationTime,
            });
            expect(getSortedUids()).toEqual(['a']);
        });

        it('does not add an item for an unknown uid', () => {
            useSharedByMeStore.getState().setSharedByMeItem(makeItem('a', 'Alpha'));

            useSharedByMeStore.getState().updateSharedByMeItem('unknown', { location: '/My files' });

            expect(useSharedByMeStore.getState().getSharedByMeItem('unknown')).toBeUndefined();
            expect(useSharedByMeStore.getState().sharedByMeItems.size).toBe(1);
            expect(getSortedUids()).toEqual(['a']);
        });
    });

    describe('removeSharedByMeItem', () => {
        it('removes only the targeted item and keeps the order of the others', () => {
            const store = useSharedByMeStore.getState();
            store.setSharedByMeItem(makeItem('a', 'Alpha'));
            store.setSharedByMeItem(makeItem('b', 'Beta'));
            store.setSharedByMeItem(makeItem('c', 'Gamma'));

            useSharedByMeStore.getState().removeSharedByMeItem('b');

            expect(useSharedByMeStore.getState().getSharedByMeItem('b')).toBeUndefined();
            expect(useSharedByMeStore.getState().sharedByMeItems.size).toBe(2);
            expect(getSortedUids()).toEqual(['a', 'c']);
        });

        it('does nothing for an unknown uid', () => {
            useSharedByMeStore.getState().setSharedByMeItem(makeItem('a', 'Alpha'));

            useSharedByMeStore.getState().removeSharedByMeItem('unknown');

            expect(useSharedByMeStore.getState().sharedByMeItems.size).toBe(1);
            expect(getSortedUids()).toEqual(['a']);
        });
    });

    describe('clearAll', () => {
        it('removes every item', () => {
            const store = useSharedByMeStore.getState();
            store.setSharedByMeItem(makeItem('a', 'Alpha'));
            store.setSharedByMeItem(makeItem('b', 'Beta'));

            useSharedByMeStore.getState().clearAll();

            expect(useSharedByMeStore.getState().sharedByMeItems.size).toBe(0);
            expect(getSortedUids()).toEqual([]);
            expect(useSharedByMeStore.getState().getSharedByMeItem('a')).toBeUndefined();
        });

        it('restores the default sort config', () => {
            useSharedByMeStore.getState().setSorting({
                sortField: SortField.creationTime,
                direction: SORT_DIRECTION.DESC,
                sortConfig: creationTimeSortConfig,
            });

            useSharedByMeStore.getState().clearAll();

            expect(useSharedByMeStore.getState().sortConfig).toBe(defaultSharedByMeSortConfig);
        });
    });

    describe('getSharedByMeItem', () => {
        it('returns undefined for an unknown uid', () => {
            useSharedByMeStore.getState().setSharedByMeItem(makeItem('a', 'Alpha'));

            expect(useSharedByMeStore.getState().getSharedByMeItem('unknown')).toBeUndefined();
        });
    });

    describe('setSorting', () => {
        const addItemsWithCreationTime = () => {
            const store = useSharedByMeStore.getState();
            store.setSharedByMeItem(makeItem('new', 'Alpha', { creationTime: new Date('2024-03-01T00:00:00Z') }));
            store.setSharedByMeItem(makeItem('old', 'Beta', { creationTime: new Date('2024-01-01T00:00:00Z') }));
            store.setSharedByMeItem(makeItem('mid', 'Gamma', { creationTime: new Date('2024-02-01T00:00:00Z') }));
        };

        it('stores the sort field, the direction and the sort config', () => {
            useSharedByMeStore.getState().setSorting({
                sortField: SortField.creationTime,
                direction: SORT_DIRECTION.DESC,
                sortConfig: creationTimeSortConfig,
            });

            const { sortField, direction, sortConfig } = useSharedByMeStore.getState();
            expect(sortField).toBe(SortField.creationTime);
            expect(direction).toBe(SORT_DIRECTION.DESC);
            expect(sortConfig).toBe(creationTimeSortConfig);
        });

        it('re-sorts the items ascending', () => {
            addItemsWithCreationTime();

            useSharedByMeStore.getState().setSorting({
                sortField: SortField.creationTime,
                direction: SORT_DIRECTION.ASC,
                sortConfig: creationTimeSortConfig,
            });

            expect(getSortedUids()).toEqual(['old', 'mid', 'new']);
        });

        it('re-sorts the items descending', () => {
            addItemsWithCreationTime();

            useSharedByMeStore.getState().setSorting({
                sortField: SortField.creationTime,
                direction: SORT_DIRECTION.DESC,
                sortConfig: creationTimeSortConfig,
            });

            expect(getSortedUids()).toEqual(['new', 'mid', 'old']);
        });

        it('lists the items without a creation time last when ascending', () => {
            addItemsWithCreationTime();
            useSharedByMeStore.getState().setSharedByMeItem(makeItem('none', 'Aardvark'));

            useSharedByMeStore.getState().setSorting({
                sortField: SortField.creationTime,
                direction: SORT_DIRECTION.ASC,
                sortConfig: creationTimeSortConfig,
            });

            expect(getSortedUids()).toEqual(['old', 'mid', 'new', 'none']);
        });

        it('breaks ties by type, then by name', () => {
            const creationTime = new Date('2024-01-01T00:00:00Z');
            const store = useSharedByMeStore.getState();
            store.setSharedByMeItem(makeItem('file-b', 'Beta', { creationTime }));
            store.setSharedByMeItem(makeItem('file-a', 'Alpha', { creationTime }));
            store.setSharedByMeItem(makeItem('folder', 'Zeta', { type: NodeType.Folder, creationTime }));

            useSharedByMeStore.getState().setSorting({
                sortField: SortField.creationTime,
                direction: SORT_DIRECTION.ASC,
                sortConfig: creationTimeSortConfig,
            });

            expect(getSortedUids()).toEqual(['folder', 'file-a', 'file-b']);
        });

        it('keeps an empty list empty', () => {
            useSharedByMeStore.getState().setSorting({
                sortField: SortField.name,
                direction: SORT_DIRECTION.DESC,
                sortConfig: defaultSharedByMeSortConfig,
            });

            expect(getSortedUids()).toEqual([]);
        });

        it('re-sorts the items by name descending', () => {
            // Alpha, Beta, Gamma
            addItemsWithCreationTime();

            useSharedByMeStore.getState().setSorting({
                sortField: SortField.name,
                direction: SORT_DIRECTION.DESC,
                sortConfig: defaultSharedByMeSortConfig,
            });

            expect(getSortedUids()).toEqual(['mid', 'old', 'new']);
        });
    });

    describe('loading flags', () => {
        it('starts not loading and never loaded', () => {
            expect(useSharedByMeStore.getState().isLoading).toBe(false);
            expect(useSharedByMeStore.getState().hasEverLoaded).toBe(false);
        });

        it('is not marked as loaded while the first load runs', () => {
            useSharedByMeStore.getState().setLoading(true);

            expect(useSharedByMeStore.getState().isLoading).toBe(true);
            expect(useSharedByMeStore.getState().hasEverLoaded).toBe(false);
        });

        it('is marked as loaded once the first load ends', () => {
            useSharedByMeStore.getState().setLoading(true);
            useSharedByMeStore.getState().setLoading(false);

            expect(useSharedByMeStore.getState().isLoading).toBe(false);
            expect(useSharedByMeStore.getState().hasEverLoaded).toBe(true);
        });

        it('stays marked as loaded during a later load', () => {
            useSharedByMeStore.getState().setLoading(true);
            useSharedByMeStore.getState().setLoading(false);

            useSharedByMeStore.getState().setLoading(true);

            expect(useSharedByMeStore.getState().isLoading).toBe(true);
            expect(useSharedByMeStore.getState().hasEverLoaded).toBe(true);
        });

        it('setHasEverLoaded marks the items as loaded', () => {
            useSharedByMeStore.getState().setHasEverLoaded();

            expect(useSharedByMeStore.getState().hasEverLoaded).toBe(true);
        });

        it('checkAndSetHasEverLoaded does not mark the items as loaded while loading', () => {
            useSharedByMeStore.setState({ isLoading: true });

            useSharedByMeStore.getState().checkAndSetHasEverLoaded();

            expect(useSharedByMeStore.getState().hasEverLoaded).toBe(false);
        });

        it('checkAndSetHasEverLoaded marks the items as loaded when not loading', () => {
            useSharedByMeStore.setState({ isLoading: false });

            useSharedByMeStore.getState().checkAndSetHasEverLoaded();

            expect(useSharedByMeStore.getState().hasEverLoaded).toBe(true);
        });
    });
});
