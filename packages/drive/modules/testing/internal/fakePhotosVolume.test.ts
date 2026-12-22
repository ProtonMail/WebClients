import { describe, expect, it } from 'vitest';

import { PhotoTag, ServerError } from '../../../sdk';
import { createFakePhotosVolume } from './fakePhotosVolume';

describe('createFakePhotosVolume', () => {
    it('lists the timeline newest first, as the SDK', async () => {
        const photos = createFakePhotosVolume({
            photos: {
                old: { name: 'old.jpg', captureTime: '2022-12-15T00:00:00Z' },
                recent: { name: 'recent.jpg', captureTime: '2024-05-01T00:00:00Z', tags: ['Favorites'] },
            },
        });

        expect(await Array.fromAsync(photos.iterateTimeline())).toEqual([
            { nodeUid: 'photos~recent', captureTime: new Date('2024-05-01T00:00:00Z'), tags: [PhotoTag.Favorites] },
            { nodeUid: 'photos~old', captureTime: new Date('2022-12-15T00:00:00Z'), tags: [] },
        ]);
    });

    it('keeps the tags added and removed', async () => {
        const photos = createFakePhotosVolume({ photos: { cat: { name: 'cat.jpg', tags: ['Bursts'] } } });

        const results = await Array.fromAsync(
            photos.updatePhotos([
                { nodeUid: 'photos~cat', tagsToAdd: [PhotoTag.Favorites], tagsToRemove: [PhotoTag.Bursts] },
            ])
        );

        expect(results).toEqual([{ uid: 'photos~cat', ok: true }]);
        expect((await photos.getNode('photos~cat')).photo?.tags).toEqual([PhotoTag.Favorites]);
    });

    const albumConfig = {
        photos: {
            mine: { name: 'mine.jpg' },
            theirs: { name: 'theirs.jpg', inTimeline: false as const },
            other: { name: 'other.jpg', thumbnail: false as const },
        },
        albums: { trip: { name: 'Trip', photos: ['theirs', 'mine'] } },
    };

    it('serves an album with its photos and its first photo as cover, as the backend', async () => {
        const photos = createFakePhotosVolume(albumConfig);

        const album = await photos.getNode('photos~album-trip');
        expect(album.album).toMatchObject({ photoCount: 2, coverPhotoNodeUid: 'photos~theirs' });
        expect(await Array.fromAsync(photos.experimental.iterateAlbumUids())).toEqual(['photos~album-trip']);
        expect((await Array.fromAsync(photos.iterateAlbum('photos~album-trip'))).map((item) => item.nodeUid)).toEqual([
            'photos~theirs',
            'photos~mine',
        ]);
        // A photo another member uploaded is in the album, not in the timeline.
        expect((await photos.getNode('photos~theirs')).parentUid).toBe('photos~album-trip');
        expect((await Array.fromAsync(photos.iterateTimeline())).map((item) => item.nodeUid)).toEqual([
            'photos~mine',
            'photos~other',
        ]);
    });

    it('adds photos to an album, sets its cover and renames it', async () => {
        const photos = createFakePhotosVolume(albumConfig);

        const added = await Array.fromAsync(photos.addPhotosToAlbum('photos~album-trip', ['photos~other']));
        await photos.updateAlbum('photos~album-trip', { name: 'Holidays', coverPhotoNodeUid: 'photos~mine' });

        expect(added).toEqual([{ uid: 'photos~other', ok: true }]);
        const album = await photos.getNode('photos~album-trip');
        expect(album.name).toEqual({ ok: true, value: 'Holidays' });
        expect(album.album).toMatchObject({ photoCount: 3, coverPhotoNodeUid: 'photos~mine' });
        expect((await photos.getNode('photos~other')).photo?.albums.map((entry) => entry.nodeUid)).toEqual([
            'photos~album-trip',
        ]);
    });

    it('creates an empty album, created now', async () => {
        const photos = createFakePhotosVolume();

        const album = await photos.createAlbum('New');

        expect(album).toMatchObject({ uid: 'photos~album-new-1', name: { ok: true, value: 'New' } });
        expect(album.album?.photoCount).toBe(0);
        expect(Date.now() - album.creationTime.getTime()).toBeLessThan(10_000);
    });

    it('moves a photo of an album to the timeline when saved or marked as favorite, as the backend', async () => {
        const photos = createFakePhotosVolume({
            photos: {
                saved: { name: 'saved.jpg', inTimeline: false },
                favorite: { name: 'favorite.jpg', inTimeline: false },
            },
            albums: { trip: { name: 'Trip', photos: ['saved', 'favorite'] } },
        });

        await Array.fromAsync(photos.savePhotosToTimeline(['photos~saved']));
        await Array.fromAsync(photos.updatePhotos([{ nodeUid: 'photos~favorite', tagsToAdd: [PhotoTag.Favorites] }]));

        expect((await photos.getNode('photos~saved')).parentUid).toBe('photos~root');
        expect((await photos.getNode('photos~favorite')).parentUid).toBe('photos~root');
        // Still in the album.
        expect((await Array.fromAsync(photos.iterateAlbum('photos~album-trip'))).length).toBe(2);
    });

    it('fails to give a thumbnail of a photo without one, as the SDK', async () => {
        const photos = createFakePhotosVolume(albumConfig);

        const [result] = await Array.fromAsync(photos.iterateThumbnails(['photos~other']));

        expect(result).toEqual({ nodeUid: 'photos~other', ok: false, error: 'This item has no image preview' });
    });

    it('makes a node uid from the share and node id of an album URL, and fails for an unknown share', async () => {
        const photos = createFakePhotosVolume(albumConfig);

        expect(await photos.getNodeUid('photos-share', 'album-trip')).toBe('photos~album-trip');
        const error = photos.getNodeUid('unknown', 'album-trip');
        await expect(error).rejects.toBeInstanceOf(ServerError);
        await expect(error).rejects.toMatchObject({ message: 'Invalid ID', code: 2061 });
    });

    it('renames an album to the name of another, and lists the member of a shared album', async () => {
        const photos = createFakePhotosVolume({
            albums: { trip: { name: 'Trip' }, shared: { name: 'Shared', shared: true } },
        });

        await photos.renameNode('photos~album-trip', 'Shared');

        expect((await photos.getNode('photos~album-trip')).name).toEqual({ ok: true, value: 'Shared' });
        expect(await photos.getSharingInfo('photos~album-trip')).toBeUndefined();
        expect((await photos.getSharingInfo('photos~album-shared'))?.members).toMatchObject([
            { inviteeEmail: 'member@example.com', role: 'editor' },
        ]);
    });
});
