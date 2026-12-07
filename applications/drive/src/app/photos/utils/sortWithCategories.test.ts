import type { PhotoItem } from '../photos.types';
import { sortWithCategories } from './sortWithCategories';

const photo = (nodeUid: string, captureTime: Date): PhotoItem => ({
    nodeUid,
    captureTime,
    tags: [],
    relatedPhotoNodeUids: [],
});

describe('sortWithCategories', () => {
    beforeEach(() => {
        vi.useFakeTimers().setSystemTime(new Date(2026, 10, 19, 12));
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    // Replaces e2e: tests/drive/features/upload/photos/exif.test.ts > EXIF handling > ${tag} > Valid EXIF value
    // Replaces e2e: tests/drive/features/upload/photos/exif.test.ts > EXIF handling > ${tag} > Invalid EXIF value
    // The month labels the e2e test selects; the capture time itself is in
    // packages/drive/modules/extendedAttributes/photosCaptureTime.test.ts.
    it('groups the photos by month, latest first', () => {
        const thisMonth = photo('this-month', new Date(2026, 10, 2));
        const thisYear = photo('this-year', new Date(2026, 2, 10));
        const lastYear = photo('last-year', new Date(2014, 4, 14));
        const sameMonth = photo('same-month', new Date(2014, 4, 20));

        expect(sortWithCategories([lastYear, thisMonth, sameMonth, thisYear])).toEqual([
            'This month',
            thisMonth,
            'March',
            thisYear,
            'May 2014',
            sameMonth,
            lastYear,
        ]);
    });

    it('groups a photo without a valid capture time under an unknown date', () => {
        const unknown = photo('unknown', new Date(NaN));

        expect(sortWithCategories([unknown])).toEqual(['Unknown date', unknown]);
    });
});
