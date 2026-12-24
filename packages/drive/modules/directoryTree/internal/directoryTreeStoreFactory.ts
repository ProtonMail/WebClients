import { create } from 'zustand';

import type { TreeStoreItem } from './types';

interface DirectoryTreeState {
    items: Map<string, TreeStoreItem>;
    expandedTreeIds: Map<string, boolean>;
    addItem: (newItem: TreeStoreItem) => void;
    addItems: (newItems: readonly TreeStoreItem[]) => void;
    removeItems: (nodeUids: readonly string[]) => void;
    updateItem: (
        nodeUid: string,
        partial: Partial<Pick<TreeStoreItem, 'name' | 'parentUid' | 'treeItemId' | 'hasLoadedChildren' | 'hasChildren'>>
    ) => void;
    setExpanded: (treeItemId: string, newValue: boolean) => void;
    clearStore: () => void;
    getItemsByParentUid: (parentUid: string) => TreeStoreItem[];
}

export const directoryTreeStoreFactory = () => {
    return create<DirectoryTreeState>()((set, get) => ({
        items: new Map(),
        expandedTreeIds: new Map(),

        addItem: (newItem) =>
            set((state) => ({
                items: new Map(state.items).set(newItem.nodeUid, newItem),
            })),

        addItems: (newItems) =>
            set((state) => {
                const items = new Map(state.items);
                for (const newItem of newItems) {
                    items.set(newItem.nodeUid, newItem);
                }
                return { items };
            }),

        removeItems: (nodeUids) =>
            set((state) => {
                // The bus also reports files and folders outside the loaded tree.
                if (!nodeUids.some((uid) => state.items.has(uid))) {
                    return state;
                }
                const items = new Map(state.items);
                for (const uid of nodeUids) {
                    items.delete(uid);
                }
                return { items };
            }),

        updateItem: (nodeUid, partial) =>
            set((state) => {
                const existing = state.items.get(nodeUid);
                if (!existing) {
                    return {};
                }
                return {
                    items: new Map(state.items).set(nodeUid, { ...existing, ...partial }),
                };
            }),

        setExpanded: (treeItemId, newValue) =>
            set((state) => ({
                expandedTreeIds: new Map(state.expandedTreeIds).set(treeItemId, newValue),
            })),

        clearStore: () =>
            set(() => ({
                items: new Map(),
                expandedTreeIds: new Map(),
            })),
        getItemsByParentUid: (parentUid: string) =>
            Array.from(get().items)
                .filter(([, node]) => node.parentUid === parentUid)
                .map(([, item]) => item),
    }));
};
