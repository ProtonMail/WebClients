import type { Mock } from 'vitest';

import { handleSdkError } from '@proton/drive/legacy/errorHandling';
import { type BusDriverClient, BusDriverEventName, getBusDriver } from '@proton/drive/modules/busDriver';

import { subscribeToTrashEvents } from './subscribeToTrashEvents';
import { useTrashStore } from './useTrash.store';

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

vi.mock('@proton/drive/legacy/sdkUtils/getNodeEntity', () => ({
    getNodeEntity: vi.fn((node) => ({ node })),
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

vi.mock('./useTrash.store', () => {
    const items = new Map<string, unknown>();
    const store = {
        items,
        getItem: (uid: string) => items.get(uid),
        setItem: vi.fn((item: { uid: string }) => items.set(item.uid, item)),
        removeItem: vi.fn((uid: string) => items.delete(uid)),
    };
    return {
        useTrashStore: { getState: () => store },
        createTrashItem: vi.fn((rawNode: { uid: string }) => ({ uid: rawNode.uid })),
    };
});

const client = {
    getNode: vi.fn(async (uid: string) => ({ uid, treeEventScopeId: 'my-files-scope', trashTime: new Date() })),
    getSharingInfo: vi.fn(),
} as unknown as BusDriverClient;

const nextNode = (node: { treeEventScopeId: string; trashTime?: Date }) =>
    vi.mocked(client.getNode).mockImplementationOnce(async (uid) => ({ uid, ...node }) as never);

const emitUpdated = (items: { uid: string; isTrashed?: boolean }[]) =>
    getBusDriver().emit(
        { type: BusDriverEventName.UPDATED_NODES, items: items.map((item) => ({ ...item, parentUid: 'parent' })) },
        client
    );

describe('subscribeToTrashEvents', () => {
    let unsubscribe: () => void;
    const store = useTrashStore.getState() as unknown as {
        items: Map<string, unknown>;
        setItem: Mock;
        removeItem: Mock;
    };

    beforeEach(() => {
        vi.clearAllMocks();
        store.items.clear();
        getMyFilesRootFolder.mockResolvedValue({ treeEventScopeId: 'my-files-scope' });
        getMyPhotosRootFolder.mockResolvedValue({ treeEventScopeId: 'my-photos-scope' });
        vi.spyOn(getBusDriver(), 'subscribeSdkEventsMyUpdates').mockResolvedValue();
        vi.spyOn(getBusDriver(), 'unsubscribeSdkEventsMyUpdates').mockResolvedValue();
        vi.spyOn(getBusDriver(), 'subscribePhotosEventsMyUpdates').mockResolvedValue();
        vi.spyOn(getBusDriver(), 'unsubscribePhotosEventsMyUpdates').mockResolvedValue();
        unsubscribe = subscribeToTrashEvents();
    });

    afterEach(() => {
        unsubscribe();
    });

    it('adds a node trashed elsewhere', async () => {
        await emitUpdated([{ uid: 'node-1', isTrashed: true }]);

        expect(client.getNode).toHaveBeenCalledWith('node-1');
        expect(store.items.has('node-1')).toBe(true);
    });

    it('adds a photo trashed elsewhere', async () => {
        nextNode({ treeEventScopeId: 'my-photos-scope', trashTime: new Date() });

        await emitUpdated([{ uid: 'photo-1', isTrashed: true }]);

        expect(store.items.has('photo-1')).toBe(true);
    });

    it('ignores a node trashed in a folder shared with the user', async () => {
        nextNode({ treeEventScopeId: 'shared-folder-scope', trashTime: new Date() });

        await emitUpdated([{ uid: 'shared-node', isTrashed: true }]);

        expect(store.setItem).not.toHaveBeenCalled();
    });

    it('ignores a node restored again before it was loaded', async () => {
        nextNode({ treeEventScopeId: 'my-files-scope', trashTime: undefined });

        await emitUpdated([{ uid: 'node-1', isTrashed: true }]);

        expect(store.setItem).not.toHaveBeenCalled();
    });

    it('still adds a node of My files when the Photos root fails to load, and reports it', async () => {
        getMyPhotosRootFolder.mockRejectedValue(new Error('Offline'));

        await emitUpdated([{ uid: 'node-1', isTrashed: true }]);

        expect(store.items.has('node-1')).toBe(true);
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

        expect(store.items.has('node-1')).toBe(false);
        expect(store.items.has('node-2')).toBe(true);
    });

    it('does not load again a node already in the trash', async () => {
        store.items.set('node-1', { uid: 'node-1' });

        await emitUpdated([{ uid: 'node-1', isTrashed: true }]);

        expect(client.getNode).not.toHaveBeenCalled();
    });

    it('removes a node restored elsewhere', async () => {
        store.items.set('node-1', { uid: 'node-1' });

        await emitUpdated([{ uid: 'node-1', isTrashed: false }]);

        expect(store.items.has('node-1')).toBe(false);
    });

    it('ignores updates without trash state', async () => {
        store.items.set('node-1', { uid: 'node-1' });

        await emitUpdated([{ uid: 'node-1' }, { uid: 'node-2' }]);

        expect(store.removeItem).not.toHaveBeenCalled();
        expect(store.setItem).not.toHaveBeenCalled();
    });
});
