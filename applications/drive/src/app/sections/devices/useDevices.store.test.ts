import { SortField } from '@proton/drive/modules/sorting';
import type { Device } from '@proton/drive/sdk';
import { SORT_DIRECTION } from '@proton/shared/lib/constants';

import { DEVICES_SORT_CONFIG } from './devices.sorting';
import { useDevicesStore } from './useDevices.store';

vi.mock('@proton/drive/modules/nodes', () => ({
    getDeviceName: (device: Device) => device.name as unknown as string,
}));

const makeDevice = (uid: string, name: string): Device =>
    ({ uid, name, rootFolderUid: `root-${uid}`, shareId: `share-${uid}` }) as unknown as Device;

describe('useDevicesStore', () => {
    beforeEach(() => {
        useDevicesStore.setState({
            items: new Map(),
            sortedItemUids: [],
            sortField: SortField.name,
            direction: SORT_DIRECTION.ASC,
            sortConfig: DEVICES_SORT_CONFIG,
            isLoading: false,
            hasEverLoaded: false,
        });
    });

    it('adds a device and sorts by name', () => {
        useDevicesStore.getState().setItem(makeDevice('2', 'Zeta'));
        useDevicesStore.getState().setItem(makeDevice('1', 'Alpha'));
        useDevicesStore.getState().setItem(makeDevice('3', 'Mango'));

        // Alpha < Mango < Zeta
        expect(useDevicesStore.getState().sortedItemUids).toEqual(['1', '3', '2']);
    });

    it('sorts by name descending and keeps that order for new devices', () => {
        useDevicesStore.getState().setItem(makeDevice('1', 'Alpha'));
        useDevicesStore.getState().setItem(makeDevice('2', 'Zeta'));

        useDevicesStore.getState().setSorting({
            sortField: SortField.name,
            direction: SORT_DIRECTION.DESC,
            sortConfig: DEVICES_SORT_CONFIG,
        });
        expect(useDevicesStore.getState().sortedItemUids).toEqual(['2', '1']);

        useDevicesStore.getState().setItem(makeDevice('3', 'Mango'));
        expect(useDevicesStore.getState().sortedItemUids).toEqual(['2', '3', '1']);
    });

    it('re-sorts after rename', () => {
        useDevicesStore.getState().setItem(makeDevice('1', 'Alpha'));
        useDevicesStore.getState().setItem(makeDevice('2', 'Zeta'));

        useDevicesStore.getState().renameDevice('1', 'Omega');

        // Omega < Zeta → ['1', '2']
        expect(useDevicesStore.getState().sortedItemUids).toEqual(['1', '2']);
    });

    it('removes a device', () => {
        useDevicesStore.getState().setItem(makeDevice('1', 'Alpha'));
        useDevicesStore.getState().setItem(makeDevice('2', 'Beta'));

        useDevicesStore.getState().removeItem('1');

        expect(useDevicesStore.getState().sortedItemUids).toEqual(['2']);
        expect(useDevicesStore.getState().items.has('1')).toBe(false);
    });

    it('tracks loading state and hasEverLoaded', () => {
        useDevicesStore.getState().setLoading(true);
        expect(useDevicesStore.getState().isLoading).toBe(true);
        expect(useDevicesStore.getState().hasEverLoaded).toBe(false); // never unloaded yet

        useDevicesStore.getState().setLoading(false);
        expect(useDevicesStore.getState().isLoading).toBe(false);
        expect(useDevicesStore.getState().hasEverLoaded).toBe(true);
    });

    it('clears all items', () => {
        useDevicesStore.getState().setItem(makeDevice('1', 'Alpha'));
        useDevicesStore.getState().clearAll();

        expect(useDevicesStore.getState().items.size).toBe(0);
        expect(useDevicesStore.getState().sortedItemUids).toEqual([]);
    });
});
