import { handleSdkError } from '@proton/drive/legacy/errorHandling';
import { type BusDriverClient, BusDriverEventName, getBusDriver } from '@proton/drive/modules/busDriver';
import { createMockNodeEntity } from '@proton/drive/modules/testing';
import { NodeType } from '@proton/drive/sdk';

import { loadTrashNodes, loadTrashPhotoNodes } from './loaders/loadTrashNodes';
import { subscribeToTrashEvents } from './subscribeToTrashEvents';
import { type TrashItem, useTrashStore } from './useTrash.store';

vi.mock('@proton/shared/lib/helpers/promise', async () => ({
    ...(await vi.importActual('@proton/shared/lib/helpers/promise')),
    wait: vi.fn(() => Promise.resolve()),
}));

vi.mock('@proton/drive/legacy/errorHandling');

vi.mock('@proton/drive/modules/nodes', () => ({
    getFormattedNodeLocation: vi.fn(async () => '/My files'),
}));

vi.mock('../../utils/sdk/getSignatureIssues', () => ({
    getSignatureIssues: vi.fn(() => ({ ok: true })),
}));

vi.mock('../../utils/sdk/mapNodeToLegacyItem', () => ({
    getRootNode: vi.fn(async (node) => node),
}));

vi.mock('./loaders/loadTrashNodes');

const client = {
    getNode: vi.fn(async (uid: string) =>
        createMockNodeEntity({ uid, treeEventScopeId: 'my-files-scope', trashTime: new Date() })
    ),
    getSharingInfo: vi.fn(),
} as unknown as BusDriverClient;

const nextNode = (node: { treeEventScopeId: string; trashTime?: Date }) =>
    vi
        .mocked(client.getNode)
        .mockImplementationOnce(async (uid) => createMockNodeEntity({ uid: uid as string, ...node }) as never);

const trashItem = (uid: string): TrashItem => ({
    uid,
    name: uid,
    type: NodeType.File,
    modificationTime: new Date(0),
    size: 0,
});

const isInTrash = (uid: string) => useTrashStore.getState().items.has(uid);

const emitRefreshTree = (treeEventScopeId = 'my-files-scope') =>
    getBusDriver().emit({ type: BusDriverEventName.REFRESH_TREE, treeEventScopeId }, client);

const emitUpdatedWithoutFlush = (items: { uid: string; isTrashed?: boolean }[]) =>
    getBusDriver().emit(
        { type: BusDriverEventName.UPDATED_NODES, items: items.map((item) => ({ ...item, parentUid: 'parent' })) },
        client
    );

const emitUpdated = async (items: { uid: string; isTrashed?: boolean }[]) => {
    await emitUpdatedWithoutFlush(items);
    vi.runAllTimers();
};

describe('subscribeToTrashEvents', () => {
    let unsubscribe: () => void;

    beforeEach(() => {
        vi.useFakeTimers();
        vi.clearAllMocks();
        vi.spyOn(getBusDriver(), 'subscribePhotosEventsMyUpdates').mockResolvedValue();
        vi.spyOn(getBusDriver(), 'unsubscribePhotosEventsMyUpdates').mockResolvedValue();
        vi.spyOn(getBusDriver(), 'isMyFilesScope').mockImplementation((id) => id === 'my-files-scope');
        vi.spyOn(getBusDriver(), 'isMyPhotosScope').mockImplementation((id) => id === 'my-photos-scope');
        unsubscribe = subscribeToTrashEvents();
    });

    afterEach(() => {
        unsubscribe();
        vi.useRealTimers();
    });

    it('adds a node trashed elsewhere', async () => {
        await emitUpdated([{ uid: 'node-1', isTrashed: true }]);

        expect(client.getNode).toHaveBeenCalledWith('node-1');
        expect(isInTrash('node-1')).toBe(true);
    });

    it('adds a photo trashed elsewhere', async () => {
        nextNode({ treeEventScopeId: 'my-photos-scope', trashTime: new Date() });

        await emitUpdated([{ uid: 'photo-1', isTrashed: true }]);

        expect(isInTrash('photo-1')).toBe(true);
    });

    it('ignores a node trashed in a folder shared with the user', async () => {
        nextNode({ treeEventScopeId: 'shared-folder-scope', trashTime: new Date() });

        await emitUpdated([{ uid: 'shared-node', isTrashed: true }]);

        expect(isInTrash('shared-node')).toBe(false);
    });

    it('ignores a node restored again before it was loaded', async () => {
        nextNode({ treeEventScopeId: 'my-files-scope', trashTime: undefined });

        await emitUpdated([{ uid: 'node-1', isTrashed: true }]);

        expect(isInTrash('node-1')).toBe(false);
    });

    it('does not load again a node already in the trash', async () => {
        useTrashStore.getState().setItems([trashItem('node-1')]);

        await emitUpdated([{ uid: 'node-1', isTrashed: true }]);

        expect(client.getNode).not.toHaveBeenCalled();
    });

    it('removes a node restored elsewhere', async () => {
        useTrashStore.getState().setItems([trashItem('node-1')]);

        await emitUpdated([{ uid: 'node-1', isTrashed: false }]);

        expect(isInTrash('node-1')).toBe(false);
    });

    it('writes nodes trashed one event at a time in one store update', async () => {
        const onStoreUpdate = vi.fn();
        const stopListening = useTrashStore.subscribe(onStoreUpdate);

        for (let index = 0; index < 60; index++) {
            await emitUpdatedWithoutFlush([{ uid: `many-${index}`, isTrashed: true }]);
        }
        vi.runAllTimers();
        stopListening();

        expect(onStoreUpdate).toHaveBeenCalledTimes(1);
        expect(isInTrash('many-0')).toBe(true);
        expect(isInTrash('many-59')).toBe(true);
    });

    it('does not bring back a node restored before its batch was written', async () => {
        await emitUpdatedWithoutFlush([{ uid: 'node-1', isTrashed: true }]);
        await emitUpdated([{ uid: 'node-1', isTrashed: false }]);

        expect(isInTrash('node-1')).toBe(false);
    });

    it('ignores updates without trash state', async () => {
        useTrashStore.getState().setItems([trashItem('node-1')]);

        await emitUpdated([{ uid: 'node-1' }, { uid: 'node-2' }]);

        expect([...useTrashStore.getState().items.keys()]).toEqual(['node-1']);
    });

    it('reloads the trash and drops the items not listed anymore when events were missed', async () => {
        useTrashStore.getState().setItems([trashItem('node-1')]);
        useTrashStore.getState().setItems([trashItem('node-2')]);
        useTrashStore.getState().setItems([trashItem('photo-1')]);
        vi.mocked(loadTrashNodes).mockResolvedValueOnce(new Set(['node-1']));
        vi.mocked(loadTrashPhotoNodes).mockResolvedValueOnce(new Set(['photo-1']));

        await emitRefreshTree();

        await vi.waitFor(() => expect(isInTrash('node-2')).toBe(false));
        expect(isInTrash('node-1')).toBe(true);
        expect(isInTrash('photo-1')).toBe(true);
        expect(loadTrashNodes).toHaveBeenCalledWith(expect.any(AbortSignal));
        expect(loadTrashPhotoNodes).toHaveBeenCalledWith(expect.any(AbortSignal));
    });

    it('keeps the trash items when the reload fails', async () => {
        useTrashStore.getState().setItems([trashItem('node-1')]);
        vi.mocked(loadTrashNodes).mockRejectedValueOnce(new Error('Offline'));
        vi.mocked(loadTrashPhotoNodes).mockResolvedValueOnce(new Set());

        await emitRefreshTree();
        // The reload ended: reloadOnMissedEvents reported its failure.
        await vi.waitFor(() => expect(handleSdkError).toHaveBeenCalled());

        expect(isInTrash('node-1')).toBe(true);
    });

    it('reloads when events of the photos were missed', async () => {
        await emitRefreshTree('my-photos-scope');

        expect(loadTrashNodes).toHaveBeenCalled();
    });

    it('ignores missed events of other scopes', async () => {
        useTrashStore.getState().setItems([trashItem('node-1')]);

        await emitRefreshTree('shared-folder-scope');

        expect(isInTrash('node-1')).toBe(true);
        expect(loadTrashNodes).not.toHaveBeenCalled();
    });

    it('aborts the previous reload when a new one starts, and on unsubscribe', async () => {
        // Reloads still running.
        vi.mocked(loadTrashNodes).mockReturnValue(new Promise(() => {}));
        await emitRefreshTree();
        await emitRefreshTree();

        const [firstSignal, secondSignal] = vi.mocked(loadTrashNodes).mock.calls.map(([signal]) => signal);
        expect(firstSignal.aborted).toBe(true);
        expect(secondSignal.aborted).toBe(false);

        unsubscribe();
        expect(secondSignal.aborted).toBe(true);
    });
});
