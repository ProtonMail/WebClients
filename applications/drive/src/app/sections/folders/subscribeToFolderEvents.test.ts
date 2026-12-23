import { type BusDriverClient, BusDriverEventName, getBusDriver } from '@proton/drive/modules/busDriver';
import { createMockNodeEntity } from '@proton/drive/modules/testing';

import { subscribeToFolderEvents } from './subscribeToFolderEvents';
import { useFolderStore } from './useFolder.store';

const { getNode, getNodeHierarchy } = vi.hoisted(() => ({ getNode: vi.fn(), getNodeHierarchy: vi.fn() }));
vi.mock('@proton/drive/sdk', async () => ({
    ...(await vi.importActual('@proton/drive/sdk')),
    getDrive: () => ({ getNode, getNodeHierarchy }),
}));
vi.mock('@proton/drive/legacy/errorHandling');
vi.mock('@proton/shared/lib/helpers/promise', async () => ({
    ...(await vi.importActual('@proton/shared/lib/helpers/promise')),
    wait: vi.fn(() => Promise.resolve()),
}));

const client = {} as BusDriverClient;
const FOLDER_UID = 'volume~folder';

const openFolder = (uid: string) =>
    useFolderStore
        .getState()
        .setFolder({ uid, name: uid, parentUid: 'volume~root', isRoot: false, shareId: 'share' }, 'scope');

// One node per event, as the SDK sends them.
const emitCreated = async (uid: string) => {
    await getBusDriver().emit(
        { type: BusDriverEventName.CREATED_NODES, items: [{ uid, parentUid: FOLDER_UID }] },
        client
    );
    // The node loads in the background, from microtasks only.
    await vi.advanceTimersByTimeAsync(0);
};

const itemUids = () => [...useFolderStore.getState().items.keys()];

describe('subscribeToFolderEvents', () => {
    let unsubscribe: () => void;

    beforeEach(() => {
        vi.useFakeTimers();
        getNode.mockImplementation(async (uid: string) => createMockNodeEntity({ uid, parentUid: FOLDER_UID }));
        getNodeHierarchy.mockImplementation(async (uid: string) => [createMockNodeEntity({ uid })]);
        vi.spyOn(getBusDriver(), 'subscribeSdkEventsScope').mockImplementation(async () => {});
        vi.spyOn(getBusDriver(), 'unsubscribeSdkEventsScope').mockImplementation(async () => {});
        useFolderStore.getState().reset();
        openFolder(FOLDER_UID);
        unsubscribe = subscribeToFolderEvents('scope');
    });

    afterEach(() => {
        unsubscribe();
        vi.useRealTimers();
    });

    // React 19 throws error #185 past 50 chained updates.
    it('writes nodes created one event at a time in one store update', async () => {
        const onStoreUpdate = vi.fn();
        const stopListening = useFolderStore.subscribe(onStoreUpdate);

        for (let index = 0; index < 60; index++) {
            await emitCreated(`volume~node-${index}`);
        }
        vi.runAllTimers();
        stopListening();

        expect(onStoreUpdate).toHaveBeenCalledTimes(1);
        expect(itemUids()).toHaveLength(60);
    });

    it('removes a batch once and skips deletions outside this folder', async () => {
        await emitCreated('volume~a');
        await emitCreated('volume~b');
        await emitCreated('volume~c');
        vi.runAllTimers();
        const onChange = vi.fn();
        const stopListening = useFolderStore.subscribe(onChange);
        const uids = ['volume~a', 'volume~b', 'volume~missing'];
        await getBusDriver().emit({ type: BusDriverEventName.DELETED_NODES, uids }, client);
        await getBusDriver().emit({ type: BusDriverEventName.DELETED_NODES, uids }, client);
        stopListening();

        expect(onChange).toHaveBeenCalledTimes(1);
        expect(itemUids()).toEqual(['volume~c']);
        expect(useFolderStore.getState().sortedItemUids).toEqual(['volume~c']);
    });

    it('does not bring back a node deleted before its batch was written', async () => {
        await emitCreated('volume~node');
        await getBusDriver().emit({ type: BusDriverEventName.DELETED_NODES, uids: ['volume~node'] }, client);
        vi.runAllTimers();

        expect(itemUids()).toEqual([]);
    });

    it('keeps the new name of a node renamed before its batch was written', async () => {
        await emitCreated('volume~node');
        await getBusDriver().emit(
            { type: BusDriverEventName.RENAMED_NODES, items: [{ uid: 'volume~node', newName: 'renamed.txt' }] },
            client
        );
        vi.runAllTimers();

        expect(useFolderStore.getState().items.get('volume~node')?.name).toBe('renamed.txt');
    });

    it('does not add a node to a folder opened meanwhile', async () => {
        await emitCreated('volume~node');
        useFolderStore.getState().reset();
        openFolder('volume~other-folder');
        vi.runAllTimers();

        expect(itemUids()).toEqual([]);
    });
});
