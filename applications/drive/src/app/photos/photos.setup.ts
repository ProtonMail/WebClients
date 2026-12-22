import type { FakePhotosConfig } from '@proton/drive/modules/testing';

const now = new Date();
// Newest first in the timeline, as the e2e preview tests go through them.
const lastMonth = (day: number) => new Date(now.getFullYear(), now.getMonth() - 1, day).toISOString();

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
    },
} satisfies FakePhotosConfig;
