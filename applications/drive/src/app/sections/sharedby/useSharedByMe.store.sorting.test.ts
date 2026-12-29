import { dateComparator, numberComparator, type SortConfig, SortField } from '@proton/drive/modules/sorting';
import { NodeType } from '@proton/drive/sdk';
import { SORT_DIRECTION } from '@proton/shared/lib/constants';

import { defaultCreatedCellConfig } from './driveExplorerCells/CreatedCell';
import { defaultSharedByMeSortConfig } from './sharedByMe.sorting';
import { makeSharedByMeItem } from './sharedByMe.testUtils';
import { useSharedByMeStore } from './useSharedByMe.store';

// The sort config of the Created column of the Shared by me view
const creationTimeSortConfig = defaultCreatedCellConfig.sortConfig as SortConfig;

const sortBy = (sortField: SortField, sortConfig: SortConfig, direction = SORT_DIRECTION.ASC) =>
    useSharedByMeStore.getState().setSorting({ sortField, direction, sortConfig });

const getOrder = () => [...useSharedByMeStore.getState().sortedItemUids];

describe('useSharedByMeStore sorting', () => {
    beforeEach(() => {
        useSharedByMeStore.setState({
            sharedByMeItems: new Map(),
            sortedItemUids: new Set(),
            sortField: SortField.name,
            direction: SORT_DIRECTION.ASC,
            sortConfig: defaultSharedByMeSortConfig,
        });
    });

    it('merges metadata in order without recreating missing items', () => {
        useSharedByMeStore
            .getState()
            .applyChanges([
                { item: makeSharedByMeItem('a') },
                { uid: 'a', updates: { location: 'Folder' } },
                { uid: 'removed', updates: { location: 'Folder' } },
            ]);
        expect(getOrder()).toEqual(['a']);
        expect(useSharedByMeStore.getState().getSharedByMeItem('a')?.location).toBe('Folder');
    });

    describe('setSorting', () => {
        const addItemsWithCreationTime = () => {
            const store = useSharedByMeStore.getState();
            store.setSharedByMeItem(
                makeSharedByMeItem('new', { name: 'Alpha', creationTime: new Date('2024-03-01T00:00:00Z') })
            );
            store.setSharedByMeItem(
                makeSharedByMeItem('old', { name: 'Beta', creationTime: new Date('2024-01-01T00:00:00Z') })
            );
            store.setSharedByMeItem(
                makeSharedByMeItem('mid', { name: 'Gamma', creationTime: new Date('2024-02-01T00:00:00Z') })
            );
        };

        it('stores the sort field, the direction and the sort config', () => {
            sortBy(SortField.creationTime, creationTimeSortConfig, SORT_DIRECTION.DESC);

            const { sortField, direction, sortConfig } = useSharedByMeStore.getState();
            expect(sortField).toBe(SortField.creationTime);
            expect(direction).toBe(SORT_DIRECTION.DESC);
            expect(sortConfig).toBe(creationTimeSortConfig);
        });

        it('re-sorts the items by creation time descending', () => {
            addItemsWithCreationTime();

            sortBy(SortField.creationTime, creationTimeSortConfig, SORT_DIRECTION.DESC);

            expect(getOrder()).toEqual(['new', 'mid', 'old']);
        });

        it('lists the items without a creation time last when ascending', () => {
            addItemsWithCreationTime();
            useSharedByMeStore.getState().setSharedByMeItem(makeSharedByMeItem('none', { name: 'Aardvark' }));

            sortBy(SortField.creationTime, creationTimeSortConfig);

            expect(getOrder()).toEqual(['old', 'mid', 'new', 'none']);
        });

        it('breaks creation time ties by type, then by name', () => {
            const creationTime = new Date('2024-01-01T00:00:00Z');
            const store = useSharedByMeStore.getState();
            store.setSharedByMeItem(makeSharedByMeItem('file-b', { name: 'Beta', creationTime }));
            store.setSharedByMeItem(makeSharedByMeItem('file-a', { name: 'Alpha', creationTime }));
            store.setSharedByMeItem(
                makeSharedByMeItem('folder', { name: 'Zeta', type: NodeType.Folder, creationTime })
            );

            sortBy(SortField.creationTime, creationTimeSortConfig);

            expect(getOrder()).toEqual(['folder', 'file-a', 'file-b']);
        });

        it('re-sorts the items by name descending', () => {
            // Alpha, Beta, Gamma
            addItemsWithCreationTime();

            sortBy(SortField.name, defaultSharedByMeSortConfig, SORT_DIRECTION.DESC);

            expect(getOrder()).toEqual(['mid', 'old', 'new']);
        });

        it('keeps an empty list empty', () => {
            sortBy(SortField.name, defaultSharedByMeSortConfig, SORT_DIRECTION.DESC);

            expect(getOrder()).toEqual([]);
        });
    });

    describe('applyChanges', () => {
        it('orders the items by creation time once their sharing info arrives', () => {
            sortBy(SortField.creationTime, [{ field: SortField.creationTime, comparator: dateComparator }]);
            useSharedByMeStore.getState().setSharedByMeItem(makeSharedByMeItem('a'));
            useSharedByMeStore.getState().setSharedByMeItem(makeSharedByMeItem('b'));

            useSharedByMeStore.getState().applyChanges([{ uid: 'b', updates: { creationTime: new Date(1000) } }]);
            useSharedByMeStore.getState().applyChanges([{ uid: 'a', updates: { creationTime: new Date(2000) } }]);

            expect(getOrder()).toEqual(['b', 'a']);
        });

        it('orders the items by public link access count once it arrives', () => {
            sortBy(
                SortField.numberOfInitializedDownloads,
                [{ field: SortField.numberOfInitializedDownloads, comparator: numberComparator }],
                SORT_DIRECTION.DESC
            );
            useSharedByMeStore.getState().setSharedByMeItem(makeSharedByMeItem('a'));
            useSharedByMeStore.getState().setSharedByMeItem(makeSharedByMeItem('b'));

            useSharedByMeStore.getState().applyChanges([
                {
                    uid: 'b',
                    updates: {
                        publicLink: { expirationTime: undefined, numberOfInitializedDownloads: 5, url: 'https://b' },
                    },
                },
            ]);
            useSharedByMeStore.getState().applyChanges([
                {
                    uid: 'a',
                    updates: {
                        publicLink: { expirationTime: undefined, numberOfInitializedDownloads: 1, url: 'https://a' },
                    },
                },
            ]);

            expect(getOrder()).toEqual(['b', 'a']);
        });

        it('orders the items by name after a rename', () => {
            useSharedByMeStore.getState().setSharedByMeItem(makeSharedByMeItem('a', { name: 'alpha' }));
            useSharedByMeStore.getState().setSharedByMeItem(makeSharedByMeItem('b', { name: 'beta' }));

            useSharedByMeStore.getState().applyChanges([{ uid: 'a', updates: { name: 'zeta' } }]);

            expect(getOrder()).toEqual(['b', 'a']);
        });

        it('keeps the same sorted Set when the update changes no sorted value', () => {
            useSharedByMeStore.getState().setSharedByMeItem(makeSharedByMeItem('a'));
            useSharedByMeStore.getState().setSharedByMeItem(makeSharedByMeItem('b'));
            const sortedItemUids = useSharedByMeStore.getState().sortedItemUids;

            useSharedByMeStore.getState().applyChanges([{ uid: 'a', updates: { location: '/My files' } }]);

            expect(useSharedByMeStore.getState().sortedItemUids).toBe(sortedItemUids);
        });

        it('keeps the order of tied items when the update changes no sorted value', () => {
            // Same creation time: tied items stay in insertion order, not uid order.
            const creationTime = new Date(1000);
            sortBy(SortField.creationTime, [{ field: SortField.creationTime, comparator: dateComparator }]);
            useSharedByMeStore.getState().setSharedByMeItem(makeSharedByMeItem('b', { creationTime }));
            useSharedByMeStore.getState().setSharedByMeItem(makeSharedByMeItem('a', { creationTime }));
            expect(getOrder()).toEqual(['b', 'a']);

            useSharedByMeStore.getState().applyChanges([{ uid: 'b', updates: { location: '/My files' } }]);

            expect(getOrder()).toEqual(['b', 'a']);
            expect(useSharedByMeStore.getState().getSharedByMeItem('b')?.location).toBe('/My files');
        });
    });

    describe('clearAll', () => {
        it('brings the sort field, direction and order back to the initial defaults', () => {
            sortBy(
                SortField.creationTime,
                [{ field: SortField.creationTime, comparator: dateComparator }],
                SORT_DIRECTION.DESC
            );

            useSharedByMeStore.getState().clearAll();

            const { sortField, direction, sortConfig } = useSharedByMeStore.getState();
            expect({ sortField, direction, sortConfig }).toEqual({
                sortField: SortField.name,
                direction: SORT_DIRECTION.ASC,
                sortConfig: defaultSharedByMeSortConfig,
            });
        });

        it('orders the items added afterwards as the header shows', () => {
            sortBy(
                SortField.creationTime,
                [{ field: SortField.creationTime, comparator: dateComparator }],
                SORT_DIRECTION.DESC
            );
            useSharedByMeStore.getState().clearAll();

            useSharedByMeStore.getState().setSharedByMeItem(makeSharedByMeItem('a', { name: 'alpha' }));
            useSharedByMeStore.getState().setSharedByMeItem(makeSharedByMeItem('b', { name: 'beta' }));

            expect(useSharedByMeStore.getState().sortField).toBe(SortField.name);
            expect(useSharedByMeStore.getState().direction).toBe(SORT_DIRECTION.ASC);
            expect(getOrder()).toEqual(['a', 'b']);
        });
    });

    describe('removeSharedByMeItems', () => {
        it('removes the given items and keeps the state when none of them is shown', () => {
            useSharedByMeStore.getState().setSharedByMeItem(makeSharedByMeItem('a'));
            useSharedByMeStore.getState().setSharedByMeItem(makeSharedByMeItem('b'));

            useSharedByMeStore.getState().removeSharedByMeItems(['a']);
            expect(getOrder()).toEqual(['b']);

            const before = useSharedByMeStore.getState();
            const onChange = vi.fn();
            const stopListening = useSharedByMeStore.subscribe(onChange);
            useSharedByMeStore.getState().removeSharedByMeItems(['unknown']);
            stopListening();
            expect(useSharedByMeStore.getState()).toBe(before);
            expect(onChange).not.toHaveBeenCalled();
        });
    });
});
