import { create } from 'zustand';

import { getDeviceName } from '@proton/drive/modules/nodes';
import { type SortConfig, SortField } from '@proton/drive/modules/sorting';
import type { Device } from '@proton/drive/sdk';
import { SORT_DIRECTION } from '@proton/shared/lib/constants';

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

    isLoading: boolean;
    hasEverLoaded: boolean;

    setItem: (device: Device) => void;
    updateItem: (uid: string, updates: Partial<StoreDevice>) => void;
    removeItem: (uid: string) => void;
    clearAll: () => void;

    getItem: (uid: string) => StoreDevice | undefined;

    setLoading: (isLoading: boolean) => void;
    setSorting: (params: { sortField: SortField; direction: SORT_DIRECTION; sortConfig: SortConfig }) => void;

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

    removeItem: (uid: string) =>
        set((state) => {
            const items = new Map(state.items);
            items.delete(uid);
            return { items, sortedItemUids: resort(items, state) };
        }),

    setLoading: (isLoading: boolean) =>
        set((state) => ({
            isLoading,
            hasEverLoaded: state.hasEverLoaded || !isLoading,
        })),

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
