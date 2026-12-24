import { act, renderHook, waitFor } from '@testing-library/react';
import type { Mocked } from 'vitest';

import { handleSdkError, sendErrorReport } from '../../../legacy/errorHandling';
import { getBusDriver } from '../../../modules/busDriver';
import { MemberRole, NodeType, getDrive, useDrive } from '../../../sdk';
import { TreeEventManager } from './events/treeEventManager';
import { DEVICES_ROOT_ID, SHARED_WITH_ME_ROOT_ID, makeTreeItemId } from './helpers';
import { DirectoryTreeRootType } from './types';
import type * as UseDirectoryTreeModule from './useDirectoryTree';

vi.mock('../../../sdk', async () => ({
    ...(await vi.importActual('../../../sdk')),
    useDrive: vi.fn(),
    getDrive: vi.fn(),
}));
const mockedUseDrive = vi.mocked(useDrive);
const mockedGetDrive = vi.mocked(getDrive);

vi.mock('../../../legacy/errorHandling');
const mockedHandleSdkError = vi.mocked(handleSdkError);

vi.mock('../../../legacy/errorHandling');
vi.mocked(sendErrorReport);

vi.mock('../../../modules/busDriver', async () => ({
    ...(await vi.importActual('../../../modules/busDriver')),
    getBusDriver: vi.fn(),
}));

vi.mock('./events/treeEventManager');

const mockedGetBusDriver = vi.mocked(getBusDriver);
const MockTreeEventManager = vi.mocked(TreeEventManager);

const getMockEventManagerInstance = () => MockTreeEventManager.mock.instances[0] as Mocked<TreeEventManager>;

const { directoryTreeFactory } = await vi.importActual<typeof UseDirectoryTreeModule>('./useDirectoryTree');

const TEST_CONTEXT = 'directoryTree-test';

const createDirectoryTreeHookForTest = () => {
    const hook = directoryTreeFactory();
    type DirectoryTreeHook = typeof hook;
    return (options?: Parameters<DirectoryTreeHook>[1]) => hook(TEST_CONTEXT, options);
};

const createMockDevice = (rootFolderUid: string, name: string) => ({
    rootFolderUid,
    name: { ok: true, value: name },
});

const createMockNode = (uid: string, name: string, type: NodeType) => ({
    uid,
    name: { ok: true as const, value: name },
    type,
    directRole: MemberRole.Viewer,
    isShared: false,
    deprecatedShareId: `share-${uid}`,
    membership: {},
    keyAuthor: { ok: true },
    nameAuthor: { ok: true },
});

const createMockIterator = async function* <T>(items: T[]) {
    for (const item of items) {
        yield item;
    }
};

const MY_FILES_ROOT_UID = 'my-files-root-uid';

// Helper function to find a tree item in the array structure
const findTreeItem = (treeRoots: any[], nodeUid: string): any => {
    return treeRoots.find((item) => item.nodeUid === nodeUid);
};

describe('useDirectoryTree', () => {
    const mockGetMyFilesRootFolder = vi.fn();
    const mockIterateDevices = vi.fn();
    const mockSharedWithMeNodes = vi.fn();
    const mockFolderChildren = vi.fn();
    const mockGetNode = vi.fn();

    // The tests mock the listed nodes; the UID listings and iterateNodes are derived from them, like in the SDK.
    const listedNodes = new Map<string, any>();
    async function* toNodeUids(nodes: AsyncIterable<any>) {
        for await (const node of nodes) {
            listedNodes.set(node.uid, node);
            yield node.uid;
        }
    }

    const mockDrive = {
        getMyFilesRootFolder: mockGetMyFilesRootFolder,
        iterateDevices: mockIterateDevices,
        iterateSharedWithMeNodeUids: (...args: unknown[]) => toNodeUids(mockSharedWithMeNodes(...args)),
        iterateFolderChildrenNodeUids: (...args: unknown[]) => toNodeUids(mockFolderChildren(...args)),
        async *iterateNodes(nodeUids: string[]) {
            for (const nodeUid of nodeUids) {
                yield listedNodes.get(nodeUid) ?? { missingUid: nodeUid };
            }
        },
        getNode: mockGetNode,
        // Walks up the parents through getNode, like the SDK, so tests only need to mock getNode.
        async getNodeHierarchy(nodeUid: string) {
            let node = await this.getNode(nodeUid);
            const hierarchy = [node];
            while (node.parentUid) {
                node = await this.getNode(node.parentUid);
                hierarchy.unshift(node);
            }
            return hierarchy;
        },
    };

    const createMyFilesRoot = (uid = MY_FILES_ROOT_UID) => {
        mockGetMyFilesRootFolder.mockResolvedValue({ uid, type: NodeType.Folder, name: { ok: true, value: 'root' } });
    };

    beforeEach(() => {
        vi.clearAllMocks();
        listedNodes.clear();

        mockedUseDrive.mockReturnValue({
            drive: mockDrive,
        } as unknown as ReturnType<typeof useDrive>);
        mockedGetDrive.mockReturnValue(mockDrive as any);

        mockedGetBusDriver.mockReturnValue({
            subscribeSdkEventsMyUpdates: vi.fn(),
            unsubscribeSdkEventsMyUpdates: vi.fn(),
            subscribe: vi.fn().mockReturnValue(vi.fn()),
        } as unknown as ReturnType<typeof getBusDriver>);
    });

    describe('initializeTree', () => {
        it('should initialize tree with My files, Computers, and Shared with me roots', async () => {
            createMyFilesRoot();

            const useDirectoryTreeWithStore = createDirectoryTreeHookForTest();
            const { result } = renderHook(() => useDirectoryTreeWithStore());

            await act(async () => {
                await result.current.initializeTree();
            });

            expect(result.current.treeRoots).toHaveLength(3);

            const myFilesRoot = findTreeItem(result.current.treeRoots, MY_FILES_ROOT_UID);
            expect(myFilesRoot).toMatchObject({
                parentUid: null,
                name: 'My files',
                type: 'files-root',
                expandable: true,
                children: null,
            });

            const devicesRoot = findTreeItem(result.current.treeRoots, DEVICES_ROOT_ID);
            expect(devicesRoot).toMatchObject({
                parentUid: null,
                name: 'Computers',
                type: DirectoryTreeRootType.DevicesRoot,
                expandable: true,
                children: null,
            });

            const sharedRoot = findTreeItem(result.current.treeRoots, SHARED_WITH_ME_ROOT_ID);
            expect(sharedRoot).toMatchObject({
                parentUid: null,
                name: 'Shared with me',
                type: DirectoryTreeRootType.SharesRoot,
                expandable: true,
                children: null,
            });
        });

        it('should hide Shared with me root when hideSharedWithMe is true', async () => {
            createMyFilesRoot();

            const useDirectoryTreeWithStore = createDirectoryTreeHookForTest();
            const { result } = renderHook(() => useDirectoryTreeWithStore({ hideSharedWithMe: true }));

            await act(async () => {
                await result.current.initializeTree();
            });

            expect(result.current.treeRoots).toHaveLength(2);
            expect(findTreeItem(result.current.treeRoots, MY_FILES_ROOT_UID)).toBeDefined();
            expect(findTreeItem(result.current.treeRoots, DEVICES_ROOT_ID)).toBeDefined();
            expect(findTreeItem(result.current.treeRoots, SHARED_WITH_ME_ROOT_ID)).toBeUndefined();
        });

        it('should handle degraded My files root node', async () => {
            mockGetMyFilesRootFolder.mockResolvedValue({
                uid: 'degraded-root-uid',
                type: NodeType.Folder,
                name: { ok: true, value: 'My files' },
            });

            const useDirectoryTreeWithStore = createDirectoryTreeHookForTest();
            const { result } = renderHook(() => useDirectoryTreeWithStore());

            await act(async () => {
                await result.current.initializeTree();
            });

            expect(result.current.treeRoots).toHaveLength(3);
            const degradedRoot = findTreeItem(result.current.treeRoots, 'degraded-root-uid');
            expect(degradedRoot).toMatchObject({
                parentUid: null,
                name: 'My files',
                type: 'files-root',
            });
        });
    });

    describe('loadDevices', () => {
        it('should load devices from drive API', async () => {
            createMyFilesRoot();
            const devices = [createMockDevice('device-1', 'Device 1'), createMockDevice('device-2', 'Device 2')];

            mockIterateDevices.mockReturnValue(createMockIterator(devices));

            const useDirectoryTreeWithStore = createDirectoryTreeHookForTest();
            const { result } = renderHook(() => useDirectoryTreeWithStore());

            await act(async () => {
                await result.current.initializeTree();
                await result.current.toggleExpand(makeTreeItemId(null, DEVICES_ROOT_ID));
            });

            const devicesRoot = findTreeItem(result.current.treeRoots, DEVICES_ROOT_ID);
            expect(devicesRoot.children).not.toBeNull();
            expect(Object.keys(devicesRoot.children)).toHaveLength(2);
            expect(devicesRoot.children['device-1'].name).toBe('Device 1');
            expect(devicesRoot.children['device-2'].name).toBe('Device 2');
        });

        it('should handle devices without valid names gracefully', async () => {
            createMyFilesRoot();
            const mockError = new Error('Device name unavailable');
            const devices = [
                createMockDevice('device-1', 'Device 1'),
                { rootFolderUid: 'device-2', name: { ok: false, error: mockError } },
            ];

            mockIterateDevices.mockReturnValue(createMockIterator(devices));

            const useDirectoryTreeWithStore = createDirectoryTreeHookForTest();
            const { result } = renderHook(() => useDirectoryTreeWithStore());

            await act(async () => {
                await result.current.initializeTree();
                await result.current.toggleExpand(makeTreeItemId(null, DEVICES_ROOT_ID));
            });

            const devicesRoot = findTreeItem(result.current.treeRoots, DEVICES_ROOT_ID);
            expect(devicesRoot.children).not.toBeNull();
            expect(devicesRoot.children['device-1'].name).toBe('Device 1');
            expect(devicesRoot.children['device-2'].name).toBe('⚠️ Undecryptable device');
        });

        it('should handle errors when loading devices', async () => {
            createMyFilesRoot();
            mockIterateDevices.mockImplementation(async function* () {
                throw new Error('Failed to load devices');
            });

            const useDirectoryTreeWithStore = createDirectoryTreeHookForTest();
            const { result } = renderHook(() => useDirectoryTreeWithStore());

            await act(async () => {
                await result.current.initializeTree();
                await result.current.toggleExpand(makeTreeItemId(null, DEVICES_ROOT_ID));
            });

            expect(mockedHandleSdkError).toHaveBeenCalledWith(expect.any(Error), {
                fallbackMessage: 'Failed to load devices',
            });
        });
    });

    describe('loadSharedWithMeRoots', () => {
        it('should load shared items from drive API', async () => {
            createMyFilesRoot();
            const sharedNodes = [
                createMockNode('shared-1', 'Shared Folder 1', NodeType.Folder),
                createMockNode('shared-2', 'Shared Folder 2', NodeType.Folder),
            ];

            mockSharedWithMeNodes.mockReturnValue(createMockIterator(sharedNodes));

            const useDirectoryTreeWithStore = createDirectoryTreeHookForTest();
            const { result } = renderHook(() => useDirectoryTreeWithStore());

            await act(async () => {
                await result.current.initializeTree();
                await result.current.toggleExpand(makeTreeItemId(null, SHARED_WITH_ME_ROOT_ID));
            });

            const sharedRoot = findTreeItem(result.current.treeRoots, SHARED_WITH_ME_ROOT_ID);
            expect(sharedRoot.children).not.toBeNull();
            expect(Object.keys(sharedRoot.children)).toHaveLength(2);
            expect(sharedRoot.children['shared-1'].name).toBe('Shared Folder 1');
            expect(sharedRoot.children['shared-2'].name).toBe('Shared Folder 2');
        });

        it('should filter out non-folder items when onlyFolders option is true', async () => {
            createMyFilesRoot();
            const sharedNodes = [
                createMockNode('shared-1', 'Shared Folder', NodeType.Folder),
                createMockNode('shared-2', 'Shared File', NodeType.File),
            ];

            mockSharedWithMeNodes.mockReturnValue(createMockIterator(sharedNodes));

            const useDirectoryTreeWithStore = createDirectoryTreeHookForTest();
            const { result } = renderHook(() => useDirectoryTreeWithStore({ onlyFolders: true }));

            await act(async () => {
                await result.current.initializeTree();
                await result.current.toggleExpand(makeTreeItemId(null, SHARED_WITH_ME_ROOT_ID));
            });

            const sharedRoot = findTreeItem(result.current.treeRoots, SHARED_WITH_ME_ROOT_ID);
            expect(sharedRoot.children).not.toBeNull();
            expect(Object.keys(sharedRoot.children)).toHaveLength(1);
            expect(sharedRoot.children['shared-1'].type).toBe(NodeType.Folder);
        });

        it('should handle degraded shared nodes gracefully', async () => {
            createMyFilesRoot();
            const sharedNodes = [
                createMockNode('shared-1', 'Shared Folder 1', NodeType.Folder),
                {
                    uid: 'degraded-shared',
                    type: NodeType.Folder,
                    name: { ok: true as const, value: 'Degraded Name' },
                    deprecatedShareId: 'share-degraded',
                    membership: {},
                    keyAuthor: { ok: true },
                    nameAuthor: { ok: true },
                    directRole: MemberRole.Viewer,
                    isShared: false,
                },
            ];

            mockSharedWithMeNodes.mockReturnValue(createMockIterator(sharedNodes));

            const useDirectoryTreeWithStore = createDirectoryTreeHookForTest();
            const { result } = renderHook(() => useDirectoryTreeWithStore());

            await act(async () => {
                await result.current.initializeTree();
                await result.current.toggleExpand(makeTreeItemId(null, SHARED_WITH_ME_ROOT_ID));
            });

            const sharedRoot = findTreeItem(result.current.treeRoots, SHARED_WITH_ME_ROOT_ID);
            expect(sharedRoot.children).not.toBeNull();
            expect(Object.keys(sharedRoot.children)).toHaveLength(2);
            expect(sharedRoot.children['shared-1']).toBeDefined();
            expect(sharedRoot.children['degraded-shared'].name).toBe('Degraded Name');
        });

        it('should set expandable property correctly for folders and files', async () => {
            createMyFilesRoot();
            const sharedNodes = [
                createMockNode('shared-folder', 'Shared Folder', NodeType.Folder),
                createMockNode('shared-file', 'Shared File', NodeType.File),
            ];

            mockSharedWithMeNodes.mockReturnValue(createMockIterator(sharedNodes));

            const useDirectoryTreeWithStore = createDirectoryTreeHookForTest();
            const { result } = renderHook(() => useDirectoryTreeWithStore());

            await act(async () => {
                await result.current.initializeTree();
                await result.current.toggleExpand(makeTreeItemId(null, SHARED_WITH_ME_ROOT_ID));
            });

            const sharedRoot = findTreeItem(result.current.treeRoots, SHARED_WITH_ME_ROOT_ID);
            expect(sharedRoot.children).not.toBeNull();
            expect(sharedRoot.children['shared-folder'].expandable).toBe(true);
            expect(sharedRoot.children['shared-file'].expandable).toBe(false);
        });

        it('should handle errors when loading shared items', async () => {
            createMyFilesRoot();
            mockSharedWithMeNodes.mockImplementation(async function* () {
                throw new Error('Failed to load shared items');
            });

            const useDirectoryTreeWithStore = createDirectoryTreeHookForTest();
            const { result } = renderHook(() => useDirectoryTreeWithStore());

            await act(async () => {
                await result.current.initializeTree();
                await result.current.toggleExpand(makeTreeItemId(null, SHARED_WITH_ME_ROOT_ID));
            });
        });
    });

    describe('toggleExpand', () => {
        it('should collapse an already expanded item', async () => {
            createMyFilesRoot();

            const children = [createMockNode('child-1', 'Child 1', NodeType.Folder)];

            mockFolderChildren.mockReturnValue(createMockIterator(children));

            const useDirectoryTreeWithStore = createDirectoryTreeHookForTest();
            const { result } = renderHook(() => useDirectoryTreeWithStore());

            await act(async () => {
                await result.current.initializeTree();
                await result.current.toggleExpand(makeTreeItemId(null, MY_FILES_ROOT_UID));
            });

            // Check if the item is expanded
            let myFilesRoot = findTreeItem(result.current.treeRoots, MY_FILES_ROOT_UID);
            expect(myFilesRoot.children).not.toBeNull();

            await act(async () => {
                await result.current.toggleExpand(makeTreeItemId(null, MY_FILES_ROOT_UID));
            });

            // Check if the item is collapsed
            myFilesRoot = findTreeItem(result.current.treeRoots, MY_FILES_ROOT_UID);
            expect(myFilesRoot.children).toBeNull();
        });

        it('should throw error when toggling with invalid treeItemId', async () => {
            createMyFilesRoot();

            const useDirectoryTreeWithStore = createDirectoryTreeHookForTest();
            const { result } = renderHook(() => useDirectoryTreeWithStore());

            await act(async () => {
                await result.current.initializeTree();
            });

            await act(async () => {
                // Invalid treeItemId will extract uid - error is caught and reported internally
                await result.current.toggleExpand('some-parent___non-existent-uid');
            });

            expect(mockFolderChildren).not.toHaveBeenCalled();
        });

        it('should expand a collapsed item and load its children', async () => {
            createMyFilesRoot();

            const children = [
                createMockNode('child-1', 'Child 1', NodeType.Folder),
                createMockNode('child-2', 'Child 2', NodeType.File),
            ];

            mockFolderChildren.mockReturnValue(createMockIterator(children));

            const useDirectoryTreeWithStore = createDirectoryTreeHookForTest();
            const { result } = renderHook(() => useDirectoryTreeWithStore());

            await act(async () => {
                await result.current.initializeTree();
                await result.current.toggleExpand(makeTreeItemId(null, MY_FILES_ROOT_UID));
            });

            expect(mockFolderChildren).toHaveBeenCalledWith(MY_FILES_ROOT_UID, undefined, expect.any(Object));

            const myFiles = findTreeItem(result.current.treeRoots, MY_FILES_ROOT_UID);
            expect(myFiles.children).not.toBeNull();
            expect(myFiles.children['child-1']).toBeDefined();
            expect(myFiles.children['child-2']).toBeDefined();
        });

        it('should handle degraded child nodes gracefully', async () => {
            createMyFilesRoot();

            const children = [
                createMockNode('child-1', 'Child 1', NodeType.Folder),
                {
                    uid: 'degraded-child',
                    type: NodeType.File,
                    name: { ok: true as const, value: 'Degraded File' },
                    directRole: MemberRole.Viewer,
                    isShared: false,
                    membership: {},
                    keyAuthor: { ok: true },
                    nameAuthor: { ok: true },
                },
            ];

            mockFolderChildren.mockReturnValue(createMockIterator(children));

            const useDirectoryTreeWithStore = createDirectoryTreeHookForTest();
            const { result } = renderHook(() => useDirectoryTreeWithStore());

            await act(async () => {
                await result.current.initializeTree();
                await result.current.toggleExpand(makeTreeItemId(null, MY_FILES_ROOT_UID));
            });

            const myFiles = findTreeItem(result.current.treeRoots, MY_FILES_ROOT_UID);
            expect(myFiles.children).not.toBeNull();
            expect(myFiles.children['child-1']).toBeDefined();
            expect(myFiles.children['degraded-child'].name).toBe('Degraded File');
        });

        it('should set expandable correctly for child folders and files', async () => {
            createMyFilesRoot();

            const children = [
                createMockNode('child-folder', 'Child Folder', NodeType.Folder),
                createMockNode('child-file', 'Child File', NodeType.File),
            ];

            mockFolderChildren.mockReturnValue(createMockIterator(children));

            const useDirectoryTreeWithStore = createDirectoryTreeHookForTest();
            const { result } = renderHook(() => useDirectoryTreeWithStore());

            await act(async () => {
                await result.current.initializeTree();
                await result.current.toggleExpand(makeTreeItemId(null, MY_FILES_ROOT_UID));
            });

            const myFiles = findTreeItem(result.current.treeRoots, MY_FILES_ROOT_UID);
            expect(myFiles.children).not.toBeNull();
            expect(myFiles.children['child-folder'].expandable).toBe(true);
            expect(myFiles.children['child-file'].expandable).toBe(false);
        });

        it('should handle errors when loading folder children', async () => {
            createMyFilesRoot();

            mockFolderChildren.mockImplementation(async function* () {
                throw new Error('Failed to load children');
            });

            const useDirectoryTreeWithStore = createDirectoryTreeHookForTest();
            const { result } = renderHook(() => useDirectoryTreeWithStore());

            await act(async () => {
                await result.current.initializeTree();
            });

            await act(async () => {
                await result.current.toggleExpand(makeTreeItemId(null, MY_FILES_ROOT_UID));
            });

            expect(mockedHandleSdkError).toHaveBeenCalledWith(expect.any(Error), {
                fallbackMessage: 'Failed to expand folder',
                extra: { uid: MY_FILES_ROOT_UID },
            });

            // Item stays expanded (no collapse on error), but has no children loaded
            const myFilesRoot = findTreeItem(result.current.treeRoots, MY_FILES_ROOT_UID);
            expect(myFilesRoot.children).toEqual({});
        });

        it('should throw error when expanding non-expandable item', async () => {
            createMyFilesRoot();

            const children = [createMockNode('child-file', 'Child File', NodeType.File)];

            mockFolderChildren.mockReturnValue(createMockIterator(children));

            const useDirectoryTreeWithStore = createDirectoryTreeHookForTest();
            const { result } = renderHook(() => useDirectoryTreeWithStore());

            await act(async () => {
                await result.current.initializeTree();
                await result.current.toggleExpand(makeTreeItemId(null, MY_FILES_ROOT_UID));
            });

            await act(async () => {
                await result.current.toggleExpand(makeTreeItemId(MY_FILES_ROOT_UID, 'child-file'));
            });
        });

        it('should abort loading devices list when collapsing', async () => {
            createMyFilesRoot();

            let abortSignalReceived: AbortSignal | undefined;
            mockIterateDevices.mockImplementation(async function* (signal: AbortSignal) {
                abortSignalReceived = signal;
                yield createMockDevice('device-1', 'Device 1');
            });

            const useDirectoryTreeWithStore = createDirectoryTreeHookForTest();
            const { result } = renderHook(() => useDirectoryTreeWithStore());

            await act(async () => {
                await result.current.initializeTree();
                await result.current.toggleExpand(makeTreeItemId(null, DEVICES_ROOT_ID));
            });

            await act(async () => {
                await result.current.toggleExpand(makeTreeItemId(null, DEVICES_ROOT_ID));
            });

            expect(abortSignalReceived?.aborted).toBe(true);
        });

        it('should abort loading shared with me when collapsing', async () => {
            createMyFilesRoot();

            let abortSignalReceived: AbortSignal | undefined;
            mockSharedWithMeNodes.mockImplementation(async function* (signal: AbortSignal) {
                abortSignalReceived = signal;
                yield createMockNode('shared-1', 'Shared 1', NodeType.Folder);
            });

            const useDirectoryTreeWithStore = createDirectoryTreeHookForTest();
            const { result } = renderHook(() => useDirectoryTreeWithStore());

            await act(async () => {
                await result.current.initializeTree();
                await result.current.toggleExpand(makeTreeItemId(null, SHARED_WITH_ME_ROOT_ID));
            });

            await act(async () => {
                await result.current.toggleExpand(makeTreeItemId(null, SHARED_WITH_ME_ROOT_ID));
            });

            expect(abortSignalReceived?.aborted).toBe(true);
        });

        it('should abort loading my files when collapsing', async () => {
            createMyFilesRoot();

            let abortSignalReceived: AbortSignal | undefined;
            mockFolderChildren.mockImplementation(async function* (_uid: string, _options: any, signal: AbortSignal) {
                abortSignalReceived = signal;
                yield createMockNode('child-1', 'Child 1', NodeType.Folder);
            });

            const useDirectoryTreeWithStore = createDirectoryTreeHookForTest();
            const { result } = renderHook(() => useDirectoryTreeWithStore());

            await act(async () => {
                await result.current.initializeTree();
                await result.current.toggleExpand(makeTreeItemId(null, MY_FILES_ROOT_UID));
            });

            await act(async () => {
                await result.current.toggleExpand(makeTreeItemId(null, MY_FILES_ROOT_UID));
            });

            expect(abortSignalReceived?.aborted).toBe(true);
        });

        it.each([
            ['My files', MY_FILES_ROOT_UID],
            ['Computers', DEVICES_ROOT_ID],
            ['Shared with me', SHARED_WITH_ME_ROOT_ID],
        ])('should neither add children nor mark %s as loaded once aborted', async (_, rootUid) => {
            createMyFilesRoot();

            const useDirectoryTreeWithStore = directoryTreeFactory();
            const { result, unmount } = renderHook(() => useDirectoryTreeWithStore(TEST_CONTEXT));

            // One child, both as a node and as a device, then the tree closes before the first batch is written.
            const listThenClose = async function* () {
                yield { ...createMockNode('child-1', 'Child 1', NodeType.Folder), rootFolderUid: 'child-1' };
                unmount();
            };
            mockFolderChildren.mockImplementation(listThenClose);
            mockIterateDevices.mockImplementation(listThenClose);
            mockSharedWithMeNodes.mockImplementation(listThenClose);

            await act(async () => {
                await result.current.initializeTree();
                await result.current.toggleExpand(makeTreeItemId(null, rootUid));
            });

            const { items } = useDirectoryTreeWithStore.getStore().getState();
            expect(items.has('child-1')).toBe(false);
            expect(items.get(rootUid)?.hasLoadedChildren).toBeUndefined();
        });

        it('should track separate abort controllers for each expanded branch', async () => {
            createMyFilesRoot();

            const abortSignals = new Map<string, AbortSignal>();

            // Setup devices iterator to track its abort signal
            mockIterateDevices.mockImplementation(async function* (signal: AbortSignal) {
                abortSignals.set('devices', signal);
                yield createMockDevice('device-1', 'Device 1');
            });

            // Setup shared nodes iterator to track its abort signal
            mockSharedWithMeNodes.mockImplementation(async function* (signal: AbortSignal) {
                abortSignals.set('shared', signal);
                yield createMockNode('shared-1', 'Shared 1', NodeType.Folder);
            });

            // Setup folder children iterator to track its abort signal
            mockFolderChildren.mockImplementation(async function* (_uid: string, _options: any, signal: AbortSignal) {
                abortSignals.set('myfiles', signal);
                yield createMockNode('child-1', 'Child 1', NodeType.Folder);
            });

            const useDirectoryTreeWithStore = createDirectoryTreeHookForTest();
            const { result } = renderHook(() => useDirectoryTreeWithStore());

            await act(async () => {
                await result.current.initializeTree();
            });

            // Expand devices - should create its own abort controller
            await act(async () => {
                await result.current.toggleExpand(makeTreeItemId(null, DEVICES_ROOT_ID));
            });

            expect(abortSignals.get('devices')).toBeDefined();
            const devicesSignal = abortSignals.get('devices');

            // Expand shared with me - should create a separate abort controller
            await act(async () => {
                await result.current.toggleExpand(makeTreeItemId(null, SHARED_WITH_ME_ROOT_ID));
            });

            expect(abortSignals.get('shared')).toBeDefined();
            const sharedSignal = abortSignals.get('shared');

            // Expand my files - should create yet another abort controller
            await act(async () => {
                await result.current.toggleExpand(makeTreeItemId(null, MY_FILES_ROOT_UID));
            });

            expect(abortSignals.get('myfiles')).toBeDefined();
            const myFilesSignal = abortSignals.get('myfiles');

            // All should have their own independent signals
            expect(devicesSignal).not.toBe(sharedSignal);
            expect(devicesSignal).not.toBe(myFilesSignal);
            expect(sharedSignal).not.toBe(myFilesSignal);

            // Collapse only devices - should only abort devices
            await act(async () => {
                await result.current.toggleExpand(makeTreeItemId(null, DEVICES_ROOT_ID));
            });

            expect(devicesSignal?.aborted).toBe(true);
            expect(sharedSignal?.aborted).toBe(false);
            expect(myFilesSignal?.aborted).toBe(false);
        });
    });

    describe('event subscriptions', () => {
        it('should follow events of a tree started from a node', async () => {
            const ROOT_FOLDER_UID = 'root-folder-uid';
            mockGetMyFilesRootFolder.mockResolvedValue({
                uid: MY_FILES_ROOT_UID,
                type: NodeType.Folder,
                name: { ok: true, value: 'root' },
                treeEventScopeId: 'my-files-scope',
            });
            mockGetNode.mockResolvedValue({
                ...createMockNode(ROOT_FOLDER_UID, 'Root folder', NodeType.Folder),
                treeEventScopeId: 'my-files-scope',
            });
            mockFolderChildren.mockReturnValueOnce(
                createMockIterator([createMockNode('child-1', 'Child 1', NodeType.Folder)])
            );

            const useDirectoryTreeWithStore = createDirectoryTreeHookForTest();
            const { result } = renderHook(() =>
                useDirectoryTreeWithStore({
                    treeRootsStrategy: { type: 'FROM_NODE', rootNodeUid: ROOT_FOLDER_UID },
                })
            );
            await act(async () => {
                await result.current.initializeTree();
            });
            await waitFor(() =>
                expect(findTreeItem(result.current.treeRoots, ROOT_FOLDER_UID).children['child-1']).toBeDefined()
            );

            expect(getMockEventManagerInstance().syncSubscriptions).toHaveBeenCalled();
            expect(getMockEventManagerInstance().setRootedOutsideMyFiles).toHaveBeenCalledWith(false);
        });

        it('should not follow My files events for a tree started from a folder shared with the user', async () => {
            const ROOT_FOLDER_UID = 'shared-folder-uid';
            mockGetMyFilesRootFolder.mockResolvedValue({
                uid: MY_FILES_ROOT_UID,
                type: NodeType.Folder,
                name: { ok: true, value: 'root' },
                treeEventScopeId: 'my-files-scope',
            });
            mockGetNode.mockResolvedValue({
                ...createMockNode(ROOT_FOLDER_UID, 'Shared folder', NodeType.Folder),
                treeEventScopeId: 'shared-scope',
            });
            mockFolderChildren.mockReturnValueOnce(createMockIterator([]));

            const useDirectoryTreeWithStore = createDirectoryTreeHookForTest();
            const { result } = renderHook(() =>
                useDirectoryTreeWithStore({
                    treeRootsStrategy: { type: 'FROM_NODE', rootNodeUid: ROOT_FOLDER_UID },
                })
            );
            await act(async () => {
                await result.current.initializeTree();
            });

            const eventManager = getMockEventManagerInstance();
            expect(eventManager.setRootedOutsideMyFiles).toHaveBeenCalledWith(true);
            expect(eventManager.setRootedOutsideMyFiles.mock.invocationCallOrder[0]).toBeLessThan(
                eventManager.syncSubscriptions.mock.invocationCallOrder[0]
            );
        });
    });

    describe('get', () => {
        it('should return item by uid', async () => {
            createMyFilesRoot();

            const children = [createMockNode('child-1', 'Child 1', NodeType.Folder)];

            mockFolderChildren.mockReturnValue(createMockIterator(children));

            const useDirectoryTreeWithStore = createDirectoryTreeHookForTest();
            const { result } = renderHook(() => useDirectoryTreeWithStore());

            await act(async () => {
                await result.current.initializeTree();
                await result.current.toggleExpand(makeTreeItemId(null, MY_FILES_ROOT_UID));
            });

            const item = result.current.get('child-1');

            expect(item?.nodeUid).toBe('child-1');
            expect(item?.name).toBe('Child 1');
        });

        it('should return undefined for non-existent uid', async () => {
            createMyFilesRoot();

            const useDirectoryTreeWithStore = createDirectoryTreeHookForTest();
            const { result } = renderHook(() => useDirectoryTreeWithStore());

            await act(async () => {
                await result.current.initializeTree();
            });

            const item = result.current.get('non-existent-uid');

            expect(item).toBeUndefined();
        });
    });

    describe('tree structure', () => {
        it('should have correct tree structure with nested children', async () => {
            createMyFilesRoot();

            const children = [
                createMockNode('child-1', 'Child 1', NodeType.Folder),
                createMockNode('child-2', 'Child 2', NodeType.File),
            ];

            mockFolderChildren.mockReturnValue(createMockIterator(children));

            const useDirectoryTreeWithStore = createDirectoryTreeHookForTest();
            const { result } = renderHook(() => useDirectoryTreeWithStore());

            await act(async () => {
                await result.current.initializeTree();
            });

            // Tree should have 3 root items
            expect(result.current.treeRoots).toHaveLength(3);
            let myFilesRoot = findTreeItem(result.current.treeRoots, MY_FILES_ROOT_UID);
            expect(myFilesRoot).toBeDefined();
            expect(myFilesRoot.children).toBeNull(); // Not expanded

            await act(async () => {
                await result.current.toggleExpand(makeTreeItemId(null, MY_FILES_ROOT_UID));
            });

            // After expanding, children should be an object
            myFilesRoot = findTreeItem(result.current.treeRoots, MY_FILES_ROOT_UID);
            expect(myFilesRoot.children).not.toBeNull();
            expect(Object.keys(myFilesRoot.children)).toHaveLength(2);
            expect(myFilesRoot.children['child-1']).toMatchObject({
                nodeUid: 'child-1',
                name: 'Child 1',
                type: NodeType.Folder,
                children: null, // Not expanded
            });
            expect(myFilesRoot.children['child-2']).toMatchObject({
                nodeUid: 'child-2',
                name: 'Child 2',
                type: NodeType.File,
                children: null, // Files are not expandable
            });
        });

        it('should return empty children object for expanded folder with no children', async () => {
            createMyFilesRoot();

            mockFolderChildren.mockReturnValue(createMockIterator([]));

            const useDirectoryTreeWithStore = createDirectoryTreeHookForTest();
            const { result } = renderHook(() => useDirectoryTreeWithStore());

            await act(async () => {
                await result.current.initializeTree();
                await result.current.toggleExpand(makeTreeItemId(null, MY_FILES_ROOT_UID));
            });

            // Expanded with no children should be {}
            const myFilesRoot = findTreeItem(result.current.treeRoots, MY_FILES_ROOT_UID);
            expect(myFilesRoot.children).toEqual({});
        });
    });

    describe('permission handling', () => {
        it('should determine Admin role immediately when node has Admin role', async () => {
            createMyFilesRoot();

            const sharedNodes = [
                {
                    ...createMockNode('admin-node', 'Admin Folder', NodeType.Folder),
                    directRole: MemberRole.Admin,
                    parentUid: null,
                },
            ];

            mockSharedWithMeNodes.mockReturnValue(createMockIterator(sharedNodes));

            const useDirectoryTreeWithStore = createDirectoryTreeHookForTest();
            const { result } = renderHook(() => useDirectoryTreeWithStore({ loadPermissions: true }));

            await act(async () => {
                await result.current.initializeTree();
                await result.current.toggleExpand(makeTreeItemId(null, SHARED_WITH_ME_ROOT_ID));
            });

            const sharedRoot = findTreeItem(result.current.treeRoots, SHARED_WITH_ME_ROOT_ID);
            expect(Object.keys(sharedRoot.children)).toHaveLength(1);
            expect(sharedRoot.children['admin-node'].highestEffectiveRole).toBe(MemberRole.Admin);
        });

        it('should traverse parent chain to find highest effective role', async () => {
            createMyFilesRoot();

            // Child with Viewer role, parent with Editor role
            const sharedNodes = [
                {
                    ...createMockNode('child-viewer', 'Child Viewer', NodeType.Folder),
                    directRole: MemberRole.Viewer,
                    parentUid: 'parent-editor',
                },
            ];

            mockSharedWithMeNodes.mockReturnValue(createMockIterator(sharedNodes));
            mockGetNode.mockResolvedValue({ uid: 'parent-editor', directRole: MemberRole.Editor, parentUid: null });

            const useDirectoryTreeWithStore = createDirectoryTreeHookForTest();
            const { result } = renderHook(() => useDirectoryTreeWithStore({ loadPermissions: true }));

            await act(async () => {
                await result.current.initializeTree();
                await result.current.toggleExpand(makeTreeItemId(null, SHARED_WITH_ME_ROOT_ID));
            });

            const sharedRoot = findTreeItem(result.current.treeRoots, SHARED_WITH_ME_ROOT_ID);
            expect(Object.keys(sharedRoot.children)).toHaveLength(1);
            expect(sharedRoot.children['child-viewer'].highestEffectiveRole).toBe(MemberRole.Editor);
        });

        it('should traverse multiple parent levels to find highest role', async () => {
            createMyFilesRoot();

            const sharedNodes = [
                {
                    ...createMockNode('child', 'Child', NodeType.Folder),
                    directRole: MemberRole.Viewer,
                    parentUid: 'parent',
                },
            ];

            mockSharedWithMeNodes.mockReturnValue(createMockIterator(sharedNodes));
            mockGetNode
                .mockResolvedValueOnce({ uid: 'parent', directRole: MemberRole.Viewer, parentUid: 'grandparent' })
                .mockResolvedValueOnce({ uid: 'grandparent', directRole: MemberRole.Editor, parentUid: null });

            const useDirectoryTreeWithStore = createDirectoryTreeHookForTest();
            const { result } = renderHook(() => useDirectoryTreeWithStore({ loadPermissions: true }));

            await act(async () => {
                await result.current.initializeTree();
                await result.current.toggleExpand(makeTreeItemId(null, SHARED_WITH_ME_ROOT_ID));
            });

            const sharedRoot = findTreeItem(result.current.treeRoots, SHARED_WITH_ME_ROOT_ID);
            expect(sharedRoot.children).not.toBeNull();
            expect(Object.keys(sharedRoot.children)).toHaveLength(1);
            expect(sharedRoot.children.child.highestEffectiveRole).toBe(MemberRole.Editor);
        });

        it('should return more permissive role when comparing Editor and Viewer', async () => {
            createMyFilesRoot();

            const sharedNodes = [
                {
                    ...createMockNode('editor-child', 'Editor Child', NodeType.Folder),
                    directRole: MemberRole.Editor,
                    parentUid: 'viewer-parent',
                },
            ];

            mockSharedWithMeNodes.mockReturnValue(createMockIterator(sharedNodes));
            mockGetNode.mockResolvedValue({ uid: 'viewer-parent', directRole: MemberRole.Viewer, parentUid: null });

            const useDirectoryTreeWithStore = createDirectoryTreeHookForTest();
            const { result } = renderHook(() => useDirectoryTreeWithStore({ loadPermissions: true }));

            await act(async () => {
                await result.current.initializeTree();
                await result.current.toggleExpand(makeTreeItemId(null, SHARED_WITH_ME_ROOT_ID));
            });

            const sharedRoot = findTreeItem(result.current.treeRoots, SHARED_WITH_ME_ROOT_ID);
            expect(sharedRoot.children['editor-child'].highestEffectiveRole).toBe(MemberRole.Editor);
        });

        it('should handle degraded parent node during permission check', async () => {
            createMyFilesRoot();

            const sharedNodes = [
                {
                    ...createMockNode('child-viewer', 'Child Viewer', NodeType.Folder),
                    directRole: MemberRole.Viewer,
                    parentUid: 'degraded-parent',
                },
            ];

            mockSharedWithMeNodes.mockReturnValue(createMockIterator(sharedNodes));
            mockGetNode.mockResolvedValue({ uid: 'degraded-parent', directRole: MemberRole.Editor, parentUid: null });

            const useDirectoryTreeWithStore = createDirectoryTreeHookForTest();
            const { result } = renderHook(() => useDirectoryTreeWithStore({ loadPermissions: true }));

            await act(async () => {
                await result.current.initializeTree();
                await result.current.toggleExpand(makeTreeItemId(null, SHARED_WITH_ME_ROOT_ID));
            });

            const sharedRoot = findTreeItem(result.current.treeRoots, SHARED_WITH_ME_ROOT_ID);
            expect(Object.keys(sharedRoot.children)).toHaveLength(1);
            expect(sharedRoot.children['child-viewer'].highestEffectiveRole).toBe(MemberRole.Editor);
        });
    });

    describe('tree with shares', () => {
        it('should show deeply nested shared folder twice with non-shared folder in between', async () => {
            createMyFilesRoot();

            // Structure: shared-parent/middle-non-shared/leaf-shared
            const localMockGetNode = vi.fn().mockImplementation((uid) => {
                if (uid === 'middle-non-shared') {
                    return Promise.resolve({
                        uid: 'middle-non-shared',
                        directRole: MemberRole.Editor,
                        parentUid: 'shared-parent',
                    });
                }
                if (uid === 'shared-parent') {
                    return Promise.resolve({ uid: 'shared-parent', directRole: MemberRole.Editor, parentUid: null });
                }
            });
            mockDrive.getNode = localMockGetNode;

            mockSharedWithMeNodes.mockReturnValue(
                createMockIterator([
                    createMockNode('shared-parent', 'Shared Parent', NodeType.Folder),
                    {
                        ...createMockNode('leaf-shared', 'Leaf Shared', NodeType.Folder),
                        directRole: MemberRole.Viewer,
                        parentUid: 'middle-non-shared',
                    },
                ])
            );

            const useDirectoryTreeWithStore = createDirectoryTreeHookForTest();
            const { result } = renderHook(() => useDirectoryTreeWithStore({ loadPermissions: true }));

            await act(async () => {
                await result.current.initializeTree();
                await result.current.toggleExpand(makeTreeItemId(null, SHARED_WITH_ME_ROOT_ID));
            });

            // Leaf appears at root level
            let sharedRoot = findTreeItem(result.current.treeRoots, SHARED_WITH_ME_ROOT_ID);
            expect(sharedRoot.children['leaf-shared']).toBeDefined();
            expect(sharedRoot.children['leaf-shared'].highestEffectiveRole).toBe(MemberRole.Editor);

            // Expand parent shows middle folder (not shared)
            mockFolderChildren.mockReturnValue(
                createMockIterator([createMockNode('middle-non-shared', 'Middle Non-Shared', NodeType.Folder)])
            );
            await act(async () => {
                await result.current.toggleExpand(makeTreeItemId(SHARED_WITH_ME_ROOT_ID, 'shared-parent'));
            });

            sharedRoot = findTreeItem(result.current.treeRoots, SHARED_WITH_ME_ROOT_ID);
            let sharedParent = sharedRoot.children['shared-parent'];
            expect(sharedParent.children['middle-non-shared']).toMatchObject({
                nodeUid: 'middle-non-shared',
                isSharedWithMe: false,
            });

            // Expand middle shows leaf again
            mockFolderChildren.mockReturnValue(
                createMockIterator([
                    { ...createMockNode('leaf-shared', 'Leaf Shared', NodeType.Folder), isShared: true },
                ])
            );
            await act(async () => {
                await result.current.toggleExpand(makeTreeItemId('shared-parent', 'middle-non-shared'));
            });

            // Get fresh reference after expansion
            sharedRoot = findTreeItem(result.current.treeRoots, SHARED_WITH_ME_ROOT_ID);
            sharedParent = sharedRoot.children['shared-parent'];
            const middleNonShared = sharedParent.children['middle-non-shared'];
            expect(middleNonShared.children['leaf-shared']).toMatchObject({
                nodeUid: 'leaf-shared',
                isSharedWithMe: true,
            });
        });

        it('should not include non-shared items in shared-with-me-root children', async () => {
            createMyFilesRoot();

            const sharedNodes = [createMockNode('shared-1', 'Shared Folder 1', NodeType.Folder)];
            const myFilesChildren = [createMockNode('my-file', 'My File', NodeType.File)];

            mockSharedWithMeNodes.mockReturnValue(createMockIterator(sharedNodes));
            mockFolderChildren.mockReturnValue(createMockIterator(myFilesChildren));

            const useDirectoryTreeWithStore = createDirectoryTreeHookForTest();
            const { result } = renderHook(() => useDirectoryTreeWithStore());

            await act(async () => {
                await result.current.initializeTree();
                await result.current.toggleExpand(makeTreeItemId(null, SHARED_WITH_ME_ROOT_ID));
                await result.current.toggleExpand(makeTreeItemId(null, MY_FILES_ROOT_UID));
            });

            // Shared with me should only return shared items
            const sharedRoot = findTreeItem(result.current.treeRoots, SHARED_WITH_ME_ROOT_ID);
            expect(Object.keys(sharedRoot.children)).toHaveLength(1);
            expect(sharedRoot.children['shared-1'].isSharedWithMe).toBe(true);

            // My files should return non-shared items
            const myFilesRoot = findTreeItem(result.current.treeRoots, MY_FILES_ROOT_UID);
            expect(Object.keys(myFilesRoot.children)).toHaveLength(1);
            expect(myFilesRoot.children['my-file'].isSharedWithMe).toBe(false);
        });
    });

    describe('directoryTreeFactory', () => {
        it('should create isolated store instances for each factory call', () => {
            const factory1 = createDirectoryTreeHookForTest();
            const factory2 = createDirectoryTreeHookForTest();

            expect(factory1).not.toBe(factory2);
        });

        it('should maintain separate state for different instances', async () => {
            createMyFilesRoot('root-1');

            const useDirectoryTreeWithStore1 = createDirectoryTreeHookForTest();
            const useDirectoryTreeWithStore2 = createDirectoryTreeHookForTest();

            const { result: result1 } = renderHook(() => useDirectoryTreeWithStore1());
            const { result: result2 } = renderHook(() => useDirectoryTreeWithStore2());

            await act(async () => {
                await result1.current.initializeTree();
            });

            expect(result1.current.treeRoots).toHaveLength(3);
            expect(result2.current.treeRoots).toHaveLength(0);
        });
    });

    describe('event manager registration', () => {
        const SCOPE_ID = 'scope-123';

        const createSharedFolderNode = (uid: string, name: string) => ({
            ...createMockNode(uid, name, NodeType.Folder),
            treeEventScopeId: SCOPE_ID,
        });

        it('should resync subscriptions when MyFiles root is expanded and collapsed', async () => {
            createMyFilesRoot();
            mockFolderChildren.mockReturnValue(createMockIterator([]));

            const useDirectoryTreeWithStore = createDirectoryTreeHookForTest();
            const { result } = renderHook(() => useDirectoryTreeWithStore());

            await act(async () => {
                await result.current.initializeTree();
            });

            const mockInstance = getMockEventManagerInstance();
            expect(MockTreeEventManager).toHaveBeenCalledWith(expect.anything(), TEST_CONTEXT, undefined);

            mockInstance.syncSubscriptions.mockClear();
            await act(async () => {
                await result.current.toggleExpand(makeTreeItemId(null, MY_FILES_ROOT_UID));
            });
            expect(mockInstance.syncSubscriptions).toHaveBeenCalled();

            mockInstance.syncSubscriptions.mockClear();
            await act(async () => {
                await result.current.toggleExpand(makeTreeItemId(null, MY_FILES_ROOT_UID));
            });
            expect(mockInstance.syncSubscriptions).toHaveBeenCalled();
        });

        it('should forward onlyFolders to the event manager', async () => {
            createMyFilesRoot();

            const useDirectoryTreeWithStore = createDirectoryTreeHookForTest();
            renderHook(() => useDirectoryTreeWithStore({ onlyFolders: true }));

            expect(MockTreeEventManager).toHaveBeenCalledWith(expect.anything(), TEST_CONTEXT, true);
        });

        it('should resync subscriptions when Devices root is expanded and collapsed', async () => {
            createMyFilesRoot();
            mockIterateDevices.mockReturnValue(createMockIterator([]));

            const useDirectoryTreeWithStore = createDirectoryTreeHookForTest();
            const { result } = renderHook(() => useDirectoryTreeWithStore());

            await act(async () => {
                await result.current.initializeTree();
            });

            const mockInstance = getMockEventManagerInstance();
            mockInstance.syncSubscriptions.mockClear();
            await act(async () => {
                await result.current.toggleExpand(makeTreeItemId(null, DEVICES_ROOT_ID));
            });
            expect(mockInstance.syncSubscriptions).toHaveBeenCalled();

            mockInstance.syncSubscriptions.mockClear();
            await act(async () => {
                await result.current.toggleExpand(makeTreeItemId(null, DEVICES_ROOT_ID));
            });
            expect(mockInstance.syncSubscriptions).toHaveBeenCalled();
        });

        it('should resync subscriptions when Shared root is expanded and collapsed', async () => {
            createMyFilesRoot();
            mockSharedWithMeNodes.mockReturnValue(createMockIterator([]));

            const useDirectoryTreeWithStore = createDirectoryTreeHookForTest();
            const { result } = renderHook(() => useDirectoryTreeWithStore());

            await act(async () => {
                await result.current.initializeTree();
            });

            const mockInstance = getMockEventManagerInstance();
            mockInstance.syncSubscriptions.mockClear();
            await act(async () => {
                await result.current.toggleExpand(makeTreeItemId(null, SHARED_WITH_ME_ROOT_ID));
            });
            expect(mockInstance.syncSubscriptions).toHaveBeenCalled();

            mockInstance.syncSubscriptions.mockClear();
            await act(async () => {
                await result.current.toggleExpand(makeTreeItemId(null, SHARED_WITH_ME_ROOT_ID));
            });
            expect(mockInstance.syncSubscriptions).toHaveBeenCalled();
        });

        it('should resync subscriptions when a shared folder with a scope toggles', async () => {
            createMyFilesRoot();
            mockSharedWithMeNodes.mockReturnValue(
                createMockIterator([createSharedFolderNode('shared-folder', 'Shared Folder')])
            );
            mockFolderChildren.mockReturnValue(createMockIterator([]));

            const useDirectoryTreeWithStore = createDirectoryTreeHookForTest();
            const { result } = renderHook(() => useDirectoryTreeWithStore());

            await act(async () => {
                await result.current.initializeTree();
                await result.current.toggleExpand(makeTreeItemId(null, SHARED_WITH_ME_ROOT_ID));
            });

            const mockInstance = getMockEventManagerInstance();
            mockInstance.syncSubscriptions.mockClear();
            await act(async () => {
                await result.current.toggleExpand(makeTreeItemId(SHARED_WITH_ME_ROOT_ID, 'shared-folder'));
            });
            expect(mockInstance.syncSubscriptions).toHaveBeenCalled();

            mockInstance.syncSubscriptions.mockClear();
            await act(async () => {
                await result.current.toggleExpand(makeTreeItemId(SHARED_WITH_ME_ROOT_ID, 'shared-folder'));
            });
            expect(mockInstance.syncSubscriptions).toHaveBeenCalled();
        });

        it('should unregister all event subscriptions on unmount', async () => {
            createMyFilesRoot();
            mockFolderChildren.mockReturnValue(createMockIterator([]));
            mockIterateDevices.mockReturnValue(createMockIterator([]));
            mockSharedWithMeNodes.mockReturnValue(createMockIterator([]));

            const useDirectoryTreeWithStore = createDirectoryTreeHookForTest();
            const { result, unmount } = renderHook(() => useDirectoryTreeWithStore());

            await act(async () => {
                await result.current.initializeTree();
                await result.current.toggleExpand(makeTreeItemId(null, MY_FILES_ROOT_UID));
                await result.current.toggleExpand(makeTreeItemId(null, DEVICES_ROOT_ID));
                await result.current.toggleExpand(makeTreeItemId(null, SHARED_WITH_ME_ROOT_ID));
            });

            const mockInstance = getMockEventManagerInstance();
            unmount();

            expect(mockInstance.destroy).toHaveBeenCalled();
        });
    });

    describe('cleanup on unmount', () => {
        it('should abort all loading branches when component unmounts', async () => {
            createMyFilesRoot();

            const abortSignals = new Map<string, AbortSignal>();
            let devicesYielded = 0;
            let sharedYielded = 0;
            let myFilesYielded = 0;

            // Simulate long-running jobs for devices
            mockIterateDevices.mockImplementation(async function* (signal: AbortSignal) {
                abortSignals.set('devices', signal);
                for (let i = 1; i <= 10; i++) {
                    if (signal.aborted) {
                        throw new Error('Aborted');
                    }

                    await new Promise((resolve, reject) => {
                        const timeout = setTimeout(resolve, 100);
                        signal.addEventListener('abort', () => {
                            clearTimeout(timeout);
                            reject(new Error('Aborted'));
                        });
                    });

                    devicesYielded++;
                    yield createMockDevice(`device-${i}`, `Device ${i}`);
                }
            });

            // Simulate long-running jobs for shared with me
            mockSharedWithMeNodes.mockImplementation(async function* (signal: AbortSignal) {
                abortSignals.set('shared', signal);
                for (let i = 1; i <= 10; i++) {
                    if (signal.aborted) {
                        throw new Error('Aborted');
                    }

                    await new Promise((resolve, reject) => {
                        const timeout = setTimeout(resolve, 100);
                        signal.addEventListener('abort', () => {
                            clearTimeout(timeout);
                            reject(new Error('Aborted'));
                        });
                    });

                    sharedYielded++;
                    yield createMockNode(`shared-${i}`, `Shared ${i}`, NodeType.Folder);
                }
            });

            // Simulate long-running jobs for folder children
            mockFolderChildren.mockImplementation(async function* (_uid: string, _options: any, signal: AbortSignal) {
                abortSignals.set('myfiles', signal);
                for (let i = 1; i <= 10; i++) {
                    if (signal.aborted) {
                        throw new Error('Aborted');
                    }

                    await new Promise((resolve, reject) => {
                        const timeout = setTimeout(resolve, 100);
                        signal.addEventListener('abort', () => {
                            clearTimeout(timeout);
                            reject(new Error('Aborted'));
                        });
                    });

                    myFilesYielded++;
                    yield createMockNode(`child-${i}`, `Child ${i}`, NodeType.Folder);
                }
            });

            const useDirectoryTreeWithStore = createDirectoryTreeHookForTest();
            const { result, unmount } = renderHook(() => useDirectoryTreeWithStore());

            await act(async () => {
                await result.current.initializeTree();
            });

            // Start expanding multiple branches without awaiting
            let devicesPromise: Promise<void> = Promise.resolve();
            let sharedPromise: Promise<void> = Promise.resolve();
            let myFilesPromise: Promise<void> = Promise.resolve();
            await act(async () => {
                devicesPromise = result.current.toggleExpand(makeTreeItemId(null, DEVICES_ROOT_ID));
                sharedPromise = result.current.toggleExpand(makeTreeItemId(null, SHARED_WITH_ME_ROOT_ID));
                myFilesPromise = result.current.toggleExpand(makeTreeItemId(null, MY_FILES_ROOT_UID));
                await new Promise((resolve) => setTimeout(resolve, 150));
            });

            // Unmount should abort all loading operations
            unmount();

            // All promises resolve - errors are caught and reported internally
            await devicesPromise;
            await sharedPromise;
            await myFilesPromise;

            // Verify all abort signals were aborted
            expect(abortSignals.get('devices')?.aborted).toBe(true);
            expect(abortSignals.get('shared')?.aborted).toBe(true);
            expect(abortSignals.get('myfiles')?.aborted).toBe(true);

            // Verify not all items were processed (operations were interrupted)
            expect(devicesYielded).toBeGreaterThan(0);
            expect(devicesYielded).toBeLessThan(10);
            expect(sharedYielded).toBeGreaterThan(0);
            expect(sharedYielded).toBeLessThan(10);
            expect(myFilesYielded).toBeGreaterThan(0);
            expect(myFilesYielded).toBeLessThan(10);
        });
    });
});
