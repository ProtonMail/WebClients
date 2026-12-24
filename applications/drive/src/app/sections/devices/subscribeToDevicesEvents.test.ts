import { handleSdkError } from '@proton/drive/legacy/errorHandling';
import { type BusDriverClient, BusDriverEventName, getBusDriver } from '@proton/drive/modules/busDriver';
import type { Device } from '@proton/drive/sdk';

import { loadDevices } from './loaders/loadDevices';
import { subscribeToDevicesEvents } from './subscribeToDevicesEvents';
import { useDevicesStore } from './useDevices.store';

vi.mock('./loaders/loadDevices');
vi.mock('@proton/drive/legacy/errorHandling');

const client = {} as BusDriverClient;

const emitRefreshTree = (treeEventScopeId = 'my-files-scope') =>
    getBusDriver().emit({ type: BusDriverEventName.REFRESH_TREE, treeEventScopeId }, client);

describe('subscribeToDevicesEvents', () => {
    let unsubscribe: () => void;

    beforeEach(() => {
        vi.clearAllMocks();
        useDevicesStore.getState().clearAll();
        vi.spyOn(getBusDriver(), 'isMyFilesScope').mockImplementation((id) => id === 'my-files-scope');
        unsubscribe = subscribeToDevicesEvents();
    });

    afterEach(() => {
        unsubscribe();
    });

    it('reloads the devices and drops the ones not listed anymore when events were missed', async () => {
        useDevicesStore.getState().setItem({ uid: 'device-1', name: { ok: true, value: 'Laptop' } } as Device);
        useDevicesStore.getState().setItem({ uid: 'device-2', name: { ok: true, value: 'Desktop' } } as Device);
        vi.mocked(loadDevices).mockResolvedValueOnce(new Set(['device-1']));

        await emitRefreshTree();

        await vi.waitFor(() => expect(useDevicesStore.getState().items.has('device-2')).toBe(false));
        expect(useDevicesStore.getState().items.has('device-1')).toBe(true);
        expect(loadDevices).toHaveBeenCalledWith(expect.any(AbortSignal));
    });

    it('keeps the devices when the reload fails', async () => {
        useDevicesStore.getState().setItem({ uid: 'device-1', name: { ok: true, value: 'Laptop' } } as Device);
        vi.mocked(loadDevices).mockRejectedValueOnce(new Error('Offline'));

        await emitRefreshTree();
        // The reload ended: reloadOnMissedEvents reported its failure.
        await vi.waitFor(() => expect(handleSdkError).toHaveBeenCalled());

        expect(useDevicesStore.getState().items.has('device-1')).toBe(true);
    });

    it('ignores missed events of other scopes', async () => {
        useDevicesStore.getState().setItem({ uid: 'device-1', name: { ok: true, value: 'Laptop' } } as Device);

        await emitRefreshTree('shared-folder-scope');

        expect(useDevicesStore.getState().items.size).toBe(1);
        expect(loadDevices).not.toHaveBeenCalled();
    });

    it('aborts the previous reload when a new one starts, and on unsubscribe', async () => {
        // Reloads still running.
        vi.mocked(loadDevices).mockReturnValue(new Promise(() => {}));
        await emitRefreshTree();
        await emitRefreshTree();

        const [firstSignal, secondSignal] = vi.mocked(loadDevices).mock.calls.map(([signal]) => signal);
        expect(firstSignal.aborted).toBe(true);
        expect(secondSignal.aborted).toBe(false);

        unsubscribe();
        expect(secondSignal.aborted).toBe(true);
    });
});
