import { getDriveForPhotos } from '@proton/drive/sdk';

import { type AlbumItem, useAlbumsStore } from '../useAlbums.store';
import { loadAllAlbums, loadSharedWithMeAlbums } from './loadAlbums';

vi.mock('@proton/drive/sdk', async () => ({
    ...(await vi.importActual('@proton/drive/sdk')),
    getDriveForPhotos: vi.fn(),
}));
vi.mock('@proton/drive/legacy/errorHandling');
vi.mock('@proton/drive/modules/nodes', () => ({
    // Lists nothing once the UID listing ends.
    iterateNodesFromUidsGenerator: async function* (uids: AsyncIterable<string>) {
        await Array.fromAsync(uids);
        yield* [];
    },
}));

const blockedListing = (blocked: Promise<void>) =>
    (async function* () {
        await blocked;
        yield* [];
    })();

describe('album list loaders', () => {
    it.each([
        ['loadAllAlbums', loadAllAlbums],
        ['loadSharedWithMeAlbums', loadSharedWithMeAlbums],
    ])('%s keeps loading until the last of overlapping loads finishes', async (_name, load) => {
        const first = Promise.withResolvers<void>();
        const second = Promise.withResolvers<void>();
        // Each listing of a load is blocked until that load is released.
        const listingsPerLoad = load === loadAllAlbums ? 2 : 1;
        const blockers = [first.promise, second.promise].flatMap((blocker) =>
            Array<Promise<void>>(listingsPerLoad).fill(blocker)
        );
        const nextListing = () => blockedListing(blockers.shift() ?? Promise.resolve());
        vi.mocked(getDriveForPhotos).mockReturnValue({
            experimental: { iterateAlbumUids: nextListing },
            iterateSharedWithMeNodeUids: nextListing,
        } as unknown as ReturnType<typeof getDriveForPhotos>);

        // A refresh starts a second load while the first one still runs.
        const firstLoad = load();
        const secondLoad = load();

        first.resolve();
        await firstLoad;
        expect(useAlbumsStore.getState().isLoadingList).toBe(true);

        second.resolve();
        await secondLoad;
        expect(useAlbumsStore.getState().isLoadingList).toBe(false);
    });

    describe('reconciling the list', () => {
        const albumItem = (nodeUid: string, isOwner = true) =>
            ({ nodeUid, isOwner, lastActivityTime: new Date(0) }) as AlbumItem;
        const albumUids = () => [...useAlbumsStore.getState().albumsUids].sort();

        it('keeps an album created during the listing and drops the ones not listed anymore', async () => {
            useAlbumsStore.getState().upsertAlbums([albumItem('removed-elsewhere')]);
            const listing = () =>
                (async function* () {
                    // Created in this tab while the list loads.
                    useAlbumsStore.getState().upsertAlbum(albumItem('created'));
                    yield* [];
                })();
            vi.mocked(getDriveForPhotos).mockReturnValue({
                experimental: { iterateAlbumUids: listing },
                iterateSharedWithMeNodeUids: listing,
            } as unknown as ReturnType<typeof getDriveForPhotos>);

            await loadAllAlbums();

            expect(albumUids()).toEqual(['created']);
        });

        it('only drops shared albums when listing the shared ones', async () => {
            useAlbumsStore.getState().upsertAlbums([albumItem('owned'), albumItem('unshared', false)]);
            vi.mocked(getDriveForPhotos).mockReturnValue({
                iterateSharedWithMeNodeUids: () => blockedListing(Promise.resolve()),
            } as unknown as ReturnType<typeof getDriveForPhotos>);

            await loadSharedWithMeAlbums();

            expect(albumUids()).toEqual(['owned']);
        });

        it('throws when the listing fails, keeping the albums', async () => {
            useAlbumsStore.getState().upsertAlbums([albumItem('album')]);
            vi.mocked(getDriveForPhotos).mockReturnValue({
                experimental: {
                    // eslint-disable-next-line require-yield
                    iterateAlbumUids: async function* () {
                        throw new Error('Offline');
                    },
                },
                iterateSharedWithMeNodeUids: () => blockedListing(Promise.resolve()),
            } as unknown as ReturnType<typeof getDriveForPhotos>);

            await expect(loadAllAlbums()).rejects.toThrow('Offline');

            expect(albumUids()).toEqual(['album']);
            expect(useAlbumsStore.getState().isLoadingList).toBe(false);
        });
    });
});
