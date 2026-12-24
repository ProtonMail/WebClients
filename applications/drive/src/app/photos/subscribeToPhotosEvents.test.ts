import type { Mock } from 'vitest';

import { handleSdkError } from '@proton/drive/legacy/errorHandling';
import type { BusDriverClient, BusDriverEvent } from '@proton/drive/modules/busDriver';
import { BusDriverEventName, getBusDriver } from '@proton/drive/modules/busDriver';
import { NodeType, type ProtonDrivePhotosClient, getDriveForPhotos } from '@proton/drive/sdk';

import { AlbumsPageTypes, usePhotoLayoutStore } from './layout.store';
import { loadCurrentAlbum } from './loaders/loadAlbum';
import { loadAllAlbums } from './loaders/loadAlbums';
import { loadTimelinePhotos } from './loaders/loadPhotos';
import { subscribeToPhotosEvents } from './subscribeToPhotosEvents';
import { type AlbumItem, useAlbumsStore } from './useAlbums.store';
import type { PhotoItem } from './usePhotos.store';
import { usePhotosStore } from './usePhotos.store';

vi.mock('@proton/drive/sdk', async () => ({
    ...(await vi.importActual('@proton/drive/sdk')),
    getDriveForPhotos: vi.fn(),
}));

vi.mock('@proton/drive/legacy/errorHandling');

vi.mock('./loaders/loadAlbums');
vi.mock('./loaders/loadPhotos');

vi.mock('./loaders/loadAlbum', async () => ({
    ...(await vi.importActual('./loaders/loadAlbum')),
    loadCurrentAlbum: vi.fn(),
}));

// --- Constants ---

const PHOTOS_ROOT_UID = 'photos-root-uid';
const ALBUM_UID = 'album-node-uid';
const SHARED_ALBUM_UID = 'shared-album-node-uid';
const MY_PHOTOS_SCOPE_ID = 'my-photos-scope-id';

// --- Helpers ---

type CachedNode = {
    uid: string;
    type: NodeType.Photo | NodeType.Album;
    albumUids?: string[];
    isTrashed?: boolean;
    isShared?: boolean;
    parentUid?: string;
};

const photo = (uid: string, albumUids?: string[], parentUid?: string): CachedNode => ({
    uid,
    type: NodeType.Photo,
    albumUids,
    parentUid,
});
const album = (uid: string): CachedNode => ({ uid, type: NodeType.Album });

// Declare all nodes that tests will ever need — mirrors the SDK in-memory cache
const KNOWN_NODES = [photo('photo-1'), photo('photo-2'), album(ALBUM_UID), album(SHARED_ALBUM_UID)];

const makePhotoItem = (uid: string, overrides?: Partial<PhotoItem>): PhotoItem => ({
    nodeUid: uid,
    captureTime: new Date(0),
    tags: [],
    relatedPhotoNodeUids: [],
    ...overrides,
});

const resetStores = () => {
    usePhotosStore.setState({
        photoTimelineUids: new Set(),
        photoItems: new Map(),
        isLoading: false,
        hasEverLoaded: false,
        eventSubscription: null,
        activeContexts: new Set(),
    });
    useAlbumsStore.setState({
        albums: new Map(),
        albumsUids: [],
        isLoadingList: false,
        hasEverLoadedList: false,
        currentAlbumNodeUid: undefined,
        isLoading: false,
        hasEverLoaded: false,
    });
};

// --- Node cache (simulates SDK in-memory cache) ---

const toMaybeNode = ({ uid, type, albumUids, isTrashed, isShared, parentUid }: CachedNode) => {
    return {
        uid,
        type,
        name: { ok: true as const, value: `node-${uid}` },
        creationTime: new Date(0),
        directRole: 'admin' as const,
        membership: undefined,
        ownedBy: { email: 'test@proton.ch' },
        deprecatedShareId: undefined,
        keyAuthor: { ok: true } as const,
        nameAuthor: { ok: true } as const,
        activeRevision: undefined,
        parentUid,
        treeEventScopeId: type === NodeType.Album ? `${uid}-scope` : MY_PHOTOS_SCOPE_ID,
        photo:
            type === NodeType.Photo
                ? {
                      captureTime: new Date(0),
                      tags: [],
                      relatedPhotoNodeUids: [],
                      albums: (albumUids ?? []).map((nodeUid) => ({ nodeUid, additionTime: new Date(0) })),
                  }
                : undefined,
        album:
            type === NodeType.Album
                ? { photoCount: 0, lastActivityTime: new Date(0), coverPhotoNodeUid: undefined }
                : undefined,
        isTrashed,
        isShared: isShared ?? false,
    } as unknown as Awaited<ReturnType<ProtonDrivePhotosClient['getMyPhotosRootFolder']>>;
};

const makeDrive = (nodes: CachedNode[] = [], rootUid = PHOTOS_ROOT_UID) => {
    const cache = new Map(nodes.map((n) => [n.uid, n]));
    return {
        getMyPhotosRootFolder: async () => ({
            uid: rootUid,
            treeEventScopeId: MY_PHOTOS_SCOPE_ID,
        }),
        getNode: async (uid: string) => toMaybeNode(cache.get(uid) ?? photo(uid)),
        getSharingInfo: async () => ({}),
    } as unknown as BusDriverClient;
};

// --- Setup ---

let unsubscribe: (() => void) | undefined;

beforeEach(async () => {
    vi.useFakeTimers();
    resetStores();
    (getDriveForPhotos as Mock).mockReturnValue(makeDrive(KNOWN_NODES));
    unsubscribe = await subscribeToPhotosEvents(usePhotosStore.getState);
});

afterEach(() => {
    unsubscribe?.();
    vi.useRealTimers();
});

const emit = async (event: BusDriverEvent, drive = makeDrive(KNOWN_NODES)) => {
    const emitPromise = getBusDriver().emit(event, drive);
    await vi.advanceTimersByTimeAsync(500);
    await emitPromise;
};

// --- Tests ---

describe('subscribeToPhotosEvents', () => {
    describe('CREATED_NODES (upload)', () => {
        it('photo uploaded → added to timeline with additionalInfo populated', async () => {
            await emit(
                {
                    type: BusDriverEventName.CREATED_NODES,
                    items: [{ uid: 'photo-1', parentUid: PHOTOS_ROOT_UID }],
                },
                makeDrive([photo('photo-1', undefined, PHOTOS_ROOT_UID)])
            );

            expect(usePhotosStore.getState().photoTimelineUids.has('photo-1')).toBe(true);
            expect(usePhotosStore.getState().photoItems.get('photo-1')).toEqual(
                makePhotoItem('photo-1', {
                    additionalInfo: {
                        name: 'node-photo-1',
                        mediaType: undefined,
                        isShared: false,
                        duration: undefined,
                        haveSignatureIssues: false,
                        parentNodeUid: PHOTOS_ROOT_UID,
                        activeRevisionUid: undefined,
                        claimedCaptureTime: undefined,
                        deprecatedShareId: undefined,
                    },
                })
            );
        });

        it('album created → added to albums store', async () => {
            await emit({
                type: BusDriverEventName.CREATED_NODES,
                items: [{ uid: ALBUM_UID, parentUid: PHOTOS_ROOT_UID }],
            });

            expect(useAlbumsStore.getState().albums.has(ALBUM_UID)).toBe(true);
            expect(useAlbumsStore.getState().albums.get(ALBUM_UID)?.name).toBe(`node-${ALBUM_UID}`);
        });

        it('photo uploaded to shared album (undefined parentUid) → added to album', async () => {
            // Create the shared album (undefined parentUid since it's shared-with-me)
            await emit(
                {
                    type: BusDriverEventName.CREATED_NODES,
                    items: [{ uid: SHARED_ALBUM_UID, parentUid: undefined }],
                },
                makeDrive([album(SHARED_ALBUM_UID)])
            );

            // Photo created in that album — node data includes album membership
            await emit(
                {
                    type: BusDriverEventName.CREATED_NODES,
                    items: [{ uid: 'photo-1', parentUid: undefined }],
                },
                makeDrive([photo('photo-1', [SHARED_ALBUM_UID])])
            );

            expect(useAlbumsStore.getState().albums.get(SHARED_ALBUM_UID)?.photoNodeUids?.has('photo-1')).toBe(true);
        });

        it('photo already in store → getNode still called to fetch attributes', async () => {
            let getNodeCallCount = 0;
            const countingDrive = makeDrive(KNOWN_NODES);
            countingDrive.getNode = async (uid: string) => {
                getNodeCallCount++;
                return toMaybeNode(photo(uid));
            };

            await emit(
                { type: BusDriverEventName.CREATED_NODES, items: [{ uid: 'photo-1', parentUid: PHOTOS_ROOT_UID }] },
                countingDrive
            );
            const callsAfterFirst = getNodeCallCount;
            await emit(
                { type: BusDriverEventName.CREATED_NODES, items: [{ uid: 'photo-1', parentUid: PHOTOS_ROOT_UID }] },
                countingDrive
            );

            expect(getNodeCallCount).toBe(callsAfterFirst + 1);
        });
    });

    describe('RESTORED_NODES', () => {
        it('photo restored → added to timeline with additionalInfo populated', async () => {
            await emit(
                {
                    type: BusDriverEventName.RESTORED_NODES,
                    items: [{ uid: 'photo-1', parentUid: PHOTOS_ROOT_UID }],
                },
                makeDrive([photo('photo-1', undefined, PHOTOS_ROOT_UID)])
            );

            expect(usePhotosStore.getState().photoTimelineUids.has('photo-1')).toBe(true);
            expect(usePhotosStore.getState().photoItems.get('photo-1')).toEqual(
                makePhotoItem('photo-1', {
                    additionalInfo: {
                        name: 'node-photo-1',
                        mediaType: undefined,
                        isShared: false,
                        duration: undefined,
                        haveSignatureIssues: false,
                        parentNodeUid: PHOTOS_ROOT_UID,
                        activeRevisionUid: undefined,
                        claimedCaptureTime: undefined,
                        deprecatedShareId: undefined,
                    },
                })
            );
        });

        it('album restored → added to albums store', async () => {
            await emit({
                type: BusDriverEventName.RESTORED_NODES,
                items: [{ uid: ALBUM_UID, parentUid: PHOTOS_ROOT_UID }],
            });

            expect(useAlbumsStore.getState().albums.has(ALBUM_UID)).toBe(true);
        });
    });

    describe('UPDATED_NODES — trashed', () => {
        it('timeline photo trashed → removed from timeline and photoItems', async () => {
            await emit({
                type: BusDriverEventName.CREATED_NODES,
                items: [{ uid: 'photo-1', parentUid: PHOTOS_ROOT_UID }],
            });
            await emit({
                type: BusDriverEventName.UPDATED_NODES,
                items: [{ uid: 'photo-1', parentUid: PHOTOS_ROOT_UID, isTrashed: true }],
            });

            expect(usePhotosStore.getState().photoTimelineUids.has('photo-1')).toBe(false);
            expect(usePhotosStore.getState().photoItems.has('photo-1')).toBe(false);
        });

        it('album photo trashed → removed from album and photoItems', async () => {
            await emit({
                type: BusDriverEventName.CREATED_NODES,
                items: [{ uid: ALBUM_UID, parentUid: PHOTOS_ROOT_UID }],
            });
            await emit({
                type: BusDriverEventName.CREATED_NODES,
                items: [{ uid: 'photo-1', parentUid: PHOTOS_ROOT_UID }],
            });
            await emit(
                { type: BusDriverEventName.UPDATED_NODES, items: [{ uid: 'photo-1', parentUid: PHOTOS_ROOT_UID }] },
                makeDrive([photo('photo-1', [ALBUM_UID]), album(ALBUM_UID)])
            );
            await emit({
                type: BusDriverEventName.UPDATED_NODES,
                items: [{ uid: 'photo-1', parentUid: PHOTOS_ROOT_UID, isTrashed: true }],
            });

            expect(usePhotosStore.getState().photoItems.has('photo-1')).toBe(false);
            expect(useAlbumsStore.getState().albums.get(ALBUM_UID)?.photoNodeUids?.has('photo-1')).toBe(false);
        });

        it('photo trashed via album scope (undefined parentUid) → removed from album but kept in timeline', async () => {
            // Set up shared album and photo in timeline
            await emit({
                type: BusDriverEventName.CREATED_NODES,
                items: [{ uid: SHARED_ALBUM_UID, parentUid: PHOTOS_ROOT_UID, isShared: true }],
            });
            await emit({
                type: BusDriverEventName.CREATED_NODES,
                items: [{ uid: 'photo-1', parentUid: PHOTOS_ROOT_UID }],
            });
            // Add photo to shared album
            await emit(
                { type: BusDriverEventName.UPDATED_NODES, items: [{ uid: 'photo-1', parentUid: undefined }] },
                makeDrive([photo('photo-1', [SHARED_ALBUM_UID]), album(SHARED_ALBUM_UID)])
            );
            // Trash event comes with undefined parentUid (album scope) — should only remove from album
            await emit({
                type: BusDriverEventName.UPDATED_NODES,
                items: [{ uid: 'photo-1', parentUid: undefined, isTrashed: true }],
            });

            expect(usePhotosStore.getState().photoItems.has('photo-1')).toBe(true);
            expect(usePhotosStore.getState().photoTimelineUids.has('photo-1')).toBe(true);
            expect(useAlbumsStore.getState().albums.get(SHARED_ALBUM_UID)?.photoNodeUids?.has('photo-1')).toBe(false);
        });
    });

    describe('albums', () => {
        it('takes isShared from the node, not from the event', async () => {
            // The backend can leave isShared out of an event when sharing did not change
            await emit(
                {
                    type: BusDriverEventName.UPDATED_NODES,
                    items: [{ uid: SHARED_ALBUM_UID, parentUid: PHOTOS_ROOT_UID }],
                },
                makeDrive([{ ...album(SHARED_ALBUM_UID), isShared: true }])
            );

            expect(useAlbumsStore.getState().albums.get(SHARED_ALBUM_UID)?.isShared).toBe(true);
        });
    });

    describe('UPDATED_NODES — album membership changes', () => {
        it('photo added to album → added to album store', async () => {
            await emit({
                type: BusDriverEventName.CREATED_NODES,
                items: [{ uid: ALBUM_UID, parentUid: PHOTOS_ROOT_UID }],
            });
            await emit({
                type: BusDriverEventName.CREATED_NODES,
                items: [{ uid: 'photo-1', parentUid: PHOTOS_ROOT_UID }],
            });
            await emit(
                { type: BusDriverEventName.UPDATED_NODES, items: [{ uid: 'photo-1', parentUid: PHOTOS_ROOT_UID }] },
                makeDrive([photo('photo-1', [ALBUM_UID]), album(ALBUM_UID)])
            );

            expect(usePhotosStore.getState().photoTimelineUids.has('photo-1')).toBe(true);
            expect(useAlbumsStore.getState().albums.get(ALBUM_UID)?.photoNodeUids?.has('photo-1')).toBe(true);
        });

        it('photo removed from album → removed from album store but kept in timeline', async () => {
            await emit({
                type: BusDriverEventName.CREATED_NODES,
                items: [{ uid: ALBUM_UID, parentUid: PHOTOS_ROOT_UID }],
            });
            await emit({
                type: BusDriverEventName.CREATED_NODES,
                items: [{ uid: 'photo-1', parentUid: PHOTOS_ROOT_UID }],
            });
            await emit(
                { type: BusDriverEventName.UPDATED_NODES, items: [{ uid: 'photo-1', parentUid: PHOTOS_ROOT_UID }] },
                makeDrive([photo('photo-1', [ALBUM_UID]), album(ALBUM_UID)])
            );
            await emit(
                { type: BusDriverEventName.UPDATED_NODES, items: [{ uid: 'photo-1', parentUid: PHOTOS_ROOT_UID }] },
                makeDrive([photo('photo-1', []), album(ALBUM_UID)])
            );

            expect(usePhotosStore.getState().photoTimelineUids.has('photo-1')).toBe(true);
            expect(useAlbumsStore.getState().albums.get(ALBUM_UID)?.photoNodeUids?.has('photo-1')).toBe(false);
        });

        it('photo removed from shared album (undefined parentUid) → removed from shared album store', async () => {
            await emit({
                type: BusDriverEventName.CREATED_NODES,
                items: [{ uid: SHARED_ALBUM_UID, parentUid: PHOTOS_ROOT_UID, isShared: true }],
            });
            await emit({
                type: BusDriverEventName.CREATED_NODES,
                items: [{ uid: 'photo-1', parentUid: PHOTOS_ROOT_UID }],
            });
            // Add photo to shared album
            await emit(
                { type: BusDriverEventName.UPDATED_NODES, items: [{ uid: 'photo-1', parentUid: undefined }] },
                makeDrive([photo('photo-1', [SHARED_ALBUM_UID]), album(SHARED_ALBUM_UID)])
            );
            // Remove photo from shared album — node no longer lists the album
            await emit(
                { type: BusDriverEventName.UPDATED_NODES, items: [{ uid: 'photo-1', parentUid: undefined }] },
                makeDrive([photo('photo-1', []), album(SHARED_ALBUM_UID)])
            );

            expect(usePhotosStore.getState().photoTimelineUids.has('photo-1')).toBe(true);
            expect(useAlbumsStore.getState().albums.get(SHARED_ALBUM_UID)?.photoNodeUids?.has('photo-1')).toBe(false);
        });

        it('photo added to multiple albums → synced to all matching albums', async () => {
            await emit({
                type: BusDriverEventName.CREATED_NODES,
                items: [
                    { uid: ALBUM_UID, parentUid: PHOTOS_ROOT_UID },
                    { uid: SHARED_ALBUM_UID, parentUid: PHOTOS_ROOT_UID },
                ],
            });
            await emit({
                type: BusDriverEventName.CREATED_NODES,
                items: [{ uid: 'photo-1', parentUid: PHOTOS_ROOT_UID }],
            });
            await emit(
                { type: BusDriverEventName.UPDATED_NODES, items: [{ uid: 'photo-1', parentUid: PHOTOS_ROOT_UID }] },
                makeDrive([photo('photo-1', [ALBUM_UID, SHARED_ALBUM_UID]), album(ALBUM_UID), album(SHARED_ALBUM_UID)])
            );

            expect(useAlbumsStore.getState().albums.get(ALBUM_UID)?.photoNodeUids?.has('photo-1')).toBe(true);
            expect(useAlbumsStore.getState().albums.get(SHARED_ALBUM_UID)?.photoNodeUids?.has('photo-1')).toBe(true);
        });
    });

    it.each([
        BusDriverEventName.DELETED_NODES,
        BusDriverEventName.TRASHED_NODES,
        BusDriverEventName.UPDATED_NODES,
    ] as const)('%s updates each affected store once and ignores replayed removals', async (type) => {
        await emit({
            type: BusDriverEventName.CREATED_NODES,
            items: [ALBUM_UID, SHARED_ALBUM_UID].map((uid) => ({ uid, parentUid: PHOTOS_ROOT_UID })),
        });
        const uids = Array.from({ length: 200 }, (_, i) => 'photo-' + i);
        usePhotosStore.getState().setPhotoItems(uids.map((uid) => makePhotoItem(uid)));
        useAlbumsStore.getState().addPhotoNodeUids(ALBUM_UID, [...uids, 'kept']);
        const photosChanged = vi.fn();
        const albumsChanged = vi.fn();
        const stopPhotos = usePhotosStore.subscribe(photosChanged);
        const stopAlbums = useAlbumsStore.subscribe(albumsChanged);
        try {
            const removedUids = [...uids, SHARED_ALBUM_UID, 'missing'];
            const event: BusDriverEvent =
                type === BusDriverEventName.UPDATED_NODES
                    ? {
                          type,
                          items: removedUids.map((uid) => ({ uid, parentUid: PHOTOS_ROOT_UID, isTrashed: true })),
                      }
                    : { type, uids: removedUids };
            await emit(event);
            await emit(event);
            expect(usePhotosStore.getState().photoTimelineUids.size).toBe(0);
            expect(usePhotosStore.getState().photoItems.size).toBe(0);
            expect(useAlbumsStore.getState().albumsUids).toEqual([ALBUM_UID]);
            expect(useAlbumsStore.getState().albums.get(ALBUM_UID)?.photoNodeUids).toEqual(new Set(['kept']));
            expect(photosChanged).toHaveBeenCalledTimes(1);
            expect(albumsChanged).toHaveBeenCalledTimes(1);
        } finally {
            stopPhotos();
            stopAlbums();
        }
    });

    describe('DELETED_NODES', () => {
        it('photo deleted → removed from timeline and photoItems', async () => {
            await emit({
                type: BusDriverEventName.CREATED_NODES,
                items: [{ uid: 'photo-1', parentUid: PHOTOS_ROOT_UID }],
            });
            await emit({ type: BusDriverEventName.DELETED_NODES, uids: ['photo-1'] });

            expect(usePhotosStore.getState().photoTimelineUids.has('photo-1')).toBe(false);
            expect(usePhotosStore.getState().photoItems.has('photo-1')).toBe(false);
        });

        it('photo deleted → removed from all albums', async () => {
            await emit({
                type: BusDriverEventName.CREATED_NODES,
                items: [{ uid: ALBUM_UID, parentUid: PHOTOS_ROOT_UID }],
            });
            await emit({
                type: BusDriverEventName.CREATED_NODES,
                items: [{ uid: 'photo-1', parentUid: PHOTOS_ROOT_UID }],
            });
            await emit(
                { type: BusDriverEventName.UPDATED_NODES, items: [{ uid: 'photo-1', parentUid: PHOTOS_ROOT_UID }] },
                makeDrive([photo('photo-1', [ALBUM_UID]), album(ALBUM_UID)])
            );
            await emit({ type: BusDriverEventName.DELETED_NODES, uids: ['photo-1'] });

            expect(usePhotosStore.getState().photoItems.has('photo-1')).toBe(false);
            expect(useAlbumsStore.getState().albums.get(ALBUM_UID)?.photoNodeUids?.has('photo-1')).toBe(false);
        });

        it('removes a batch in one update per store and skips nodes not shown', async () => {
            await emit({
                type: BusDriverEventName.CREATED_NODES,
                items: [
                    { uid: 'photo-1', parentUid: PHOTOS_ROOT_UID },
                    { uid: 'photo-2', parentUid: PHOTOS_ROOT_UID },
                ],
            });
            const onPhotosChange = vi.fn();
            const onAlbumsChange = vi.fn();
            const stopPhotos = usePhotosStore.subscribe(onPhotosChange);
            const stopAlbums = useAlbumsStore.subscribe(onAlbumsChange);
            const uids = ['photo-1', 'photo-2', 'missing'];

            await emit({ type: BusDriverEventName.DELETED_NODES, uids });
            await emit({ type: BusDriverEventName.DELETED_NODES, uids });
            stopPhotos();
            stopAlbums();

            expect(onPhotosChange).toHaveBeenCalledTimes(1);
            expect(onAlbumsChange).not.toHaveBeenCalled();
            expect(usePhotosStore.getState().photoItems.size).toBe(0);
            expect(usePhotosStore.getState().photoTimelineUids.size).toBe(0);
        });
    });

    describe('TRASHED_NODES', () => {
        it('photo trashed → removed from timeline and photoItems', async () => {
            await emit({
                type: BusDriverEventName.CREATED_NODES,
                items: [{ uid: 'photo-1', parentUid: PHOTOS_ROOT_UID }],
            });
            await emit({ type: BusDriverEventName.TRASHED_NODES, uids: ['photo-1'] });

            expect(usePhotosStore.getState().photoTimelineUids.has('photo-1')).toBe(false);
            expect(usePhotosStore.getState().photoItems.has('photo-1')).toBe(false);
        });

        it('photo trashed → removed from all albums', async () => {
            await emit({
                type: BusDriverEventName.CREATED_NODES,
                items: [{ uid: ALBUM_UID, parentUid: PHOTOS_ROOT_UID }],
            });
            await emit({
                type: BusDriverEventName.CREATED_NODES,
                items: [{ uid: 'photo-1', parentUid: PHOTOS_ROOT_UID }],
            });
            await emit(
                { type: BusDriverEventName.UPDATED_NODES, items: [{ uid: 'photo-1', parentUid: PHOTOS_ROOT_UID }] },
                makeDrive([photo('photo-1', [ALBUM_UID]), album(ALBUM_UID)])
            );
            await emit({ type: BusDriverEventName.TRASHED_NODES, uids: ['photo-1'] });

            expect(usePhotosStore.getState().photoItems.has('photo-1')).toBe(false);
            expect(useAlbumsStore.getState().albums.get(ALBUM_UID)?.photoNodeUids?.has('photo-1')).toBe(false);
        });
    });

    describe('Edge cases', () => {
        it('event with isTrashed=true skips getNode call', async () => {
            let getNodeCallCount = 0;
            const countingDrive = makeDrive(KNOWN_NODES);
            countingDrive.getNode = async (uid: string) => {
                getNodeCallCount++;
                return toMaybeNode(photo(uid));
            };

            await emit(
                {
                    type: BusDriverEventName.UPDATED_NODES,
                    items: [{ uid: 'photo-1', parentUid: PHOTOS_ROOT_UID, isTrashed: true }],
                },
                countingDrive
            );

            expect(getNodeCallCount).toBe(0);
            expect(usePhotosStore.getState().photoItems.has('photo-1')).toBe(false);
        });

        it('node without photo/album attributes → not added to store', async () => {
            const brokenDrive = {
                ...makeDrive([]),
                getNode: async () => ({
                    uid: 'broken-node',
                    type: NodeType.Photo,
                    photo: undefined,
                    album: undefined,
                    name: { ok: true as const, value: 'broken' },
                    creationTime: new Date(0),
                    directRole: 'admin',
                    membership: undefined,
                    ownedBy: { email: 'test@proton.ch' },
                    deprecatedShareId: undefined,
                    keyAuthor: { ok: true },
                    nameAuthor: { ok: true },
                    activeRevision: undefined,
                    treeEventScopeId: MY_PHOTOS_SCOPE_ID,
                }),
            } as unknown as BusDriverClient;

            await emit(
                { type: BusDriverEventName.CREATED_NODES, items: [{ uid: 'broken-node', parentUid: PHOTOS_ROOT_UID }] },
                brokenDrive
            );

            expect(usePhotosStore.getState().photoTimelineUids.has('broken-node')).toBe(false);
        });
    });

    describe('REFRESH_TREE', () => {
        const emitRefreshTree = (treeEventScopeId = MY_PHOTOS_SCOPE_ID) =>
            emit({ type: BusDriverEventName.REFRESH_TREE, treeEventScopeId });

        beforeEach(() => {
            vi.mocked(loadAllAlbums).mockClear();
            vi.mocked(loadTimelinePhotos).mockClear();
            vi.mocked(loadCurrentAlbum).mockClear();
        });

        it('reloads the timeline on the gallery and drops the photos not listed anymore', async () => {
            usePhotosStore.getState().setPhotoItem(makePhotoItem('photo-1'));
            usePhotosStore.getState().setPhotoItem(makePhotoItem('photo-2'));
            usePhotoLayoutStore.getState().setPageType(AlbumsPageTypes.GALLERY);
            vi.mocked(loadTimelinePhotos).mockResolvedValueOnce(new Set(['photo-1']));

            await emitRefreshTree();

            expect(usePhotosStore.getState().photoTimelineUids).toEqual(new Set(['photo-1']));
            expect(usePhotosStore.getState().photoItems.has('photo-2')).toBe(false);
            expect(loadTimelinePhotos).toHaveBeenCalledWith(usePhotosStore.getState, expect.any(AbortSignal));
            expect(loadAllAlbums).not.toHaveBeenCalled();
        });

        it('keeps the photos when the timeline reload fails', async () => {
            usePhotosStore.getState().setPhotoItem(makePhotoItem('photo-1'));
            usePhotoLayoutStore.getState().setPageType(AlbumsPageTypes.GALLERY);
            vi.mocked(loadTimelinePhotos).mockRejectedValueOnce(new Error('Offline'));

            await emitRefreshTree();
            // The reload ended: reloadOnMissedEvents reported its failure.
            await vi.waitFor(() => expect(handleSdkError).toHaveBeenCalled());

            expect(usePhotosStore.getState().photoTimelineUids).toEqual(new Set(['photo-1']));
            expect(usePhotosStore.getState().photoItems.has('photo-1')).toBe(true);
        });

        it('reloads the albums on the albums page', async () => {
            usePhotoLayoutStore.getState().setPageType(AlbumsPageTypes.ALBUMS);

            await emitRefreshTree();

            expect(loadAllAlbums).toHaveBeenCalledWith(expect.any(AbortSignal));
            expect(loadTimelinePhotos).not.toHaveBeenCalled();
        });

        it('reloads the current album on the album page', async () => {
            useAlbumsStore.setState({ currentAlbumNodeUid: ALBUM_UID });
            usePhotoLayoutStore.getState().setPageType(AlbumsPageTypes.ALBUMSGALLERY);

            await emitRefreshTree();

            expect(loadCurrentAlbum).toHaveBeenCalledWith(ALBUM_UID, usePhotosStore.getState, expect.any(AbortSignal));
            expect(loadTimelinePhotos).not.toHaveBeenCalled();
        });

        it('drops the photos not in the open album anymore, keeping the ones added meanwhile', async () => {
            useAlbumsStore.setState({
                albums: new Map([
                    [ALBUM_UID, { nodeUid: ALBUM_UID, photoNodeUids: new Set(['photo-1', 'photo-2']) } as AlbumItem],
                ]),
                currentAlbumNodeUid: ALBUM_UID,
            });
            usePhotoLayoutStore.getState().setPageType(AlbumsPageTypes.ALBUMSGALLERY);
            vi.mocked(loadCurrentAlbum).mockImplementationOnce(async () => {
                // Uploaded while the album is listed.
                useAlbumsStore.getState().addPhotoNodeUid(ALBUM_UID, 'photo-uploaded');
                return new Set(['photo-1']);
            });

            await emitRefreshTree();

            await vi.waitFor(() =>
                expect(useAlbumsStore.getState().albums.get(ALBUM_UID)?.photoNodeUids).toEqual(
                    new Set(['photo-1', 'photo-uploaded'])
                )
            );
        });

        it('keeps the album photos when the album reload fails', async () => {
            useAlbumsStore.setState({
                albums: new Map([
                    [ALBUM_UID, { nodeUid: ALBUM_UID, photoNodeUids: new Set(['photo-1']) } as AlbumItem],
                ]),
                currentAlbumNodeUid: ALBUM_UID,
            });
            usePhotoLayoutStore.getState().setPageType(AlbumsPageTypes.ALBUMSGALLERY);
            vi.mocked(loadCurrentAlbum).mockRejectedValueOnce(new Error('Offline'));

            await emitRefreshTree();
            // The reload ended: reloadOnMissedEvents reported its failure.
            await vi.waitFor(() => expect(handleSdkError).toHaveBeenCalled());

            expect(useAlbumsStore.getState().albums.get(ALBUM_UID)?.photoNodeUids).toEqual(new Set(['photo-1']));
        });

        it('reloads the current album and the timeline when adding photos to an album', async () => {
            useAlbumsStore.setState({ currentAlbumNodeUid: ALBUM_UID });
            usePhotoLayoutStore.getState().setPageType(AlbumsPageTypes.ALBUMSADDPHOTOS);

            await emitRefreshTree();

            expect(loadCurrentAlbum).toHaveBeenCalledWith(ALBUM_UID, usePhotosStore.getState, expect.any(AbortSignal));
            expect(loadTimelinePhotos).toHaveBeenCalledWith(usePhotosStore.getState, expect.any(AbortSignal));
        });

        it('reloads the open album when events of its scope were missed', async () => {
            useAlbumsStore.setState({
                albums: new Map([[SHARED_ALBUM_UID, { treeEventScopeId: 'shared-album-scope' } as AlbumItem]]),
                currentAlbumNodeUid: SHARED_ALBUM_UID,
            });
            usePhotoLayoutStore.getState().setPageType(AlbumsPageTypes.ALBUMSGALLERY);

            await emitRefreshTree('shared-album-scope');

            expect(loadCurrentAlbum).toHaveBeenCalledWith(
                SHARED_ALBUM_UID,
                usePhotosStore.getState,
                expect.any(AbortSignal)
            );
        });

        it('ignores missed events of other scopes', async () => {
            usePhotosStore.getState().setPhotoItem(makePhotoItem('photo-1'));
            usePhotoLayoutStore.getState().setPageType(AlbumsPageTypes.GALLERY);

            await emitRefreshTree('my-files-scope');

            expect(usePhotosStore.getState().photoItems.size).toBe(1);
            expect(loadTimelinePhotos).not.toHaveBeenCalled();
        });

        it('aborts the previous reload when a new one starts, and on unsubscribe', async () => {
            usePhotoLayoutStore.getState().setPageType(AlbumsPageTypes.GALLERY);
            // Reloads still running.
            vi.mocked(loadTimelinePhotos).mockReturnValue(new Promise(() => {}));

            await emitRefreshTree();
            await emitRefreshTree();

            const [firstSignal, secondSignal] = vi.mocked(loadTimelinePhotos).mock.calls.map(([, signal]) => signal);
            expect(firstSignal.aborted).toBe(true);
            expect(secondSignal.aborted).toBe(false);

            unsubscribe?.();
            unsubscribe = undefined;
            expect(secondSignal.aborted).toBe(true);
        });
    });
});
