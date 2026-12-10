import { ThumbnailType } from '@protontech/drive-sdk';
import { assert, describe, expect, it, vi } from 'vitest';

import { THUMBNAIL_MAX_SIDE } from '@proton/shared/lib/drive/constants';

import type * as constants from './constants';
import { generateThumbnail } from './thumbnailGenerator';

// The generator gives up after 10 s on the user's device. The 5 MB HEIC file can take longer under load, and this test
// checks what the decoders make, not how fast.
vi.mock('./constants', async (importOriginal) => ({
    ...(await importOriginal<typeof constants>()),
    THUMBNAIL_GENERATION_TIMEOUT_MS: 30_000,
}));

type Fixture = {
    /** An e2e test file, in tests/drive/data/files. */
    path: string;
    /** The type the browser gives the picked file. It has none for RAW files. */
    type: string;
    /** The type the generator detects. */
    mimeType: string;
};

const images: Fixture[] = [
    { path: 'thumbnails/image.bmp', type: 'image/bmp', mimeType: 'image/bmp' },
    { path: 'thumbnails/image.gif', type: 'image/gif', mimeType: 'image/gif' },
    { path: 'thumbnails/image.ico', type: 'image/x-icon', mimeType: 'image/x-icon' },
    { path: 'thumbnails/image.svg', type: 'image/svg+xml', mimeType: 'image/svg+xml' },
    { path: 'thumbnails/image.jpeg', type: 'image/jpeg', mimeType: 'image/jpeg' },
];

const rawImages: Fixture[] = [
    { path: 'raw/image.dng', type: '', mimeType: 'image/x-adobe-dng' },
    { path: 'raw/image.arw', type: '', mimeType: 'image/x-sony-arw' },
    { path: 'raw/image.heic', type: 'image/heic', mimeType: 'image/heic' },
    { path: 'raw/image.cr3', type: '', mimeType: 'image/x-canon-cr3' },
];

const loadFile = async ({ path, type }: Fixture) => {
    // Two parts, so Vite can resolve the URL (one `*` per path part).
    const [folder, name] = path.split('/');
    const response = await fetch(new URL(`../../../../../tests/drive/data/files/${folder}/${name}`, import.meta.url));
    // tests/ is stripped from the public mirror.
    assert(response.ok, `Missing test file tests/drive/data/files/${path}`);
    return new File([await response.blob()], name, { type });
};

// Generates the thumbnails as an upload does, and checks the thumbnail decodes as an image.
const expectThumbnail = async (fixture: Fixture) => {
    const file = await loadFile(fixture);

    const { mimeTypePromise, thumbnailsPromise } = generateThumbnail(file, file.name, file.size);

    expect(await mimeTypePromise).toBe(fixture.mimeType);
    const generated = await thumbnailsPromise;
    if (!generated.ok) {
        throw generated.error;
    }
    const thumbnail = generated.result?.thumbnails?.find(({ type }) => type === ThumbnailType.Type1);
    assert(thumbnail, `${file.name} should have a thumbnail`);

    const image = await createImageBitmap(new Blob([thumbnail.thumbnail]));
    expect(Math.min(image.width, image.height)).toBeGreaterThan(0);
    expect(Math.max(image.width, image.height)).toBeLessThanOrEqual(THUMBNAIL_MAX_SIDE);
};

describe('Thumbnail generator', () => {
    // Same thumbnail check as e2e thumbnails.test.ts "Should be produced when uploading supported image file", without
    // the upload.
    // Browser: real image decoding and canvas, which happy-dom doesn't have.
    it.each(images)('makes the thumbnail of the image $path', expectThumbnail);

    // Same thumbnail check as e2e thumbnails-raw.test.ts "Should be produced when uploading certain RAW images file".
    // HEIC and RAW are decoded in WASM workers: a few seconds for the large ones.
    it.each(rawImages)('makes the thumbnail of the RAW or HEIC photo $path', expectThumbnail, 35_000);
});
