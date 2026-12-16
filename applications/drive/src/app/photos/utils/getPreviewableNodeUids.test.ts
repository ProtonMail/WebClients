import { PhotoTag } from '@proton/shared/lib/interfaces/drive/file';

import type { PhotoItem } from '../photos.types';
import { getPreviewableNodeUids } from './getPreviewableNodeUids';

const photo = (nodeUid: string, captureTime: Date, tags: PhotoTag[] = []): PhotoItem => ({
    nodeUid,
    captureTime,
    tags,
    relatedPhotoNodeUids: [],
});

const toMap = (photos: PhotoItem[]) => new Map(photos.map((p) => [p.nodeUid, p]));

describe('getPreviewableNodeUids', () => {
    const older = photo('older', new Date(2026, 8, 1), [PhotoTag.Favorites]);
    const newer = photo('newer', new Date(2026, 10, 1));
    const uploaded = photo('uploaded', new Date(2026, 9, 1), [PhotoTag.Favorites]);

    it('follows capture time, newest first, not the timeline insertion order', () => {
        // A photo uploaded while the preview is open is added at the end of the timeline.
        const timeline = new Set(['newer', 'older', 'uploaded']);

        expect(getPreviewableNodeUids(timeline, toMap([older, newer, uploaded]), [PhotoTag.All], 'newer')).toEqual([
            'newer',
            'uploaded',
            'older',
        ]);
    });

    it('keeps only the photos of the selected tags', () => {
        const timeline = ['newer', 'older', 'uploaded'];

        expect(
            getPreviewableNodeUids(timeline, toMap([older, newer, uploaded]), [PhotoTag.Favorites], 'older')
        ).toEqual(['uploaded', 'older']);
    });

    it('keeps the open photo when it no longer matches the selected tags', () => {
        // Unfavorited from the preview under the Favorites filter.
        const unfavorited = { ...uploaded, tags: [] };

        expect(
            getPreviewableNodeUids(
                ['newer', 'older', 'uploaded'],
                toMap([older, newer, unfavorited]),
                [PhotoTag.Favorites],
                'uploaded'
            )
        ).toEqual(['uploaded', 'older']);
    });

    it('skips uids that are not loaded yet', () => {
        expect(getPreviewableNodeUids(['newer', 'missing'], toMap([newer]), [PhotoTag.All], 'newer')).toEqual([
            'newer',
        ]);
    });
});
