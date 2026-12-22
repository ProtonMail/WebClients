import type { FakePhotosConfig } from '@proton/drive/modules/testing';

const now = new Date();
// Newest first in the timeline, as the e2e preview tests go through them.
const lastMonth = (day: number) => new Date(now.getFullYear(), now.getMonth() - 1, day).toISOString();

/**
 * The photos and albums of the e2e test accounts (users.testSuites.albums and albumsActions), as Scenario10Photos and
 * scenario10Albums (tests/drive/data/files.ts) name them, with their tags.
 */
export const scenario10 = {
    photos: {
        // Scenario10Photos
        catBush: { name: 'activeTaggedFileInStream-1.jpg', captureTime: now.toISOString(), tags: ['Favorites'] },
        threeCats: { name: 'activeTaggedFileInStream-2.jpg', captureTime: now.toISOString(), tags: ['LivePhotos'] },
        noThumbnail: { name: 'activeTaggedFileInStream-3.jpg', captureTime: now.toISOString(), thumbnail: false },
        videoTree: { name: 'activeVideoFileInStream-1.jpg', captureTime: lastMonth(20), tags: ['Videos'] },
        catWindow: { name: 'activeTaggedFileInStream-4.jpg', captureTime: lastMonth(15) },
        catDoor: { name: 'activeFileInStreamAndAlbum.jpg', captureTime: lastMonth(10) },
        catBlackBack: { name: 'activeTaggedFileInStream-5.jpg', captureTime: '2023-01-15T00:00:00Z' },
        burstOnly: { name: 'burst.jpg', captureTime: '2022-12-17T00:00:00Z', tags: ['Bursts'] },
        rawOnly: { name: 'raw.jpg', captureTime: '2022-12-16T00:00:00Z', tags: ['Raw'] },
        protonMailLogo: {
            name: 'activeTaggedFileInStream-6.jpg',
            captureTime: '2022-12-15T00:00:00Z',
            tags: ['Bursts', 'Raw'],
        },
        // scenario10Albums.albumForPhotos: in the album only.
        albumCatBlackBack: {
            name: 'activeTaggedFileInAlbum-3.jpg',
            captureTime: '2023-06-06T00:00:00Z',
            inTimeline: false,
        },
        albumThreeCats: { name: 'activeFileInAlbum.jpg', captureTime: '2023-06-05T00:00:00Z', inTimeline: false },
        albumTreeVideo: {
            name: 'activeVideoFileInAlbum-1.jpg',
            captureTime: '2023-06-04T00:00:00Z',
            inTimeline: false,
        },
        albumChessCat: {
            name: 'activeTaggedFileInAlbum-1.jpg',
            captureTime: '2023-06-03T00:00:00Z',
            inTimeline: false,
        },
        albumCatWindow: {
            name: 'activeTaggedFileInAlbum-2.jpg',
            captureTime: '2023-06-02T00:00:00Z',
            inTimeline: false,
        },
        albumNoThumbnail: {
            name: 'activeFileInAlbumNoXAttrNoThumb.jpg',
            captureTime: '2023-06-01T00:00:00Z',
            inTimeline: false,
            thumbnail: false,
        },
        // scenario10Albums.uploadedByShareUser
        sharedCatInBush: {
            name: 'activeFileInAlbumByAnonymousUser.jpg',
            captureTime: '2023-05-02T00:00:00Z',
            inTimeline: false,
        },
        sharedCatDoor: {
            name: 'activeFileInAlbumByOtherUser.jpg',
            captureTime: '2023-05-01T00:00:00Z',
            inTimeline: false,
        },
    },
    albums: {
        uploadedByShareUser: {
            name: 'album-for-photos-uploaded-by-other-user',
            shared: true,
            photos: ['sharedCatInBush', 'sharedCatDoor'],
        },
        albumForPhotos: {
            name: 'album-for-photos',
            // The first one added is the cover.
            photos: [
                'albumThreeCats',
                'albumCatBlackBack',
                'albumTreeVideo',
                'albumChessCat',
                'albumCatWindow',
                'albumNoThumbnail',
            ],
        },
        withInvitation: { name: 'album-with-invitation', shared: true },
        photosInStream: { name: 'album-for-photos-in-stream', photos: ['catDoor'] },
        activeAlbumShared: { name: 'activeAlbum-shared', shared: true },
    },
} satisfies FakePhotosConfig;
