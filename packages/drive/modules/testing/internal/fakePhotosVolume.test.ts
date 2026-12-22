import { describe, expect, it } from 'vitest';

import { PhotoTag } from '../../../sdk';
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
});
