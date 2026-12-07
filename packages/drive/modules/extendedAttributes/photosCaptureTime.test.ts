import { readFileSync } from 'fs';
import { join } from 'path';

import { generatePhotosExtendedAttributes } from './photosExtendedAttributesGenerator';

// The photos of the e2e tests (see fixtures/exif/README.md): each has one date tag (named after its exiftool name),
// valid (2014:05:14 00:00:00) or invalid (2021:01:01 00:00:9000000).
const EXIF_PHOTOS = join(__dirname, 'fixtures/exif');

const loadPhoto = (path: string, lastModified: Date) =>
    new File([readFileSync(path)], 'photo.jpg', { type: 'image/jpeg', lastModified: lastModified.getTime() });

const tags = [
    {
        tag: 'DateTime',
        valid: join(EXIF_PHOTOS, 'valid/ModifyDate.jpg'),
        invalid: join(EXIF_PHOTOS, 'invalid/ModifyDate.jpg'),
    },
    {
        tag: 'DateTimeDigitized',
        valid: join(EXIF_PHOTOS, 'valid/CreateDate.jpg'),
        invalid: join(EXIF_PHOTOS, 'invalid/CreateDate.jpg'),
    },
    {
        tag: 'DateTimeOriginal',
        valid: join(EXIF_PHOTOS, 'valid/DateTimeOriginal.jpg'),
        invalid: join(EXIF_PHOTOS, 'invalid/DateTimeOriginal.jpg'),
    },
];

const lastModified = new Date('2024-06-15T10:00:00Z');

describe('Photo capture time', () => {
    // Replaces e2e: tests/drive/features/upload/photos/exif.test.ts > EXIF handling > ${tag} > Valid EXIF value
    // Not checked here: the upload sends the capture time (PhotosUploadExecutor.test.ts checks the metadata it
    // sends) and the timeline groups photos by the month of their capture time
    // (applications/drive/src/app/photos/utils/sortWithCategories.test.ts).
    it.each(tags)('is the date of the $tag tag', async ({ valid }) => {
        const { captureTime } = await generatePhotosExtendedAttributes(loadPhoto(valid, lastModified), 'image/jpeg');

        // No time zone offset in the photo: the date is local.
        expect(captureTime).toEqual(new Date(2014, 4, 14));
    });

    // Replaces e2e: tests/drive/features/upload/photos/exif.test.ts > EXIF handling > ${tag} > Invalid EXIF value
    // Not checked here: the upload and the timeline, as above.
    it.each(tags)('is the file modification date when the $tag tag is invalid', async ({ invalid }) => {
        const { captureTime } = await generatePhotosExtendedAttributes(loadPhoto(invalid, lastModified), 'image/jpeg');

        expect(captureTime).toEqual(lastModified);
    });
});
