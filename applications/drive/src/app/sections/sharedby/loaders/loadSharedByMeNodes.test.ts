import { handleSdkError } from '@proton/drive/legacy/errorHandling';
import { getNodeEntity } from '@proton/drive/legacy/sdkUtils/getNodeEntity';
import { getFormattedNodeLocationUsingHierarchy } from '@proton/drive/modules/nodes';
import { dateComparator, SortField } from '@proton/drive/modules/sorting';
import { MemberRole, NodeType, getDrive, getDriveForPhotos } from '@proton/drive/sdk';
import { SORT_DIRECTION } from '@proton/shared/lib/constants';

import { getSignatureIssues } from '../../../utils/sdk/getSignatureIssues';
import { getRootNode } from '../../../utils/sdk/mapNodeToLegacyItem';
import { useSharedByMeStore } from '../useSharedByMe.store';
import { loadSharedByMeNodes } from './loadSharedByMeNodes';

vi.mock('@proton/drive/sdk');
vi.mock('@proton/drive/legacy/errorHandling');
vi.mock('@proton/drive/legacy/sdkUtils/getNodeEntity');
vi.mock('../../../utils/sdk/getSignatureIssues');
vi.mock('../../../utils/sdk/mapNodeToLegacyItem');
vi.mock('@proton/drive/modules/metrics', () => ({
    driveMetrics: {
        drivePerformance: { startDataLoad: vi.fn(() => ({ onItemsLoadedToState: vi.fn(), onFinished: vi.fn() })) },
    },
}));
vi.mock('@proton/drive/modules/nodes', async () => ({
    ...(await vi.importActual('@proton/drive/modules/nodes')),
    getFormattedNodeLocation: vi.fn().mockResolvedValue('/location'),
    getFormattedNodeLocationUsingHierarchy: vi.fn().mockResolvedValue('/location'),
}));

const mockHandleSdkErrorHandler = vi.mocked(handleSdkError);
const mockGetDrive = vi.mocked(getDrive);
const mockGetDriveForPhotos = vi.mocked(getDriveForPhotos);
const mockGetNodeEntity = vi.mocked(getNodeEntity);
const mockGetSignatureIssues = vi.mocked(getSignatureIssues);
const mockGetRootNode = vi.mocked(getRootNode);
const getState = useSharedByMeStore.getState;
const storeUids = () => [...getState().sharedByMeItems.keys()];
const sharedItem = (nodeUid: string) => ({ nodeUid, name: nodeUid, type: NodeType.File }) as any;

const mockDrive = {
    iterateSharedNodeUids: vi.fn(),
    getSharingInfo: vi.fn(),
    getNode: vi.fn(),
    iterateNodes: vi.fn(),
};

const createMockNode = (overrides = {}) =>
    ({
        uid: 'node-uid-123',
        name: 'Test File.pdf',
        type: NodeType.File,
        mediaType: 'application/pdf',
        deprecatedShareId: 'share-123',
        parentUid: 'parent-uid',
        activeRevision: {
            uid: 'revision-uid-123',
            storageSize: 1024,
        },
        totalStorageSize: 2048,
        keyAuthor: { name: 'key-author' },
        nameAuthor: { name: 'name-author' },
        directRole: MemberRole.Admin,
        isShared: true,
        creationTime: new Date(),
        treeEventScopeId: 'scope-123',
        ...overrides,
    }) as any;

const createMockRootNode = () =>
    ({
        uid: 'root-uid',
        deprecatedShareId: 'root-share-123',
        keyAuthor: { name: 'key-author' },
        nameAuthor: { name: 'name-author' },
        directRole: MemberRole.Admin,
        isShared: false,
        creationTime: new Date(),
        name: 'Root',
        type: NodeType.Folder,
        mediaType: 'folder',
        parentUid: undefined,
        totalStorageSize: 0,
        treeEventScopeId: 'scope-456',
    }) as any;

describe('useSharedByMeNodesLoader', () => {
    beforeEach(() => {
        vi.clearAllMocks();

        mockGetDrive.mockReturnValue(mockDrive as any);
        mockGetDriveForPhotos.mockReturnValue(mockDrive as any);
        mockDrive.iterateSharedNodeUids.mockImplementation(async function* () {
            yield* [];
        });

        mockGetNodeEntity.mockReturnValue({ node: createMockNode(), errors: new Map() });
        mockGetSignatureIssues.mockReturnValue({ ok: true });
        mockGetRootNode.mockResolvedValue(createMockRootNode());
    });

    describe('loadSharedByMeNodes', () => {
        it('aborts the load in progress when a new one starts', async () => {
            const { promise: firstLoadBlocked, resolve: releaseFirstLoad } = Promise.withResolvers<void>();
            const signals: AbortSignal[] = [];
            mockDrive.iterateSharedNodeUids.mockImplementation(async function* (signal: AbortSignal) {
                signals.push(signal);
                if (signals.length <= 2) {
                    await firstLoadBlocked;
                }
            });

            const firstLoad = loadSharedByMeNodes(new AbortController().signal);
            const secondLoad = loadSharedByMeNodes(new AbortController().signal);
            releaseFirstLoad();
            await Promise.all([firstLoad, secondLoad]);

            // Drive and photos listings of each load.
            expect(signals.map((signal) => signal.aborted)).toEqual([true, true, false, false]);
            expect(getState().isLoading).toBe(false);
        });

        it('is aborted by clearAll', async () => {
            const { promise: listingBlocked, resolve: releaseListing } = Promise.withResolvers<void>();
            const signals: AbortSignal[] = [];
            mockDrive.iterateSharedNodeUids.mockImplementation(async function* (signal: AbortSignal) {
                signals.push(signal);
                await listingBlocked;
            });

            const load = loadSharedByMeNodes(new AbortController().signal);
            getState().clearAll();
            releaseListing();
            await load;

            expect(signals.every((signal) => signal.aborted)).toBe(true);
        });

        it('stops when the caller aborts', async () => {
            const signals: AbortSignal[] = [];
            mockDrive.iterateSharedNodeUids.mockImplementation(async function* (signal: AbortSignal) {
                signals.push(signal);
            });
            const abortController = new AbortController();
            abortController.abort();

            await loadSharedByMeNodes(abortController.signal);

            expect(signals.every((signal) => signal.aborted)).toBe(true);
        });

        it('shows the loading state while loading', async () => {
            const { promise: listingBlocked, resolve: releaseListing } = Promise.withResolvers<void>();
            mockDrive.iterateSharedNodeUids.mockImplementation(async function* () {
                await listingBlocked;
            });

            const load = loadSharedByMeNodes(new AbortController().signal);
            expect(getState().isLoading).toBe(true);
            releaseListing();
            await load;

            expect(getState().isLoading).toBe(false);
            expect(getState().hasEverLoaded).toBe(true);
        });

        it('reports a failure with a notification and ends loading', async () => {
            const error = new Error('Test error');
            mockDrive.iterateSharedNodeUids.mockImplementation(async function* () {
                throw error;
            });

            await loadSharedByMeNodes(new AbortController().signal);

            expect(mockHandleSdkErrorHandler).toHaveBeenCalledWith(error, {
                fallbackMessage: 'We were not able to load some of your shared items',
                showNotification: true,
            });
            expect(getState().isLoading).toBe(false);
        });

        it('reloads in the background without loading state or metric, and throws a failure', async () => {
            const { driveMetrics } = await import('@proton/drive/modules/metrics');
            const error = new Error('Test error');
            mockDrive.iterateSharedNodeUids.mockImplementation(async function* () {
                expect(getState().isLoading).toBe(false);
                throw error;
            });

            await expect(loadSharedByMeNodes(new AbortController().signal, { background: true })).rejects.toBe(error);

            expect(mockHandleSdkErrorHandler).not.toHaveBeenCalled();
            expect(driveMetrics.drivePerformance.startDataLoad).not.toHaveBeenCalled();
        });

        it('keeps loading when a background reload replaces the first load still running', async () => {
            const { promise: listingsBlocked, resolve: releaseListings } = Promise.withResolvers<void>();
            mockDrive.iterateSharedNodeUids.mockImplementation(async function* (signal: AbortSignal) {
                await new Promise<void>((resolve, reject) => {
                    void listingsBlocked.then(resolve);
                    signal.addEventListener('abort', () => reject(new Error('Aborted')));
                });
            });

            const firstLoad = loadSharedByMeNodes(new AbortController().signal);
            const backgroundLoad = loadSharedByMeNodes(new AbortController().signal, { background: true });
            // The first load, aborted, ends first.
            await firstLoad;
            expect(getState().isLoading).toBe(true);
            expect(getState().hasEverLoaded).toBe(false);

            releaseListings();
            await backgroundLoad;
            expect(getState().isLoading).toBe(false);
            expect(getState().hasEverLoaded).toBe(true);
        });

        it('notifies when a background reload that replaced the first load fails', async () => {
            const { promise: listingsBlocked, resolve: releaseListings } = Promise.withResolvers<void>();
            const error = new Error('Offline');
            mockDrive.iterateSharedNodeUids.mockImplementation(async function* () {
                await listingsBlocked;
                throw error;
            });

            const firstLoad = loadSharedByMeNodes(new AbortController().signal);
            const backgroundLoad = loadSharedByMeNodes(new AbortController().signal, { background: true });
            releaseListings();
            await Promise.all([firstLoad, backgroundLoad]);

            expect(mockHandleSdkErrorHandler).toHaveBeenCalledWith(
                error,
                expect.objectContaining({ showNotification: true })
            );
            expect(getState().isLoading).toBe(false);
        });

        it('keeps the location, creation time and public link of an item shown while reloading it', async () => {
            const publicLink = { expirationTime: undefined, numberOfInitializedDownloads: 2, url: 'https://link' };
            getState().setSorting({
                sortField: SortField.creationTime,
                direction: SORT_DIRECTION.ASC,
                sortConfig: [{ field: SortField.creationTime, comparator: dateComparator }],
            });
            getState().setSharedByMeItem({ ...sharedItem('first'), creationTime: new Date(1) });
            getState().setSharedByMeItem({
                ...sharedItem('reloaded'),
                creationTime: new Date(2),
                location: '/shown',
                publicLink,
            });
            getState().setSharedByMeItem({ ...sharedItem('last'), creationTime: new Date(3) });
            const orderBefore = [...getState().sortedItemUids];
            // The lookups have not answered yet.
            vi.mocked(getFormattedNodeLocationUsingHierarchy).mockReturnValue(new Promise(() => {}));
            mockGetNodeEntity.mockImplementation((node) => ({ node: node as any, errors: new Map() }));
            mockGetDrive.mockReturnValue({
                ...mockDrive,
                getSharingInfo: vi.fn(() => new Promise(() => {})),
                iterateSharedNodeUids: vi.fn(async function* () {
                    yield* ['first', 'reloaded', 'last'];
                }),
                iterateNodes: vi.fn(async function* (uids: string[]) {
                    yield* uids.map((uid) => createMockNode({ uid, name: uid }));
                }),
            } as any);

            await loadSharedByMeNodes(new AbortController().signal, { background: true });

            expect(getState().getSharedByMeItem('reloaded')).toMatchObject({
                location: '/shown',
                creationTime: new Date(2),
                publicLink,
            });
            expect([...getState().sortedItemUids]).toEqual(orderBefore);
        });

        it('should remove only the items listed before and not anymore', async () => {
            const listedNode = createMockNode({ uid: 'listed-uid' });
            mockDrive.getSharingInfo.mockResolvedValue(undefined);
            mockGetNodeEntity.mockReturnValue({ node: listedNode, errors: new Map() });
            getState().setSharedByMeItem(sharedItem('listed-uid'));
            getState().setSharedByMeItem(sharedItem('unshared-uid'));
            mockGetDrive.mockReturnValue({
                ...mockDrive,
                iterateSharedNodeUids: vi.fn(async function* () {
                    // Shared after the listing got past it, and added by its event.
                    getState().setSharedByMeItem(sharedItem('added-uid'));
                    yield listedNode.uid;
                }),
                iterateNodes: vi.fn(async function* () {
                    yield listedNode;
                }),
            } as any);

            await loadSharedByMeNodes(new AbortController().signal);

            expect(storeUids().sort()).toEqual(['added-uid', 'listed-uid']);
        });

        it('should keep every item when a listing fails', async () => {
            getState().setSharedByMeItem(sharedItem('shared-uid'));
            mockDrive.iterateSharedNodeUids.mockImplementation(async function* () {
                throw new Error('Listing failed');
            });

            await loadSharedByMeNodes(new AbortController().signal);

            expect(storeUids()).toEqual(['shared-uid']);
        });

        it('should skip nodes deleted between the listing and the loading without an error', async () => {
            const node = createMockNode();
            mockDrive.getSharingInfo.mockResolvedValue(undefined);
            mockGetDrive.mockReturnValue({
                ...mockDrive,
                iterateSharedNodeUids: vi.fn(async function* () {
                    yield node.uid;
                    yield 'deleted-node';
                }),
                iterateNodes: vi.fn(async function* (uids: string[]) {
                    for (const uid of uids) {
                        yield uid === node.uid ? node : { missingUid: uid };
                    }
                }),
            } as any);
            const applyChanges = vi.spyOn(getState(), 'applyChanges');

            await loadSharedByMeNodes(new AbortController().signal);

            expect(storeUids()).toEqual([node.uid]);
            // The listed items are written in batches.
            expect(applyChanges).toHaveBeenCalledTimes(1);
            expect(applyChanges).toHaveBeenCalledWith(
                expect.arrayContaining([{ item: expect.objectContaining({ nodeUid: node.uid }) }])
            );
            expect(mockHandleSdkErrorHandler).not.toHaveBeenCalled();
        });

        it('writes the listed items in one batch', async () => {
            mockDrive.getSharingInfo.mockResolvedValue(undefined);
            mockGetNodeEntity.mockImplementation((node) => ({ node: node as any, errors: new Map() }));
            mockGetDrive.mockReturnValue({
                ...mockDrive,
                iterateSharedNodeUids: vi.fn(async function* () {
                    yield* ['first', 'second'];
                }),
                iterateNodes: vi.fn(async function* (uids: string[]) {
                    yield* uids.map((uid) => createMockNode({ uid }));
                }),
            } as any);
            const applyChanges = vi.spyOn(getState(), 'applyChanges');

            await loadSharedByMeNodes(new AbortController().signal);

            expect(storeUids().sort()).toEqual(['first', 'second']);
            expect(applyChanges).toHaveBeenCalledTimes(1);
        });
    });
});
