import { dateComparator, numberComparator, type SortConfig, SortField } from '@proton/drive/modules/sorting';
import { NodeType } from '@proton/drive/sdk';
import { SORT_DIRECTION } from '@proton/shared/lib/constants';

import { defaultSharedByMeSortConfig } from './sharedByMe.sorting';
import type { SharedByMeItem } from './sharedByMe.types';
import { useSharedByMeStore } from './useSharedByMe.store';

const makeItem = (nodeUid: string, overrides: Partial<SharedByMeItem> = {}): SharedByMeItem => ({
    nodeUid,
    name: nodeUid,
    type: NodeType.File,
    mediaType: 'text/plain',
    activeRevisionUid: undefined,
    size: undefined,
    parentUid: undefined,
    haveSignatureIssues: false,
    ...overrides,
});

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
                { item: makeItem('a') },
                { uid: 'a', updates: { location: 'Folder' } },
                { uid: 'removed', updates: { location: 'Folder' } },
            ]);
        expect(getOrder()).toEqual(['a']);
        expect(useSharedByMeStore.getState().getSharedByMeItem('a')?.location).toBe('Folder');
    });

    describe('applyChanges', () => {
        it('orders the items by creation time once their sharing info arrives', () => {
            sortBy(SortField.creationTime, [{ field: SortField.creationTime, comparator: dateComparator }]);
            useSharedByMeStore.getState().setSharedByMeItem(makeItem('a'));
            useSharedByMeStore.getState().setSharedByMeItem(makeItem('b'));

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
            useSharedByMeStore.getState().setSharedByMeItem(makeItem('a'));
            useSharedByMeStore.getState().setSharedByMeItem(makeItem('b'));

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
            useSharedByMeStore.getState().setSharedByMeItem(makeItem('a', { name: 'alpha' }));
            useSharedByMeStore.getState().setSharedByMeItem(makeItem('b', { name: 'beta' }));

            useSharedByMeStore.getState().applyChanges([{ uid: 'a', updates: { name: 'zeta' } }]);

            expect(getOrder()).toEqual(['b', 'a']);
        });

        it('keeps the same sorted Set when the update changes no sorted value', () => {
            useSharedByMeStore.getState().setSharedByMeItem(makeItem('a'));
            useSharedByMeStore.getState().setSharedByMeItem(makeItem('b'));
            const sortedItemUids = useSharedByMeStore.getState().sortedItemUids;

            useSharedByMeStore.getState().applyChanges([{ uid: 'a', updates: { location: '/My files' } }]);

            expect(useSharedByMeStore.getState().sortedItemUids).toBe(sortedItemUids);
        });

        it('keeps the order of tied items when the update changes no sorted value', () => {
            // Same creation time: tied items stay in insertion order, not uid order.
            const creationTime = new Date(1000);
            sortBy(SortField.creationTime, [{ field: SortField.creationTime, comparator: dateComparator }]);
            useSharedByMeStore.getState().setSharedByMeItem(makeItem('b', { creationTime }));
            useSharedByMeStore.getState().setSharedByMeItem(makeItem('a', { creationTime }));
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

            useSharedByMeStore.getState().setSharedByMeItem(makeItem('a', { name: 'alpha' }));
            useSharedByMeStore.getState().setSharedByMeItem(makeItem('b', { name: 'beta' }));

            expect(useSharedByMeStore.getState().sortField).toBe(SortField.name);
            expect(useSharedByMeStore.getState().direction).toBe(SORT_DIRECTION.ASC);
            expect(getOrder()).toEqual(['a', 'b']);
        });
    });

    describe('removeSharedByMeItems', () => {
        it('removes the given items and keeps the state when none of them is shown', () => {
            useSharedByMeStore.getState().setSharedByMeItem(makeItem('a'));
            useSharedByMeStore.getState().setSharedByMeItem(makeItem('b'));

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
