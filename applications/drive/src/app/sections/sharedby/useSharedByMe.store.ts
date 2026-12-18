import { create } from 'zustand';

import { getBusDriver } from '@proton/drive/modules/busDriver';
import type { SortConfig } from '@proton/drive/modules/sorting';
import { SortField, sortItems } from '@proton/drive/modules/sorting';
import { SORT_DIRECTION } from '@proton/shared/lib/constants';
import shallowEqual from '@proton/utils/shallowEqual';

import { defaultSharedByMeSortConfig, getSharedByMeSortValue } from './sharedByMe.sorting';
import type { SharedByMeItem } from './sharedByMe.types';
import { subscribeToSharedByMeEvents } from './subscribeToSharedByMeEvents';

export type { SharedByMeItem } from './sharedByMe.types';

interface SharedByMeStore {
    sharedByMeItems: Map<string, SharedByMeItem>;
    sortedItemUids: Set<string>;

    sortField: SortField;
    direction: SORT_DIRECTION;
    sortConfig: SortConfig;

    isLoading: boolean;
    hasEverLoaded: boolean;

    eventSubscription: (() => void) | null;
    activeContexts: Set<string>;

    setLoading: (loading: boolean) => void;
    setHasEverLoaded: () => void;
    checkAndSetHasEverLoaded: () => void;

    setSharedByMeItem: (item: SharedByMeItem) => void;
    updateSharedByMeItem: (uid: string, updates: Partial<SharedByMeItem>) => void;
    removeSharedByMeItem: (uid: string) => void;
    clearAll: () => void;
    cleanupStaleItems: (loadedUids: Set<string>) => void;

    getSharedByMeItem: (uid: string) => SharedByMeItem | undefined;

    setSorting: (params: { sortField: SortField; direction: SORT_DIRECTION; sortConfig: SortConfig }) => void;

    subscribeToEvents: (context: string) => Promise<void>;
    unsubscribeToEvents: (context: string) => Promise<void>;
}

const initialSorting = {
    sortField: SortField.name,
    direction: SORT_DIRECTION.ASC,
    sortConfig: defaultSharedByMeSortConfig,
};

// sortItems is stable and Map.set keeps an item's position, so an update that
// changes no sorted value keeps the order. The current Set is kept when the
// order is unchanged, so that the list doesn't re-render.
const resort = (
    items: Map<string, SharedByMeItem>,
    { sortConfig, direction, sortedItemUids }: Pick<SharedByMeStore, 'sortConfig' | 'direction' | 'sortedItemUids'>
) => {
    const sortedUids = sortItems(
        Array.from(items.values()),
        sortConfig,
        direction,
        getSharedByMeSortValue,
        (i) => i.nodeUid
    );
    return shallowEqual(sortedUids, [...sortedItemUids]) ? sortedItemUids : new Set(sortedUids);
};

export const useSharedByMeStore = create<SharedByMeStore>()((set, get) => {
    return {
        sharedByMeItems: new Map(),
        sortedItemUids: new Set(),

        ...initialSorting,

        isLoading: false,
        hasEverLoaded: false,

        eventSubscription: null,
        eventPhotosSubscription: null,
        activeContexts: new Set<string>(),

        setSharedByMeItem: (item: SharedByMeItem) => {
            set((state) => {
                const newSharedByMeItems = new Map(state.sharedByMeItems);
                newSharedByMeItems.set(item.nodeUid, item);
                return {
                    sharedByMeItems: newSharedByMeItems,
                    sortedItemUids: resort(newSharedByMeItems, state),
                };
            });
        },

        updateSharedByMeItem: (uid: string, updates: Partial<SharedByMeItem>) => {
            set((state) => {
                const existingItem = state.sharedByMeItems.get(uid);
                if (!existingItem) {
                    return state;
                }

                const updatedItem = { ...existingItem, ...updates };
                const newSharedByMeItems = new Map(state.sharedByMeItems);
                newSharedByMeItems.set(uid, updatedItem);

                // Creation time and public link values arrive only through updates.
                return {
                    sharedByMeItems: newSharedByMeItems,
                    sortedItemUids: resort(newSharedByMeItems, state),
                };
            });
        },

        removeSharedByMeItem: (uid: string) => {
            set((state) => {
                const newSharedByMeItems = new Map(state.sharedByMeItems);
                newSharedByMeItems.delete(uid);
                const newSortedItemUids = new Set<string>();
                for (const id of state.sortedItemUids) {
                    if (id !== uid) {
                        newSortedItemUids.add(id);
                    }
                }
                return {
                    sharedByMeItems: newSharedByMeItems,
                    sortedItemUids: newSortedItemUids,
                };
            });
        },

        clearAll: () => {
            set({
                sharedByMeItems: new Map(),
                sortedItemUids: new Set(),
                ...initialSorting,
            });
        },

        cleanupStaleItems: (loadedUids: Set<string>) => {
            set((state) => {
                const newSharedByMeItems = new Map(state.sharedByMeItems);
                const newSortedItemUids = new Set<string>(state.sortedItemUids);

                for (const [uid, item] of state.sharedByMeItems) {
                    const shouldCleanup = !loadedUids.has(item.nodeUid);
                    if (shouldCleanup) {
                        newSharedByMeItems.delete(uid);
                        newSortedItemUids.delete(uid);
                    }
                }

                return {
                    sharedByMeItems: newSharedByMeItems,
                    sortedItemUids: newSortedItemUids,
                };
            });
        },

        getSharedByMeItem: (uid: string) => get().sharedByMeItems.get(uid),

        setSorting: ({ sortField, direction, sortConfig }) => {
            const allItems = Array.from(get().sharedByMeItems.values());
            const sortedUids = sortItems(
                allItems,
                sortConfig,
                direction,
                getSharedByMeSortValue,
                (item) => item.nodeUid
            );
            set({ sortField, direction, sortConfig, sortedItemUids: new Set(sortedUids) });
        },

        setLoading: (loading: boolean) => {
            set({ isLoading: loading });
            get().checkAndSetHasEverLoaded();
        },

        setHasEverLoaded: () => set({ hasEverLoaded: true }),
        checkAndSetHasEverLoaded: () => {
            const state = get();
            if (!state.isLoading && !state.hasEverLoaded) {
                state.setHasEverLoaded();
            }
        },

        subscribeToEvents: async (context: string) => {
            const { activeContexts, eventSubscription } = get();

            const newActiveContexts = new Set(activeContexts);
            newActiveContexts.add(context);
            set({ activeContexts: newActiveContexts });

            if (!eventSubscription) {
                set({ eventSubscription: subscribeToSharedByMeEvents(get) });
            }

            const eventManager = getBusDriver();
            await Promise.all([
                eventManager.subscribeSdkEventsMyUpdates(context),
                eventManager.subscribePhotosEventsMyUpdates(context),
            ]);
        },
        unsubscribeToEvents: async (context: string) => {
            const { activeContexts, eventSubscription } = get();
            const newActiveContexts = new Set(activeContexts);
            newActiveContexts.delete(context);
            set({ activeContexts: newActiveContexts });

            if (newActiveContexts.size === 0 && eventSubscription) {
                eventSubscription();
                set({ eventSubscription: null });
            }

            const eventManager = getBusDriver();
            await Promise.all([
                eventManager.unsubscribeSdkEventsMyUpdates(context),
                eventManager.unsubscribePhotosEventsMyUpdates(context),
            ]);
        },
    };
});
