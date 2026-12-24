import { create } from 'zustand';

import type { NormalizedNode } from '@proton/drive/legacy/sdkUtils/getNodeEntity';
import type { SortConfig } from '@proton/drive/modules/sorting';
import { SortField, sortItems } from '@proton/drive/modules/sorting';
import type { NodeEntity, NodeType } from '@proton/drive/sdk';
import { SORT_DIRECTION } from '@proton/shared/lib/constants';

import { endLoadingState, startLoadingState } from '../../utils/loadingState';
import { getNodeStorageSize } from '../../utils/sdk/getNodeStorageSize';
import { defaultTrashSortConfig, getTrashSortValue } from './trash.sorting';

export interface TrashItem {
    uid: string;
    name: string;
    type: NodeType;
    mediaType?: string;
    trashTime?: Date;
    modificationTime: Date;
    activeRevisionUid?: string;
    parentUid?: string;
    rootShareId?: string;
    haveSignatureIssues?: boolean;
    location?: string;
    size: number;
}

export const createTrashItem = (
    rawNode: NodeEntity,
    node: NormalizedNode,
    location: string,
    rootNode: NodeEntity,
    haveSignatureIssues?: boolean
): TrashItem => {
    return {
        uid: node.uid,
        name: node.name,
        type: node.type,
        mediaType: node.mediaType,
        trashTime: node.trashTime,
        modificationTime: node.modificationTime,
        activeRevisionUid: node.activeRevision?.uid,
        parentUid: node.parentUid,
        rootShareId: rootNode.deprecatedShareId,
        haveSignatureIssues,
        location,
        size: getNodeStorageSize(rawNode),
    };
};

interface TrashStore {
    items: Map<string, TrashItem>;
    sortedItemUids: Set<string>;

    sortField: SortField;
    direction: SORT_DIRECTION;
    sortConfig: SortConfig;

    // Loads in progress (drive and photos listings, restores).
    pendingLoads: number;
    isLoading: boolean;
    hasEverLoaded: boolean;

    setItems: (items: TrashItem[]) => void;
    updateItem: (uid: string, updates: Partial<TrashItem>) => void;
    removeItems: (uids: readonly string[]) => void;
    clearAll: () => void;

    getItem: (uid: string) => TrashItem | undefined;

    startLoading: () => void;
    endLoading: () => void;

    setSorting: (params: { sortField: SortField; direction: SORT_DIRECTION; sortConfig: SortConfig }) => void;
}

export const useTrashStore = create<TrashStore>((set, get) => {
    return {
        items: new Map(),
        sortedItemUids: new Set(),

        sortField: SortField.name,
        direction: SORT_DIRECTION.ASC,
        sortConfig: defaultTrashSortConfig,

        pendingLoads: 0,
        isLoading: false,
        hasEverLoaded: false,

        getItem: (uid: string) => get().items.get(uid),

        setItems: (newItems: TrashItem[]) =>
            set((state) => {
                const items = new Map(state.items);
                for (const item of newItems) {
                    items.set(item.uid, item);
                }
                const sortedUids = sortItems(
                    Array.from(items.values()),
                    state.sortConfig,
                    state.direction,
                    getTrashSortValue,
                    (i) => i.uid
                );
                return { items, sortedItemUids: new Set(sortedUids) };
            }),

        updateItem: (uid: string, updates: Partial<TrashItem>) =>
            set((state) => {
                const existing = state.items.get(uid);
                if (!existing) {
                    return state;
                }
                const items = new Map(state.items);
                items.set(uid, { ...existing, ...updates });
                return { items };
            }),

        removeItems: (uids: readonly string[]) =>
            set((state) => {
                if (!uids.some((uid) => state.items.has(uid))) {
                    return state;
                }
                const items = new Map(state.items);
                const sortedItemUids = new Set(state.sortedItemUids);
                for (const uid of uids) {
                    items.delete(uid);
                    sortedItemUids.delete(uid);
                }
                return { items, sortedItemUids };
            }),

        startLoading: () => set(startLoadingState),

        endLoading: () => set(endLoadingState),

        setSorting: ({ sortField, direction, sortConfig }) => {
            const allItems = Array.from(get().items.values());
            const sortedUids = sortItems(allItems, sortConfig, direction, getTrashSortValue, (item) => item.uid);
            set({ sortField, direction, sortConfig, sortedItemUids: new Set(sortedUids) });
        },

        clearAll: () => set({ items: new Map(), sortedItemUids: new Set(), sortConfig: defaultTrashSortConfig }),
    };
});
