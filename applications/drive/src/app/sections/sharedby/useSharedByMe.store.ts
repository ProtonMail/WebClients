import { create } from 'zustand';

import { getBusDriver } from '@proton/drive/modules/busDriver';
import type { SortConfig } from '@proton/drive/modules/sorting';
import { SortField, sortItems } from '@proton/drive/modules/sorting';
import { SORT_DIRECTION } from '@proton/shared/lib/constants';
import shallowEqual from '@proton/utils/shallowEqual';

import { endLoadingState, startLoadingState } from '../../utils/loadingState';
import { defaultSharedByMeSortConfig, getSharedByMeSortValue } from './sharedByMe.sorting';
import type { SharedByMeItem } from './sharedByMe.types';
import { subscribeToSharedByMeEvents } from './subscribeToSharedByMeEvents';

export type { SharedByMeItem } from './sharedByMe.types';

export type SharedByMeChange = { item: SharedByMeItem } | { uid: string; updates: Partial<SharedByMeItem> };

interface SharedByMeStore {
    sharedByMeItems: Map<string, SharedByMeItem>;
    sortedItemUids: Set<string>;

    sortField: SortField;
    direction: SORT_DIRECTION;
    sortConfig: SortConfig;

    // Loads shown with a loading state, in progress. A background reload is not counted.
    pendingLoads: number;
    isLoading: boolean;
    hasEverLoaded: boolean;
    // The load in progress: a new load aborts it.
    loadAbortController: AbortController | null;

    eventSubscription: (() => void) | null;
    activeContexts: Set<string>;

    startLoading: () => void;
    endLoading: () => void;
    // Aborts the load in progress and returns the controller of a new one.
    startLoad: () => AbortController;

    setSharedByMeItem: (item: SharedByMeItem) => void;
    applyChanges: (changes: SharedByMeChange[]) => void;
    removeSharedByMeItems: (uids: readonly string[]) => void;
    clearAll: () => void;

    getSharedByMeItem: (uid: string) => SharedByMeItem | undefined;

    setSorting: (params: { sortField: SortField; direction: SORT_DIRECTION; sortConfig: SortConfig }) => void;

    // reload: reloads the items in the background after missed events.
    subscribeToEvents: (
        context: string,
        options?: { reload?: (signal: AbortSignal) => Promise<void> }
    ) => Promise<void>;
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

        pendingLoads: 0,
        isLoading: false,
        hasEverLoaded: false,
        loadAbortController: null,

        eventSubscription: null,
        eventPhotosSubscription: null,
        activeContexts: new Set<string>(),

        setSharedByMeItem: (item) => get().applyChanges([{ item }]),

        applyChanges: (changes) => {
            set((state) => {
                if (!changes.some((change) => 'item' in change || state.sharedByMeItems.has(change.uid))) {
                    return state;
                }
                const sharedByMeItems = new Map(state.sharedByMeItems);
                for (const change of changes) {
                    if ('item' in change) {
                        sharedByMeItems.set(change.item.nodeUid, change.item);
                    } else {
                        // A location or sharing lookup can finish after the item was removed.
                        const existing = sharedByMeItems.get(change.uid);
                        if (existing) {
                            sharedByMeItems.set(change.uid, { ...existing, ...change.updates });
                        }
                    }
                }
                return { sharedByMeItems, sortedItemUids: resort(sharedByMeItems, state) };
            });
        },

        removeSharedByMeItems: (uids: readonly string[]) => {
            set((state) => {
                const removed = new Set(uids.filter((uid) => state.sharedByMeItems.has(uid)));
                if (removed.size === 0) {
                    return state;
                }
                const sharedByMeItems = new Map(state.sharedByMeItems);
                removed.forEach((uid) => sharedByMeItems.delete(uid));
                const sortedItemUids = new Set([...state.sortedItemUids].filter((uid) => !removed.has(uid)));
                return { sharedByMeItems, sortedItemUids };
            });
        },

        clearAll: () => {
            get().loadAbortController?.abort();
            set({
                loadAbortController: null,
                sharedByMeItems: new Map(),
                sortedItemUids: new Set(),
                ...initialSorting,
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

        startLoading: () => set(startLoadingState),

        endLoading: () => set(endLoadingState),

        startLoad: () => {
            get().loadAbortController?.abort();
            const loadAbortController = new AbortController();
            set({ loadAbortController });
            return loadAbortController;
        },

        subscribeToEvents: async (context: string, options) => {
            const { activeContexts, eventSubscription } = get();

            const newActiveContexts = new Set(activeContexts);
            newActiveContexts.add(context);
            set({ activeContexts: newActiveContexts });

            if (!eventSubscription) {
                set({ eventSubscription: subscribeToSharedByMeEvents(get, options) });
            }

            await getBusDriver().subscribePhotosEventsMyUpdates(context);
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

            await getBusDriver().unsubscribePhotosEventsMyUpdates(context);
        },
    };
});
