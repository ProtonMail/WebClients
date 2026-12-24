import { create } from 'zustand';

import { getDeviceName } from '@proton/drive/modules/nodes';
import { type SortConfig, SortField } from '@proton/drive/modules/sorting';
import type { Device } from '@proton/drive/sdk';
import { SORT_DIRECTION } from '@proton/shared/lib/constants';

import { endLoadingState, startLoadingState } from '../../utils/loadingState';
import { DEVICES_SORT_CONFIG, sortDeviceItems } from './devices.sorting';

// SDK Device has a more complex type for "name" prop than what we need
export type StoreDevice = Omit<Device, 'name'> & {
    name: string;
};

interface DeviceStore {
    items: Map<string, StoreDevice>;
    sortedItemUids: string[];

    sortField: SortField;
    direction: SORT_DIRECTION;
    sortConfig: SortConfig;

    // Loads in progress: a reload can start while another load still runs.
    pendingLoads: number;
    isLoading: boolean;
    hasEverLoaded: boolean;

    setItem: (device: Device) => void;
    updateItem: (uid: string, updates: Partial<StoreDevice>) => void;
    removeItems: (uids: readonly string[]) => void;
    clearAll: () => void;

    getItem: (uid: string) => StoreDevice | undefined;

    setSorting: (params: { sortField: SortField; direction: SORT_DIRECTION; sortConfig: SortConfig }) => void;
    startLoading: () => void;
    endLoading: () => void;

    renameDevice: (uid: string, name: string) => void;
    getByRootFolderUid: (rootFolderUid: string) => StoreDevice | undefined;
}

function resort(
    items: Map<string, StoreDevice>,
    { sortConfig, direction }: Pick<DeviceStore, 'sortConfig' | 'direction'>
): string[] {
    return sortDeviceItems(Array.from(items.values()), sortConfig, direction);
}

export const useDevicesStore = create<DeviceStore>()((set, get) => ({
    items: new Map(),
    sortedItemUids: [],

    sortField: SortField.name,
    direction: SORT_DIRECTION.ASC,
    sortConfig: DEVICES_SORT_CONFIG,

    pendingLoads: 0,
    // Nothing is listed before the first load: show it as loading.
    isLoading: true,
    hasEverLoaded: false,

    getItem: (uid: string) => get().items.get(uid),

    setItem: (device: Device) =>
        set((state) => {
            const items = new Map(state.items);
            items.set(device.uid, { ...device, name: getDeviceName(device) });
            return { items, sortedItemUids: resort(items, state) };
        }),

    updateItem: (uid: string, updates: Partial<StoreDevice>) =>
        set((state) => {
            const existing = state.items.get(uid);
            if (!existing) {
                return state;
            }
            const items = new Map(state.items);
            items.set(uid, { ...existing, ...updates });
            return { items, sortedItemUids: resort(items, state) };
        }),

    removeItems: (uids: readonly string[]) =>
        set((state) => {
            if (!uids.some((uid) => state.items.has(uid))) {
                return state;
            }
            const items = new Map(state.items);
            for (const uid of uids) {
                items.delete(uid);
            }
            return { items, sortedItemUids: resort(items, state) };
        }),

    startLoading: () => set(startLoadingState),

    endLoading: () => set(endLoadingState),

    setSorting: ({ sortField, direction, sortConfig }) =>
        set((state) => ({
            sortField,
            direction,
            sortConfig,
            sortedItemUids: resort(state.items, { sortConfig, direction }),
        })),

    renameDevice: (uid: string, name: string) =>
        set((state) => {
            const existing = state.items.get(uid);
            if (!existing) {
                return state;
            }
            const items = new Map(state.items);
            items.set(uid, { ...existing, name });
            return { items, sortedItemUids: resort(items, state) };
        }),

    clearAll: () => set({ items: new Map(), sortedItemUids: [] }),

    getByRootFolderUid: (rootFolderUid: string) =>
        Array.from(get().items.values()).find((device) => device.rootFolderUid === rootFolderUid),
}));
