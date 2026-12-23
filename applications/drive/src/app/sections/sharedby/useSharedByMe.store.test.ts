import type { SortConfig } from '@proton/drive/modules/sorting';
import { SortField } from '@proton/drive/modules/sorting';
import { NodeType } from '@proton/drive/sdk';
import { SORT_DIRECTION } from '@proton/shared/lib/constants';

import { defaultAccessCountCellConfig } from './driveExplorerCells/AccessCountCell';
import { defaultCreatedCellConfig } from './driveExplorerCells/CreatedCell';
import { defaultSharedByMeSortConfig } from './sharedByMe.sorting';
import { makeSharedByMeItem } from './sharedByMe.testUtils';
import type { SharedByMeItem } from './sharedByMe.types';
import { useSharedByMeStore } from './useSharedByMe.store';

// The sort configs of the Created and Access count columns of the Shared by me view
const creationTimeSortConfig = defaultCreatedCellConfig.sortConfig as SortConfig;
const accessCountSortConfig = defaultAccessCountCellConfig.sortConfig as SortConfig;

const makePublicLink = (numberOfInitializedDownloads: number): SharedByMeItem['publicLink'] => ({
    expirationTime: undefined,
    numberOfInitializedDownloads,
    url: 'https://drive.proton.me/urls/link',
});

const getSortedUids = () => Array.from(useSharedByMeStore.getState().sortedItemUids);

describe('useSharedByMeStore', () => {
    it('starts sorted by name, ascending, with the default sort config', () => {
        const { sortField, direction, sortConfig } = useSharedByMeStore.getState();

        expect(sortField).toBe(SortField.name);
        expect(direction).toBe(SORT_DIRECTION.ASC);
        expect(sortConfig).toBe(defaultSharedByMeSortConfig);
    });

    describe('setSharedByMeItem', () => {
        it('adds the item', () => {
            const item = makeSharedByMeItem('a', { name: 'Alpha' });

            useSharedByMeStore.getState().setSharedByMeItem(item);

            expect(useSharedByMeStore.getState().getSharedByMeItem('a')).toEqual(item);
            expect(getSortedUids()).toEqual(['a']);
        });

        it('lists folders first, then by name', () => {
            const store = useSharedByMeStore.getState();
            store.setSharedByMeItem(makeSharedByMeItem('file-b', { name: 'Beta' }));
            store.setSharedByMeItem(makeSharedByMeItem('folder-z', { name: 'Zeta', type: NodeType.Folder }));
            store.setSharedByMeItem(makeSharedByMeItem('file-a', { name: 'alpha' }));
            store.setSharedByMeItem(makeSharedByMeItem('file-10', { name: 'file10' }));
            store.setSharedByMeItem(makeSharedByMeItem('file-2', { name: 'file2' }));

            expect(getSortedUids()).toEqual(['folder-z', 'file-a', 'file-b', 'file-2', 'file-10']);
        });

        it('replaces an item with the same uid and sorts it by its new data', () => {
            const store = useSharedByMeStore.getState();
            store.setSharedByMeItem(makeSharedByMeItem('a', { name: 'Alpha' }));
            store.setSharedByMeItem(makeSharedByMeItem('b', { name: 'Beta' }));

            const renamed = makeSharedByMeItem('a', { name: 'Omega' });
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
            store.setSharedByMeItem(makeSharedByMeItem('few', { name: 'Few', publicLink: makePublicLink(1) }));
            store.setSharedByMeItem(makeSharedByMeItem('many', { name: 'Many', publicLink: makePublicLink(9) }));
            store.setSharedByMeItem(makeSharedByMeItem('some', { name: 'Some', publicLink: makePublicLink(5) }));

            expect(getSortedUids()).toEqual(['many', 'some', 'few']);
        });
    });

    describe('updateSharedByMeItem', () => {
        it('merges the updates and keeps the other fields', () => {
            const item = makeSharedByMeItem('a', { name: 'Alpha' });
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
            useSharedByMeStore.getState().setSharedByMeItem(makeSharedByMeItem('a', { name: 'Alpha' }));

            useSharedByMeStore.getState().updateSharedByMeItem('unknown', { location: '/My files' });

            expect(useSharedByMeStore.getState().getSharedByMeItem('unknown')).toBeUndefined();
            expect(useSharedByMeStore.getState().sharedByMeItems.size).toBe(1);
            expect(getSortedUids()).toEqual(['a']);
        });
    });

    describe('removeSharedByMeItem', () => {
        it('removes only the targeted item and keeps the order of the others', () => {
            const store = useSharedByMeStore.getState();
            store.setSharedByMeItem(makeSharedByMeItem('a', { name: 'Alpha' }));
            store.setSharedByMeItem(makeSharedByMeItem('b', { name: 'Beta' }));
            store.setSharedByMeItem(makeSharedByMeItem('c', { name: 'Gamma' }));

            useSharedByMeStore.getState().removeSharedByMeItem('b');

            expect(useSharedByMeStore.getState().getSharedByMeItem('b')).toBeUndefined();
            expect(useSharedByMeStore.getState().sharedByMeItems.size).toBe(2);
            expect(getSortedUids()).toEqual(['a', 'c']);
        });

        it('does nothing for an unknown uid', () => {
            useSharedByMeStore.getState().setSharedByMeItem(makeSharedByMeItem('a', { name: 'Alpha' }));

            useSharedByMeStore.getState().removeSharedByMeItem('unknown');

            expect(useSharedByMeStore.getState().sharedByMeItems.size).toBe(1);
            expect(getSortedUids()).toEqual(['a']);
        });
    });

    describe('clearAll', () => {
        it('removes every item', () => {
            const store = useSharedByMeStore.getState();
            store.setSharedByMeItem(makeSharedByMeItem('a', { name: 'Alpha' }));
            store.setSharedByMeItem(makeSharedByMeItem('b', { name: 'Beta' }));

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
            useSharedByMeStore.getState().setSharedByMeItem(makeSharedByMeItem('a', { name: 'Alpha' }));

            expect(useSharedByMeStore.getState().getSharedByMeItem('unknown')).toBeUndefined();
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
