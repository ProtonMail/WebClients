import { type BusDriverClient, BusDriverEventName, getBusDriver } from '@proton/drive/modules/busDriver';
import { createMockNodeEntity } from '@proton/drive/modules/testing';

import { subscribeToFolderEvents } from './subscribeToFolderEvents';
import { type FolderViewData, useFolderStore } from './useFolder.store';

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
        unsubscribe = subscribeToFolderEvents('scope', { onRefreshTree: vi.fn(async () => {}) });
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

const folder: FolderViewData = {
    uid: 'folder-uid',
    name: 'Folder',
    parentUid: 'parent-uid',
    isRoot: false,
    shareId: 'share-id',
};

const emitRefreshTree = (treeEventScopeId: string) =>
    getBusDriver().emit({ type: BusDriverEventName.REFRESH_TREE, treeEventScopeId }, client);

describe('subscribeToFolderEvents missed events', () => {
    const onRefreshTree = vi.fn<(...args: [FolderViewData, AbortSignal]) => Promise<void>>(async () => {});
    let unsubscribe: () => void;

    beforeEach(() => {
        vi.clearAllMocks();
        vi.spyOn(getBusDriver(), 'subscribeSdkEventsScope').mockReturnValue();
        vi.spyOn(getBusDriver(), 'unsubscribeSdkEventsScope').mockResolvedValue();
        useFolderStore.getState().setFolder(folder, 'scope');
        unsubscribe = subscribeToFolderEvents('scope', { onRefreshTree });
    });

    afterEach(() => {
        unsubscribe();
    });

    it('reloads the folder when events of its scope were missed', async () => {
        await emitRefreshTree('scope');

        expect(onRefreshTree).toHaveBeenCalledWith(folder, expect.any(AbortSignal));
    });

    it('ignores missed events of other scopes', async () => {
        await emitRefreshTree('other-scope');

        expect(onRefreshTree).not.toHaveBeenCalled();
    });

    it('aborts the previous reload when a new one starts, and on unsubscribe', async () => {
        // Reloads still running.
        onRefreshTree.mockReturnValue(new Promise(() => {}));
        await emitRefreshTree('scope');
        await emitRefreshTree('scope');

        const [firstSignal, secondSignal] = onRefreshTree.mock.calls.map(([, signal]) => signal);
        expect(firstSignal.aborted).toBe(true);
        expect(secondSignal.aborted).toBe(false);

        unsubscribe();
        expect(secondSignal.aborted).toBe(true);
    });
});
