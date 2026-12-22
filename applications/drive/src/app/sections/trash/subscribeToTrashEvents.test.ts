import { handleSdkError } from '@proton/drive/legacy/errorHandling';
import { type BusDriverClient, BusDriverEventName, getBusDriver } from '@proton/drive/modules/busDriver';
import { createMockNodeEntity } from '@proton/drive/modules/testing';
import { NodeType } from '@proton/drive/sdk';

import { subscribeToTrashEvents } from './subscribeToTrashEvents';
import { type TrashItem, useTrashStore } from './useTrash.store';

vi.mock('@proton/shared/lib/helpers/promise', async () => ({
    ...(await vi.importActual('@proton/shared/lib/helpers/promise')),
    wait: vi.fn(() => Promise.resolve()),
}));

vi.mock('@proton/drive/legacy/errorHandling');

const { getMyFilesRootFolder, getMyPhotosRootFolder } = vi.hoisted(() => ({
    getMyFilesRootFolder: vi.fn(),
    getMyPhotosRootFolder: vi.fn(),
}));
vi.mock('@proton/drive/sdk', async () => ({
    ...(await vi.importActual('@proton/drive/sdk')),
    getDrive: () => ({ getMyFilesRootFolder }),
    getDriveForPhotos: () => ({ getMyPhotosRootFolder }),
}));

vi.mock('@proton/drive/modules/nodes', () => ({
    getFormattedNodeLocation: vi.fn(async () => '/My files'),
}));

vi.mock('../../utils/sdk/getSignatureIssues', () => ({
    getSignatureIssues: vi.fn(() => ({ ok: true })),
}));

vi.mock('../../utils/sdk/mapNodeToLegacyItem', () => ({
    getRootNode: vi.fn(async (node) => node),
}));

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
        getMyFilesRootFolder.mockResolvedValue({ treeEventScopeId: 'my-files-scope' });
        getMyPhotosRootFolder.mockResolvedValue({ treeEventScopeId: 'my-photos-scope' });
        vi.spyOn(getBusDriver(), 'subscribePhotosEventsMyUpdates').mockResolvedValue();
        vi.spyOn(getBusDriver(), 'unsubscribePhotosEventsMyUpdates').mockResolvedValue();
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

    it('still adds a node of My files when the Photos root fails to load, and reports it', async () => {
        getMyPhotosRootFolder.mockRejectedValue(new Error('Offline'));

        await emitUpdated([{ uid: 'node-1', isTrashed: true }]);

        expect(isInTrash('node-1')).toBe(true);
        expect(handleSdkError).toHaveBeenCalledWith(
            expect.any(Error),
            expect.objectContaining({ showNotification: false })
        );
    });

    it('handles the next items when the roots of one fail to load', async () => {
        getMyFilesRootFolder.mockRejectedValueOnce(new Error('Offline'));

        await emitUpdated([
            { uid: 'node-1', isTrashed: true },
            { uid: 'node-2', isTrashed: true },
        ]);

        expect(isInTrash('node-1')).toBe(false);
        expect(isInTrash('node-2')).toBe(true);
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
});
