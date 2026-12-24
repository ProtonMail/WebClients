import type { Mock } from 'vitest';

import { getNodeEntity } from '../../../../legacy/sdkUtils/getNodeEntity';
import { BusDriverEventName, getBusDriver } from '../../../../modules/busDriver';
import { NodeType, getDrive } from '../../../../sdk';
import { getDeviceName, getNodeName } from '../../../nodes';
import { directoryTreeStoreFactory } from '../directoryTreeStoreFactory';
import { DEVICES_ROOT_ID, SHARED_WITH_ME_ROOT_ID, makeTreeItemId } from '../helpers';
import type { TreeStoreItem } from '../types';
import { DirectoryTreeRootType } from '../types';
import { TreeEventManager } from './treeEventManager';

vi.mock('../../../../sdk', async () => ({
    ...(await vi.importActual('../../../../sdk')),
    getDrive: vi.fn(),
}));

vi.mock('../../../../modules/busDriver', async () => ({
    ...(await vi.importActual('../../../../modules/busDriver')),
    getBusDriver: vi.fn(),
}));

vi.mock('../../../../legacy/sdkUtils/getNodeEntity');
vi.mock('../../../nodes', async () => ({
    ...(await vi.importActual('../../../nodes')),
    getDeviceName: vi.fn(),
    getNodeName: vi.fn(),
}));

const mockedGetBusDriver = vi.mocked(getBusDriver);
const mockedGetDrive = vi.mocked(getDrive);
const mockedGetNodeEntity = vi.mocked(getNodeEntity);
const mockedGetDeviceName = vi.mocked(getDeviceName);
const mockedGetNodeName = vi.mocked(getNodeName);

// helpers
function makeItem(partial: Partial<TreeStoreItem> & { nodeUid: string }): TreeStoreItem {
    return {
        treeItemId: makeTreeItemId(partial.parentUid ?? null, partial.nodeUid),
        parentUid: null,
        name: partial.nodeUid,
        type: NodeType.Folder,
        expandable: true,
        isSharedWithMe: false,
        ...partial,
    };
}

function makeAsyncIterator<T>(items: T[]) {
    return (async function* () {
        for (const item of items) {
            yield item;
        }
    })();
}

const TEST_CONTEXT = 'directoryTree';
const MY_FILES_ROOT_UID = 'my-files-root';

type SectionName = 'myFiles' | 'devices' | 'shared';

const SECTION_META: Record<SectionName, { uid: string; type: DirectoryTreeRootType; name: string }> = {
    myFiles: { uid: MY_FILES_ROOT_UID, type: DirectoryTreeRootType.FilesRoot, name: 'My files' },
    devices: { uid: DEVICES_ROOT_ID, type: DirectoryTreeRootType.DevicesRoot, name: 'Devices' },
    shared: { uid: SHARED_WITH_ME_ROOT_ID, type: DirectoryTreeRootType.SharesRoot, name: 'Shared with me' },
};

function createManager(store = directoryTreeStoreFactory(), onlyFolders = false) {
    const manager = new TreeEventManager(store, TEST_CONTEXT, onlyFolders);
    return { store, manager };
}

function ensureSectionRoot(store: ReturnType<typeof directoryTreeStoreFactory>, section: SectionName) {
    const meta = SECTION_META[section];
    if (!store.getState().items.get(meta.uid)) {
        store.getState().addItem({
            nodeUid: meta.uid,
            treeItemId: makeTreeItemId(null, meta.uid),
            parentUid: null,
            name: meta.name,
            type: meta.type,
            expandable: true,
            isSharedWithMe: false,
        });
    }
    // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
    return store.getState().items.get(meta.uid)!;
}

function expandSection(
    store: ReturnType<typeof directoryTreeStoreFactory>,
    manager: TreeEventManager,
    section: SectionName
) {
    const root = ensureSectionRoot(store, section);
    store.getState().setExpanded(root.treeItemId, true);
    manager.syncSubscriptions();
    return root;
}

function collapseSection(
    store: ReturnType<typeof directoryTreeStoreFactory>,
    manager: TreeEventManager,
    section: SectionName
) {
    const root = ensureSectionRoot(store, section);
    store.getState().setExpanded(root.treeItemId, false);
    manager.syncSubscriptions();
}

type ScopeOptions = { nodeUid?: string; parentUid?: string | null; name?: string };

function expandFolderScope(
    store: ReturnType<typeof directoryTreeStoreFactory>,
    manager: TreeEventManager,
    scopeId: string,
    options: ScopeOptions = {}
) {
    const nodeUid = options.nodeUid ?? `${scopeId}-folder`;
    const parentUid = options.parentUid ?? null;
    const existing = store.getState().items.get(nodeUid);
    const item: TreeStoreItem = {
        ...(existing ?? makeItem({ nodeUid, parentUid, name: options.name ?? nodeUid })),
        treeEventScopeId: scopeId,
    };
    store.getState().addItem(item);
    store.getState().setExpanded(item.treeItemId, true);
    manager.syncSubscriptions();
    return item;
}

const makeSharedWithMeDrive = (nodes: ({ uid: string } & Record<string, unknown>)[]) => ({
    iterateSharedWithMeNodeUids: vi.fn().mockReturnValue(makeAsyncIterator(nodes.map((node) => node.uid))),
    iterateNodes: vi
        .fn()
        .mockImplementation((uids: string[]) =>
            makeAsyncIterator(uids.map((uid) => nodes.find((node) => node.uid === uid) ?? { missingUid: uid }))
        ),
});

describe('TreeEventManager', () => {
    // Shared event subscriber list – simulates BusDriver fanout
    const eventSubscribers: ((event: any) => Promise<void>)[] = [];

    const mockSubscribeSdkDriveEvents = vi.fn().mockResolvedValue(undefined);
    const mockUnsubscribeSdkDriveEvents = vi.fn().mockResolvedValue(undefined);
    const mockSubscribeSdkEventsMyUpdates = vi.fn().mockResolvedValue(undefined);
    const mockUnsubscribeSdkEventsMyUpdates = vi.fn().mockResolvedValue(undefined);

    const mockBusDriver = {
        subscribe: vi.fn(),
        subscribeSdkDriveEvents: mockSubscribeSdkDriveEvents,
        unsubscribeSdkDriveEvents: mockUnsubscribeSdkDriveEvents,
        subscribeSdkEventsMyUpdates: mockSubscribeSdkEventsMyUpdates,
        unsubscribeSdkEventsMyUpdates: mockUnsubscribeSdkEventsMyUpdates,
    };

    const fireEvent = async (event: any) => {
        for (const subscriber of [...eventSubscribers]) {
            await subscriber(event);
        }
    };

    beforeEach(() => {
        vi.clearAllMocks();
        eventSubscribers.length = 0;

        mockBusDriver.subscribe.mockImplementation((_eventType: any, callback: any) => {
            eventSubscribers.push(callback);
            return vi.fn().mockImplementation(() => {
                const idx = eventSubscribers.indexOf(callback);
                if (idx !== -1) {
                    eventSubscribers.splice(idx, 1);
                }
            });
        });

        mockedGetBusDriver.mockReturnValue(mockBusDriver as any);
    });

    // My Files state updates
    describe('my files – state updates', () => {
        it('UPDATED_NODES – node whose parent is not expanded → no-op', async () => {
            const { store, manager } = createManager();
            // parent folder exists but is NOT expanded
            store.getState().addItem(makeItem({ nodeUid: 'parent-folder' }));
            store.getState().addItem(makeItem({ nodeUid: 'node-1', parentUid: 'parent-folder' }));
            mockedGetNodeEntity.mockReturnValue({
                node: { uid: 'node-1', name: 'Updated', type: NodeType.Folder, parentUid: 'parent-folder' } as any,
                errors: new Map(),
            });
            mockedGetDrive.mockReturnValue({ getNode: vi.fn().mockResolvedValue({ ok: true, value: {} }) } as any);
            expandSection(store, manager, 'myFiles');

            await fireEvent({
                type: BusDriverEventName.UPDATED_NODES,
                items: [{ uid: 'node-1', parentUid: 'parent-folder' }],
            });

            // name should NOT have changed because parent-folder is not expanded
            expect(store.getState().items.get('node-1')?.name).toBe('node-1');
        });

        it('UPDATED_NODES – node whose parent is expanded → update state', async () => {
            const { store, manager } = createManager();
            const parent = makeItem({ nodeUid: 'parent-folder' });
            store.getState().addItem(parent);
            store.getState().setExpanded(parent.treeItemId, true);
            store.getState().addItem(makeItem({ nodeUid: 'node-1', parentUid: 'parent-folder', name: 'Original' }));
            mockedGetNodeEntity.mockReturnValue({
                node: { uid: 'node-1', name: 'Updated', type: NodeType.Folder, parentUid: 'parent-folder' } as any,
                errors: new Map(),
            });
            mockedGetDrive.mockReturnValue({ getNode: vi.fn().mockResolvedValue({ ok: true, value: {} }) } as any);
            expandSection(store, manager, 'myFiles');

            await fireEvent({
                type: BusDriverEventName.UPDATED_NODES,
                items: [{ uid: 'node-1', parentUid: 'parent-folder' }],
            });

            expect(store.getState().items.get('node-1')?.name).toBe('Updated');
        });

        it('CREATED_NODES – new node in expanded folder → add to state', async () => {
            const { store, manager } = createManager();
            const parent = makeItem({ nodeUid: 'parent-folder' });
            store.getState().addItem(parent);
            store.getState().setExpanded(parent.treeItemId, true);
            mockedGetNodeEntity.mockReturnValue({
                node: {
                    uid: 'new-folder',
                    name: 'New Folder',
                    type: NodeType.Folder,
                    parentUid: 'parent-folder',
                } as any,
                errors: new Map(),
            });
            mockedGetDrive.mockReturnValue({ getNode: vi.fn().mockResolvedValue({ ok: true, value: {} }) } as any);
            expandSection(store, manager, 'myFiles');

            await fireEvent({
                type: BusDriverEventName.CREATED_NODES,
                items: [{ uid: 'new-folder', parentUid: 'parent-folder' }],
            });

            expect(store.getState().items.get('new-folder')).toBeDefined();
        });

        it.each([BusDriverEventName.DELETED_NODES, BusDriverEventName.TRASHED_NODES])(
            '%s notifies once for a batch of folders and ignores missing nodes',
            async (type) => {
                const { store, manager } = createManager();
                expandSection(store, manager, 'myFiles');
                store.getState().addItem(makeItem({ nodeUid: 'folder-1' }));
                store.getState().addItem(makeItem({ nodeUid: 'folder-2' }));
                const listener = vi.fn();
                const unsubscribe = store.subscribe(listener);

                const uids = ['file', 'folder-1', 'folder-2'];
                await fireEvent({ type, uids });
                expect(store.getState().items.has('folder-1')).toBe(false);
                expect(store.getState().items.has('folder-2')).toBe(false);
                expect(listener).toHaveBeenCalledTimes(1);

                await fireEvent({ type, uids });
                expect(listener).toHaveBeenCalledTimes(1);
                unsubscribe();
            }
        );

        it.each([BusDriverEventName.CREATED_NODES, BusDriverEventName.MOVED_NODES])(
            '%s – new node in expanded folder → added with its scope, so it reloads on REFRESH_TREE',
            async (type) => {
                const { store, manager } = createManager();
                const parent = makeItem({ nodeUid: 'parent-folder' });
                store.getState().addItem(parent);
                store.getState().setExpanded(parent.treeItemId, true);
                mockedGetNodeEntity.mockReturnValue({
                    node: {
                        uid: 'new-folder',
                        name: 'New Folder',
                        type: NodeType.Folder,
                        parentUid: 'parent-folder',
                        treeEventScopeId: 'my-files-scope',
                    } as any,
                    errors: new Map(),
                });
                mockedGetDrive.mockReturnValue({ getNode: vi.fn().mockResolvedValue({ ok: true, value: {} }) } as any);
                expandSection(store, manager, 'myFiles');

                await fireEvent({ type, items: [{ uid: 'new-folder', parentUid: 'parent-folder' }] });

                expect(store.getState().items.get('new-folder')?.treeEventScopeId).toBe('my-files-scope');
            }
        );

        it('DELETED_NODES – node in expanded folder → remove from state', async () => {
            const { store, manager } = createManager();
            store.getState().addItem(makeItem({ nodeUid: 'folder-1' }));
            expandSection(store, manager, 'myFiles');

            await fireEvent({ type: BusDriverEventName.DELETED_NODES, uids: ['folder-1'] });

            expect(store.getState().items.has('folder-1')).toBe(false);
        });

        it('TRASHED_NODES – node in expanded folder → remove from state', async () => {
            const { store, manager } = createManager();
            store.getState().addItem(makeItem({ nodeUid: 'folder-1' }));
            expandSection(store, manager, 'myFiles');

            await fireEvent({ type: BusDriverEventName.TRASHED_NODES, uids: ['folder-1'] });

            expect(store.getState().items.has('folder-1')).toBe(false);
        });

        it('UPDATED_NODES – isTrashed → remove from state', async () => {
            const { store, manager } = createManager();
            store.getState().addItem(makeItem({ nodeUid: 'folder-1' }));
            expandSection(store, manager, 'myFiles');

            await fireEvent({
                type: BusDriverEventName.UPDATED_NODES,
                items: [{ uid: 'folder-1', parentUid: null, isTrashed: true }],
            });

            expect(store.getState().items.has('folder-1')).toBe(false);
        });
    });

    // Devices state updates
    describe('devices – state updates', () => {
        it('RENAMED_DEVICES – devices not expanded → no-op', async () => {
            const { store, manager } = createManager();
            store.getState().addItem(
                makeItem({
                    nodeUid: 'device-1',
                    parentUid: DEVICES_ROOT_ID,
                    type: DirectoryTreeRootType.Device,
                    name: 'Old',
                })
            );
            // do NOT expand devices
            manager.syncSubscriptions();

            await fireEvent({
                type: BusDriverEventName.RENAMED_DEVICES,
                items: [{ deviceUid: 'device-1', newName: 'New' }],
            });

            // No listener registered → event never fired
            expect(store.getState().items.get('device-1')?.name).toBe('Old');
        });

        it('RENAMED_DEVICES – devices expanded → update device name', async () => {
            const { store, manager } = createManager();
            store.getState().addItem(
                makeItem({
                    nodeUid: 'device-1',
                    parentUid: DEVICES_ROOT_ID,
                    type: DirectoryTreeRootType.Device,
                    name: 'Old',
                })
            );
            expandSection(store, manager, 'devices');

            await fireEvent({
                type: BusDriverEventName.RENAMED_DEVICES,
                items: [{ deviceUid: 'device-1', newName: 'New' }],
            });

            expect(store.getState().items.get('device-1')?.name).toBe('New');
        });

        it('CREATED_NODES – new device root node (parentUid=undefined) → add to state', async () => {
            const { store, manager } = createManager();
            mockedGetDeviceName.mockReturnValue('My PC');
            mockedGetDrive.mockReturnValue({
                getMyFilesRootFolder: vi.fn().mockResolvedValue({ ok: true, value: { uid: MY_FILES_ROOT_UID } }),
                getNode: vi.fn().mockResolvedValue({ ok: true, value: { uid: 'new-device' } }),
                iterateDevices: vi
                    .fn()
                    .mockReturnValue(
                        makeAsyncIterator([{ rootFolderUid: 'new-device', name: { ok: true, value: 'My PC' } }])
                    ),
            } as any);
            expandSection(store, manager, 'devices');

            await fireEvent({
                type: BusDriverEventName.CREATED_NODES,
                items: [{ uid: 'new-device', parentUid: undefined }],
            });

            const item = store.getState().items.get('new-device');
            expect(item).toBeDefined();
            expect(item?.name).toBe('My PC');
            expect(item?.type).toBe(DirectoryTreeRootType.Device);
            expect(item?.parentUid).toBe(DEVICES_ROOT_ID);
        });

        it('REMOVED_DEVICES – devices expanded → remove from state', async () => {
            const { store, manager } = createManager();
            store
                .getState()
                .addItem(
                    makeItem({ nodeUid: 'device-1', parentUid: DEVICES_ROOT_ID, type: DirectoryTreeRootType.Device })
                );
            expandSection(store, manager, 'devices');

            await fireEvent({ type: BusDriverEventName.REMOVED_DEVICES, deviceUids: ['device-1'] });

            expect(store.getState().items.has('device-1')).toBe(false);
        });

        it('REMOVED_DEVICES – devices not expanded → no-op', async () => {
            const { store, manager } = createManager();
            store
                .getState()
                .addItem(
                    makeItem({ nodeUid: 'device-1', parentUid: DEVICES_ROOT_ID, type: DirectoryTreeRootType.Device })
                );
            manager.syncSubscriptions();

            await fireEvent({ type: BusDriverEventName.REMOVED_DEVICES, deviceUids: ['device-1'] });

            expect(store.getState().items.has('device-1')).toBe(true);
        });

        it('UPDATED_NODES – node inside a device that is not expanded → no-op', async () => {
            const { store, manager } = createManager();
            // devices root is expanded but the device folder itself is NOT
            const device = makeItem({
                nodeUid: 'device-1',
                parentUid: DEVICES_ROOT_ID,
                type: DirectoryTreeRootType.Device,
            });
            store.getState().addItem(device);
            store.getState().addItem(makeItem({ nodeUid: 'child-1', parentUid: 'device-1', name: 'Original' }));
            mockedGetNodeEntity.mockReturnValue({
                node: { uid: 'child-1', name: 'Updated', type: NodeType.Folder, parentUid: 'device-1' } as any,
                errors: new Map(),
            });
            mockedGetDrive.mockReturnValue({ getNode: vi.fn().mockResolvedValue({ ok: true, value: {} }) } as any);
            expandSection(store, manager, 'devices');
            // device-1 itself is NOT marked as expanded

            await fireEvent({
                type: BusDriverEventName.UPDATED_NODES,
                items: [{ uid: 'child-1', parentUid: 'device-1' }],
            });

            expect(store.getState().items.get('child-1')?.name).toBe('Original');
        });

        it('UPDATED_NODES – node inside a device that is expanded → update state', async () => {
            const { store, manager } = createManager();
            const device = makeItem({
                nodeUid: 'device-1',
                parentUid: DEVICES_ROOT_ID,
                type: DirectoryTreeRootType.Device,
            });
            store.getState().addItem(device);
            store.getState().setExpanded(device.treeItemId, true); // device itself is expanded
            store.getState().addItem(makeItem({ nodeUid: 'child-1', parentUid: 'device-1', name: 'Original' }));
            mockedGetNodeEntity.mockReturnValue({
                node: { uid: 'child-1', name: 'Updated', type: NodeType.Folder, parentUid: 'device-1' } as any,
                errors: new Map(),
            });
            mockedGetDrive.mockReturnValue({ getNode: vi.fn().mockResolvedValue({ ok: true, value: {} }) } as any);
            expandSection(store, manager, 'devices');

            await fireEvent({
                type: BusDriverEventName.UPDATED_NODES,
                items: [{ uid: 'child-1', parentUid: 'device-1' }],
            });

            expect(store.getState().items.get('child-1')?.name).toBe('Updated');
        });
    });

    // Shared with me state updates
    describe('shared with me – state updates', () => {
        it('REFRESH_SHARED_WITH_ME – shared not expanded → no-op', async () => {
            const { store, manager } = createManager();
            store
                .getState()
                .addItem(makeItem({ nodeUid: 'shared-1', parentUid: SHARED_WITH_ME_ROOT_ID, isSharedWithMe: true }));
            manager.syncSubscriptions(); // nothing expanded

            await fireEvent({ type: BusDriverEventName.REFRESH_SHARED_WITH_ME });

            expect(store.getState().items.has('shared-1')).toBe(true);
        });

        it('REFRESH_SHARED_WITH_ME – shared expanded → update list by fetching and comparing', async () => {
            const { store, manager } = createManager();
            store
                .getState()
                .addItem(makeItem({ nodeUid: 'old-shared', parentUid: SHARED_WITH_ME_ROOT_ID, isSharedWithMe: true }));
            mockedGetNodeName.mockImplementation((node: any) => node.name);
            mockedGetDrive.mockReturnValue(
                makeSharedWithMeDrive([
                    {
                        uid: 'new-shared',
                        name: 'New Item',
                        type: NodeType.Folder,
                        deprecatedShareId: 'share-new',
                        membership: {},
                        keyAuthor: { ok: true },
                        nameAuthor: { ok: true },
                    },
                ]) as any
            );
            expandSection(store, manager, 'shared');

            await fireEvent({ type: BusDriverEventName.REFRESH_SHARED_WITH_ME });

            expect(store.getState().items.has('old-shared')).toBe(false);
            expect(store.getState().items.get('new-shared')?.name).toBe('New Item');
        });

        it('REFRESH_SHARED_WITH_ME – onlyFolders → shared files filtered out, folders kept', async () => {
            const { store, manager } = createManager(directoryTreeStoreFactory(), true);
            mockedGetNodeName.mockImplementation((node: any) => node.name);
            mockedGetDrive.mockReturnValue(
                makeSharedWithMeDrive([
                    { uid: 'shared-folder', name: 'A Folder', type: NodeType.Folder },
                    { uid: 'shared-file', name: 'A File', type: NodeType.File },
                ]) as any
            );
            expandSection(store, manager, 'shared');

            await fireEvent({ type: BusDriverEventName.REFRESH_SHARED_WITH_ME });

            expect(store.getState().items.has('shared-folder')).toBe(true);
            expect(store.getState().items.has('shared-file')).toBe(false);
        });

        it('REFRESH_SHARED_WITH_ME – without onlyFolders → shared files kept', async () => {
            const { store, manager } = createManager();
            mockedGetNodeName.mockImplementation((node: any) => node.name);
            mockedGetDrive.mockReturnValue(
                makeSharedWithMeDrive([{ uid: 'shared-file', name: 'A File', type: NodeType.File }]) as any
            );
            expandSection(store, manager, 'shared');

            await fireEvent({ type: BusDriverEventName.REFRESH_SHARED_WITH_ME });

            expect(store.getState().items.get('shared-file')?.name).toBe('A File');
        });

        it('UPDATED_NODES – node in shared with me that is not expanded → no-op', async () => {
            const { store, manager } = createManager();
            const sharedRoot = ensureSectionRoot(store, 'shared');
            // shared root is in store but NOT expanded
            store
                .getState()
                .addItem(
                    makeItem({ nodeUid: 'shared-folder', parentUid: SHARED_WITH_ME_ROOT_ID, isSharedWithMe: true })
                );
            store.getState().addItem(makeItem({ nodeUid: 'child-1', parentUid: 'shared-folder', name: 'Original' }));
            mockedGetNodeEntity.mockReturnValue({
                node: { uid: 'child-1', name: 'Updated', type: NodeType.Folder, parentUid: 'shared-folder' } as any,
                errors: new Map(),
            });
            mockedGetDrive.mockReturnValue({ getNode: vi.fn().mockResolvedValue({ ok: true, value: {} }) } as any);
            // expand shared root so listener is registered, but NOT the shared-folder
            store.getState().setExpanded(sharedRoot.treeItemId, true);
            manager.syncSubscriptions();

            await fireEvent({
                type: BusDriverEventName.UPDATED_NODES,
                items: [{ uid: 'child-1', parentUid: 'shared-folder' }],
            });

            expect(store.getState().items.get('child-1')?.name).toBe('Original');
        });

        it('UPDATED_NODES – node in shared with me that is expanded → update state', async () => {
            const { store, manager } = createManager();
            const sharedFolder = makeItem({
                nodeUid: 'shared-folder',
                parentUid: SHARED_WITH_ME_ROOT_ID,
                isSharedWithMe: true,
            });
            store.getState().addItem(sharedFolder);
            store.getState().setExpanded(sharedFolder.treeItemId, true);
            store.getState().addItem(makeItem({ nodeUid: 'child-1', parentUid: 'shared-folder', name: 'Original' }));
            mockedGetNodeEntity.mockReturnValue({
                node: { uid: 'child-1', name: 'Updated', type: NodeType.Folder, parentUid: 'shared-folder' } as any,
                errors: new Map(),
            });
            mockedGetDrive.mockReturnValue({ getNode: vi.fn().mockResolvedValue({ ok: true, value: {} }) } as any);
            expandSection(store, manager, 'shared');

            await fireEvent({
                type: BusDriverEventName.UPDATED_NODES,
                items: [{ uid: 'child-1', parentUid: 'shared-folder' }],
            });

            expect(store.getState().items.get('child-1')?.name).toBe('Updated');
        });

        it('CREATED_NODES – new node in expanded shared folder → add to state', async () => {
            const { store, manager } = createManager();
            // Shared folders need a treeEventScopeId — CREATED_NODES fires only when scopes.size > 0
            store
                .getState()
                .addItem(
                    makeItem({ nodeUid: 'shared-folder', parentUid: SHARED_WITH_ME_ROOT_ID, isSharedWithMe: true })
                );
            mockedGetNodeEntity.mockReturnValue({
                node: { uid: 'new-child', name: 'New Child', type: NodeType.Folder, parentUid: 'shared-folder' } as any,
                errors: new Map(),
            });
            mockedGetDrive.mockReturnValue({ getNode: vi.fn().mockResolvedValue({ ok: true, value: {} }) } as any);
            expandFolderScope(store, manager, 'scope-shared', {
                nodeUid: 'shared-folder',
                parentUid: SHARED_WITH_ME_ROOT_ID,
            });

            await fireEvent({
                type: BusDriverEventName.CREATED_NODES,
                items: [{ uid: 'new-child', parentUid: 'shared-folder' }],
            });

            expect(store.getState().items.get('new-child')).toBeDefined();
        });

        it('DELETED_NODES – node in expanded shared folder → remove from state', async () => {
            const { store, manager } = createManager();
            const sharedFolder = makeItem({
                nodeUid: 'shared-folder',
                parentUid: SHARED_WITH_ME_ROOT_ID,
                isSharedWithMe: true,
            });
            store.getState().addItem(sharedFolder);
            store.getState().addItem(makeItem({ nodeUid: 'child-1', parentUid: 'shared-folder' }));
            expandSection(store, manager, 'shared');

            await fireEvent({ type: BusDriverEventName.DELETED_NODES, uids: ['child-1'] });

            expect(store.getState().items.has('child-1')).toBe(false);
        });

        it('TRASHED_NODES – node in expanded shared folder → remove from state', async () => {
            const { store, manager } = createManager();
            const sharedFolder = makeItem({
                nodeUid: 'shared-folder',
                parentUid: SHARED_WITH_ME_ROOT_ID,
                isSharedWithMe: true,
            });
            store.getState().addItem(sharedFolder);
            store.getState().addItem(makeItem({ nodeUid: 'child-1', parentUid: 'shared-folder' }));
            expandSection(store, manager, 'shared');

            await fireEvent({ type: BusDriverEventName.TRASHED_NODES, uids: ['child-1'] });

            expect(store.getState().items.has('child-1')).toBe(false);
        });
    });

    // Folder scope (shared-with-me expanded nodes) state updates
    describe('folder scope – state updates', () => {
        const ALICE_SCOPE = 'scope-alice';

        it('CREATED_NODES – new node in expanded scoped folder → add to state', async () => {
            const { store, manager } = createManager();
            const parent = makeItem({ nodeUid: 'parent-folder' });
            store.getState().addItem(parent);
            store.getState().setExpanded(parent.treeItemId, true);
            mockedGetNodeEntity.mockReturnValue({
                node: {
                    uid: 'new-folder',
                    name: 'New Folder',
                    type: NodeType.Folder,
                    parentUid: 'parent-folder',
                } as any,
                errors: new Map(),
            });
            mockedGetDrive.mockReturnValue({ getNode: vi.fn().mockResolvedValue({ ok: true, value: {} }) } as any);
            expandFolderScope(store, manager, ALICE_SCOPE, {
                nodeUid: 'alice-root',
                parentUid: SHARED_WITH_ME_ROOT_ID,
            });

            await fireEvent({
                type: BusDriverEventName.CREATED_NODES,
                items: [{ uid: 'new-folder', parentUid: 'parent-folder' }],
            });

            expect(store.getState().items.get('new-folder')).toBeDefined();
        });

        it('DELETED_NODES – node in expanded scoped folder → remove from state', async () => {
            const { store, manager } = createManager();
            store.getState().addItem(makeItem({ nodeUid: 'node-1' }));
            expandFolderScope(store, manager, ALICE_SCOPE, {
                nodeUid: 'alice-root',
                parentUid: SHARED_WITH_ME_ROOT_ID,
            });

            await fireEvent({ type: BusDriverEventName.DELETED_NODES, uids: ['node-1'] });

            expect(store.getState().items.has('node-1')).toBe(false);
        });

        it('TRASHED_NODES – node in expanded scoped folder → remove from state', async () => {
            const { store, manager } = createManager();
            store.getState().addItem(makeItem({ nodeUid: 'node-1' }));
            expandFolderScope(store, manager, ALICE_SCOPE, {
                nodeUid: 'alice-root',
                parentUid: SHARED_WITH_ME_ROOT_ID,
            });

            await fireEvent({ type: BusDriverEventName.TRASHED_NODES, uids: ['node-1'] });

            expect(store.getState().items.has('node-1')).toBe(false);
        });

        it('UPDATED_NODES – node in expanded scoped folder → update state', async () => {
            const { store, manager } = createManager();
            const parent = makeItem({ nodeUid: 'alice-root', parentUid: SHARED_WITH_ME_ROOT_ID });
            store.getState().addItem(parent);
            store.getState().setExpanded(parent.treeItemId, true);
            store.getState().addItem(makeItem({ nodeUid: 'node-1', parentUid: 'alice-root', name: 'Original' }));
            mockedGetNodeEntity.mockReturnValue({
                node: { uid: 'node-1', name: 'Updated', type: NodeType.Folder, parentUid: 'alice-root' } as any,
                errors: new Map(),
            });
            mockedGetDrive.mockReturnValue({ getNode: vi.fn().mockResolvedValue({ ok: true, value: {} }) } as any);
            expandFolderScope(store, manager, ALICE_SCOPE, {
                nodeUid: 'alice-root',
                parentUid: SHARED_WITH_ME_ROOT_ID,
            });

            await fireEvent({
                type: BusDriverEventName.UPDATED_NODES,
                items: [{ uid: 'node-1', parentUid: 'alice-root' }],
            });

            expect(store.getState().items.get('node-1')?.name).toBe('Updated');
        });

        it('UPDATED_NODES – node visible in two expanded contexts → updates the stored entry', async () => {
            // Setup: nodeB has treeEventScopeId and is visible under two paths.
            // The store only holds one entry per nodeUid; whichever treeItemId is current
            // determines whether shouldUpdateNode passes for children.
            const { store, manager } = createManager();

            // nodeB is visible at top-level shared AND as child of a shared parent
            // Store entry reflects its current parentUid context
            const nodeB = makeItem({ nodeUid: 'node-b', parentUid: 'shared-parent', treeEventScopeId: ALICE_SCOPE });
            store.getState().addItem(nodeB);
            store.getState().setExpanded(nodeB.treeItemId, true); // node-b is expanded

            // node-c is a child of node-b
            store.getState().addItem(makeItem({ nodeUid: 'node-c', parentUid: 'node-b', name: 'Original' }));

            mockedGetNodeEntity.mockReturnValue({
                node: { uid: 'node-c', name: 'Updated', type: NodeType.Folder, parentUid: 'node-b' } as any,
                errors: new Map(),
            });
            mockedGetDrive.mockReturnValue({ getNode: vi.fn().mockResolvedValue({ ok: true, value: {} }) } as any);
            expandFolderScope(store, manager, ALICE_SCOPE, { nodeUid: 'node-b', parentUid: 'shared-parent' });

            await fireEvent({
                type: BusDriverEventName.UPDATED_NODES,
                items: [{ uid: 'node-c', parentUid: 'node-b' }],
            });

            expect(store.getState().items.get('node-c')?.name).toBe('Updated');
        });
    });

    // Subscription tracking
    describe('subscription tracking', () => {
        it('bus listener starts at construction; stops at destroy()', () => {
            const { manager } = createManager();
            expect(mockBusDriver.subscribe).toHaveBeenCalledTimes(1);
            const unsubscribe = mockBusDriver.subscribe.mock.results[0]?.value as Mock;

            manager.destroy();
            expect(unsubscribe).toHaveBeenCalledTimes(1);
        });

        it('exactly one bus listener regardless of how many sections are expanded; survives collapse; stops at destroy()', () => {
            const { store, manager } = createManager();
            expect(mockBusDriver.subscribe).toHaveBeenCalledTimes(1);
            const unsubscribe = mockBusDriver.subscribe.mock.results[0]?.value as Mock;

            expandSection(store, manager, 'devices');
            expandSection(store, manager, 'myFiles');
            expect(mockBusDriver.subscribe).toHaveBeenCalledTimes(1); // no extra listener

            collapseSection(store, manager, 'devices');
            expect(unsubscribe).not.toHaveBeenCalled(); // listener kept

            collapseSection(store, manager, 'myFiles');
            expect(unsubscribe).not.toHaveBeenCalled(); // listener kept until destroy

            manager.destroy();
            expect(unsubscribe).toHaveBeenCalledTimes(1);
        });

        it('expand My files → follows My files events once; collapse everything → stops', () => {
            const { store, manager } = createManager();

            expandSection(store, manager, 'myFiles');
            expandSection(store, manager, 'devices');
            expect(mockSubscribeSdkEventsMyUpdates).toHaveBeenCalledTimes(1);
            expect(mockSubscribeSdkEventsMyUpdates).toHaveBeenCalledWith(TEST_CONTEXT);

            collapseSection(store, manager, 'myFiles');
            expect(mockUnsubscribeSdkEventsMyUpdates).not.toHaveBeenCalled(); // devices still expanded

            collapseSection(store, manager, 'devices');
            expect(mockUnsubscribeSdkEventsMyUpdates).toHaveBeenCalledWith(TEST_CONTEXT);
        });

        it('expand a folder of My files → follows My files events', () => {
            const { store, manager } = createManager();

            expandFolderScope(store, manager, 'own-scope', { nodeUid: 'folder', parentUid: 'my-files-root' });

            expect(mockSubscribeSdkEventsMyUpdates).toHaveBeenCalledWith(TEST_CONTEXT);
        });

        it('expand Shared with me and a folder shared with me → nothing is polled', () => {
            const { store, manager } = createManager();

            expandSection(store, manager, 'shared');
            store
                .getState()
                .addItem(makeItem({ nodeUid: 'alice-root', parentUid: SHARED_WITH_ME_ROOT_ID, isSharedWithMe: true }));
            expandFolderScope(store, manager, 'scope-alice', {
                nodeUid: 'alice-root',
                parentUid: SHARED_WITH_ME_ROOT_ID,
            });

            expect(mockSubscribeSdkEventsMyUpdates).not.toHaveBeenCalled();
        });

        it('expand a folder of a tree rooted outside My files → nothing is polled', () => {
            const { store, manager } = createManager();
            manager.setRootedOutsideMyFiles(true);

            expandFolderScope(store, manager, 'scope-alice', { nodeUid: 'alice-folder' });

            expect(mockSubscribeSdkEventsMyUpdates).not.toHaveBeenCalled();
        });

        it('destroy() stops following My files events', () => {
            const { store, manager } = createManager();
            expandSection(store, manager, 'myFiles');

            manager.destroy();

            expect(mockUnsubscribeSdkEventsMyUpdates).toHaveBeenCalledWith(TEST_CONTEXT);
        });

        it('destroy() removes all subscriptions', () => {
            const { store, manager } = createManager();
            expandSection(store, manager, 'shared');
            const unsubscribe = mockBusDriver.subscribe.mock.results[0]?.value as Mock;

            manager.destroy();
            expect(unsubscribe).toHaveBeenCalledTimes(1);
        });
    });
});
