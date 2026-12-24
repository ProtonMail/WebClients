import { getNodeEntity } from '@proton/drive/legacy/sdkUtils/getNodeEntity';
import { MemberRole, getDriveForPhotos } from '@proton/drive/sdk';

import type { GetPhotosStoreState } from '../photos.types';
import { type AlbumItem, useAlbumsStore } from '../useAlbums.store';
import { loadCurrentAlbum } from './loadAlbum';

vi.mock('@proton/drive/sdk', async () => ({
    ...(await vi.importActual('@proton/drive/sdk')),
    getDriveForPhotos: vi.fn(),
}));
vi.mock('@proton/drive/legacy/errorHandling');
vi.mock('@proton/drive/legacy/sdkUtils/getNodeEntity');
vi.mock('@proton/drive/modules/nodes');

const ALBUM_UID = 'album-uid';

const album: AlbumItem = {
    nodeUid: ALBUM_UID,
    coverNodeUid: undefined,
    photoCount: 2,
    lastActivityTime: new Date(),
    name: 'Album',
    createTime: new Date(),
    isShared: false,
    directRole: MemberRole.Admin,
    isOwner: true,
    hasSignatureIssues: false,
    ownedBy: undefined,
    parentNodeUid: undefined,
    treeEventScopeId: 'scope',
    deprecatedShareId: undefined,
};

const getPhotosStoreState = (() => ({
    getPhotoItem: vi.fn(),
    setPhotoItemsWithoutTimeline: vi.fn(),
})) as unknown as GetPhotosStoreState;

const mockAlbumListing = (photoUids: string[]) => {
    vi.mocked(getDriveForPhotos).mockReturnValue({
        getNode: vi.fn(async () => ({})),
        iterateAlbum: async function* () {
            for (const nodeUid of photoUids) {
                yield { nodeUid, captureTime: new Date() };
            }
        },
    } as unknown as ReturnType<typeof getDriveForPhotos>);
};

const getAlbumPhotoUids = () => [...(useAlbumsStore.getState().albums.get(ALBUM_UID)?.photoNodeUids ?? [])];

describe('loadCurrentAlbum', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        // No album attributes: the album metadata is kept as is.
        vi.mocked(getNodeEntity).mockReturnValue({ node: {}, albumAttributes: undefined } as any);
        useAlbumsStore.getState().upsertAlbums([{ ...album, photoNodeUids: new Set(['photo-a', 'photo-b']) }]);
    });

    it('returns the photos listed and adds them, without removing the others itself', async () => {
        mockAlbumListing(['photo-a', 'photo-c']);

        const listedUids = await loadCurrentAlbum(ALBUM_UID, getPhotosStoreState);

        expect(listedUids).toEqual(new Set(['photo-a', 'photo-c']));
        // Reconciling is the reload's job (subscribeToPhotosEvents).
        expect(getAlbumPhotoUids().sort()).toEqual(['photo-a', 'photo-b', 'photo-c']);
    });

    it('throws when the listing fails, keeping the photos', async () => {
        vi.mocked(getDriveForPhotos).mockReturnValue({
            getNode: vi.fn(async () => ({})),
            // eslint-disable-next-line require-yield
            iterateAlbum: async function* () {
                throw new Error('Listing failed');
            },
        } as unknown as ReturnType<typeof getDriveForPhotos>);

        await expect(loadCurrentAlbum(ALBUM_UID, getPhotosStoreState)).rejects.toThrow('Listing failed');

        expect(getAlbumPhotoUids().sort()).toEqual(['photo-a', 'photo-b']);
        expect(useAlbumsStore.getState().isLoading).toBe(false);
    });

    it('keeps loading until the last of overlapping loads finishes', async () => {
        const blockedListing = (blocked: Promise<void>) =>
            (async function* () {
                await blocked;
                yield* [];
            })();
        const first = Promise.withResolvers<void>();
        const second = Promise.withResolvers<void>();
        const iterateAlbum = vi
            .fn()
            .mockReturnValueOnce(blockedListing(first.promise))
            .mockReturnValueOnce(blockedListing(second.promise));
        vi.mocked(getDriveForPhotos).mockReturnValue({
            getNode: vi.fn(async () => ({})),
            iterateAlbum,
        } as unknown as ReturnType<typeof getDriveForPhotos>);

        // A refresh starts a second load while the first one still runs.
        const firstLoad = loadCurrentAlbum(ALBUM_UID, getPhotosStoreState);
        const secondLoad = loadCurrentAlbum(ALBUM_UID, getPhotosStoreState);

        first.resolve();
        await firstLoad;
        expect(useAlbumsStore.getState().isLoading).toBe(true);

        second.resolve();
        await secondLoad;
        expect(useAlbumsStore.getState().isLoading).toBe(false);
    });

    describe('loading state across albums', () => {
        const B_UID = 'album-b-uid';

        const blockListings = () => {
            const releases: Record<string, () => void> = {};
            vi.mocked(getDriveForPhotos).mockReturnValue({
                getNode: vi.fn(async () => ({})),
                iterateAlbum: (albumUid: string) =>
                    (async function* () {
                        await new Promise<void>((resolve) => {
                            releases[albumUid] = resolve;
                        });
                        yield* [];
                    })(),
            } as unknown as ReturnType<typeof getDriveForPhotos>);
            return releases;
        };

        beforeEach(() => {
            useAlbumsStore.getState().upsertAlbum({ ...album, nodeUid: B_UID });
        });

        it('keeps loading until both loads end when switching from album A to B while A loads', async () => {
            const releases = blockListings();
            const loadA = loadCurrentAlbum(ALBUM_UID, getPhotosStoreState);
            const loadB = loadCurrentAlbum(B_UID, getPhotosStoreState);
            await vi.waitFor(() => expect(Object.keys(releases)).toHaveLength(2));

            releases[B_UID]();
            await loadB;
            expect(useAlbumsStore.getState().isLoading).toBe(true);

            releases[ALBUM_UID]();
            await loadA;
            expect(useAlbumsStore.getState().isLoading).toBe(false);
        });

        it('does not mark album B as loaded when the load of album A ends first', async () => {
            const releases = blockListings();
            const loadA = loadCurrentAlbum(ALBUM_UID, getPhotosStoreState);
            const loadB = loadCurrentAlbum(B_UID, getPhotosStoreState);
            await vi.waitFor(() => expect(Object.keys(releases)).toHaveLength(2));

            releases[ALBUM_UID]();
            await loadA;
            expect(useAlbumsStore.getState().currentAlbumNodeUid).toBe(B_UID);
            expect(useAlbumsStore.getState().hasEverLoaded).toBe(false);

            releases[B_UID]();
            await loadB;
            expect(useAlbumsStore.getState().hasEverLoaded).toBe(true);
        });
    });
});
