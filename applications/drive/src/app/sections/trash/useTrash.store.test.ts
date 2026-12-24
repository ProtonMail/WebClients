import { NodeType } from '@proton/drive/sdk';

import { type TrashItem, useTrashStore } from './useTrash.store';

const trashItem = (uid: string): TrashItem => ({
    uid,
    name: uid,
    type: NodeType.File,
    modificationTime: new Date(0),
    size: 0,
});

describe('useTrashStore', () => {
    it('stays loading until the last of overlapping loads ends', () => {
        const store = useTrashStore.getState;
        store().startLoading();
        store().startLoading();

        store().endLoading();
        expect(store().isLoading).toBe(true);
        expect(store().hasEverLoaded).toBe(false);

        store().endLoading();
        expect(store().isLoading).toBe(false);
        expect(store().hasEverLoaded).toBe(true);
    });

    it('removes several items at once, from the items and the order', () => {
        const store = useTrashStore.getState;
        store().setItems(['a', 'b', 'c'].map(trashItem));

        store().removeItems(['a', 'c']);

        expect([...store().items.keys()]).toEqual(['b']);
        expect([...store().sortedItemUids]).toEqual(['b']);
    });
});
