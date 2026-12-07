import { ThumbnailType } from '@protontech/drive-sdk';

import { SupportedMimeTypes } from '@proton/shared/lib/drive/constants';

import { HandlerRegistry } from '../handlerRegistry';
import { CanvasError, CorruptedImageError, UnsupportedFormatError } from '../thumbnailError';
import { scaleImage } from '../utils';
import type * as thumbnailUtils from '../utils';
import { HeicHandler } from './heicHandler';
import { getImageFromFile } from './utils/getImageFromFile';

vi.mock('heic-to/csp', () => ({
    heicTo: vi.fn(),
}));

vi.mock('./utils/getImageFromFile', () => ({
    getImageFromFile: vi.fn(),
}));

vi.mock('../utils', async (importOriginal) => ({
    ...(await importOriginal<typeof thumbnailUtils>()),
    scaleImage: vi.fn(),
}));

// The test DOM does not implement it; the handler revokes the decoded image's URL when done.
global.URL.revokeObjectURL = vi.fn();

const mockDecodedImage = (width: number, height: number) => {
    vi.mocked(getImageFromFile).mockResolvedValue({ width, height, src: 'blob:decoded' } as HTMLImageElement);
};

describe('HeicHandler', () => {
    let handler: HeicHandler;

    beforeEach(async () => {
        handler = new HeicHandler();
        vi.clearAllMocks();

        const { heicTo } = await import('heic-to/csp');
        vi.mocked(heicTo).mockResolvedValue(new Blob(['jpeg'], { type: 'image/jpeg' }));
        vi.mocked(scaleImage).mockImplementation(async (_img, type) => ({
            type,
            thumbnail: new Uint8Array(new ArrayBuffer(1)),
        }));
    });

    describe('canHandle', () => {
        test('Returns true for HEIC MIME types', () => {
            expect(handler.canHandle('image/heic', 'photo.heic')).toBe(true);
            expect(handler.canHandle('image/heif', 'photo.heif')).toBe(true);
        });

        test('Returns true for HEIC and HEIF image sequence MIME types', () => {
            expect(handler.canHandle('image/heic-sequence', 'burst.heics')).toBe(true);
            expect(handler.canHandle('image/heif-sequence', 'burst.heifs')).toBe(true);
        });

        test('Ignores the case and parameters of the MIME type', () => {
            expect(handler.canHandle('image/HEIC', 'IMG_0001.HEIC')).toBe(true);
            expect(handler.canHandle('Image/Heif; charset=binary', 'photo.heif')).toBe(true);
        });

        test('Returns true for a generic MIME type with a HEIC extension, in any case', () => {
            expect(handler.canHandle('application/octet-stream', 'IMG_0001.HEIC')).toBe(true);
            expect(handler.canHandle('application/octet-stream', 'photo.heif')).toBe(true);
            expect(handler.canHandle('', 'IMG_0001.heic')).toBe(true);
        });

        test('Returns false for a generic MIME type without a HEIC extension', () => {
            expect(handler.canHandle('application/octet-stream', 'archive.bin')).toBe(false);
            expect(handler.canHandle('application/octet-stream', 'heic')).toBe(false);
        });

        test('Returns false for a specific non-HEIC MIME type, whatever the extension', () => {
            expect(handler.canHandle('image/jpeg', 'photo.heic')).toBe(false);
        });

        test('Returns false for non-HEIC MIME types', () => {
            expect(handler.canHandle('image/jpeg', 'photo.jpg')).toBe(false);
            expect(handler.canHandle('image/png', 'photo.png')).toBe(false);
            expect(handler.canHandle('application/pdf', 'doc.pdf')).toBe(false);
        });
    });

    describe('handler selection', () => {
        test.each([
            ['image/heic', 'IMG_0001.HEIC'],
            ['image/HEIC', 'IMG_0001.HEIC'],
            ['image/heic-sequence', 'burst.heics'],
            ['application/octet-stream', 'IMG_0001.HEIC'],
        ])('Selects the HEIC handler for %s %s', async (mimeType, fileName) => {
            const found = await new HandlerRegistry().findHandler(fileName, mimeType, mimeType);

            expect(found?.handlerName).toBe('HeicHandler');
        });
    });

    describe('generate', () => {
        test('Generates Type 1 and HD Type 2 thumbnails for a HEIC photo', async () => {
            mockDecodedImage(4032, 3024);

            const blob = new Blob(['heic content'], { type: 'application/octet-stream' });
            const result = await handler.generate(
                blob,
                'IMG_0001.HEIC',
                blob.size,
                SupportedMimeTypes.webp,
                [ThumbnailType.Type1, ThumbnailType.Type2],
                'application/octet-stream'
            );

            expect(result.thumbnails?.width).toBe(4032);
            expect(result.thumbnails?.height).toBe(3024);
            expect(result.thumbnails?.thumbnails?.map(({ type }) => type)).toEqual([
                ThumbnailType.Type1,
                ThumbnailType.Type2,
            ]);
        });

        test('Generates the HD Type 2 thumbnail even for a small HEIC photo', async () => {
            mockDecodedImage(640, 480);

            const blob = new Blob(['heic content'], { type: 'image/heic' });
            const result = await handler.generate(
                blob,
                'photo.heic',
                blob.size,
                SupportedMimeTypes.webp,
                [ThumbnailType.Type1, ThumbnailType.Type2],
                'image/heic'
            );

            expect(result.thumbnails?.thumbnails?.map(({ type }) => type)).toEqual([
                ThumbnailType.Type1,
                ThumbnailType.Type2,
            ]);
        });

        test('Throws UnsupportedFormatError when HEIC conversion fails', async () => {
            const { heicTo } = await import('heic-to/csp');
            vi.mocked(heicTo).mockRejectedValue(new Error('Conversion failed'));

            const blob = new Blob(['heic content'], { type: 'image/heic' });

            await expect(
                handler.generate(
                    blob,
                    'photo.heic',
                    blob.size,
                    SupportedMimeTypes.webp,
                    [ThumbnailType.Type1],
                    'image/heic'
                )
            ).rejects.toThrow(UnsupportedFormatError);
            expect(getImageFromFile).not.toHaveBeenCalled();
        });

        test('UnsupportedFormatError includes proper context', async () => {
            const { heicTo } = await import('heic-to/csp');
            vi.mocked(heicTo).mockRejectedValue(new Error('Unsupported HEIC variant'));

            const blob = new Blob(['heic content'], { type: 'image/heic' });

            try {
                await handler.generate(
                    blob,
                    'photo.heic',
                    blob.size,
                    SupportedMimeTypes.webp,
                    [ThumbnailType.Type1],
                    'image/heic'
                );
                expect.unreachable('Should have thrown UnsupportedFormatError');
            } catch (error) {
                expect(error).toBeInstanceOf(UnsupportedFormatError);
                if (error instanceof UnsupportedFormatError) {
                    expect(error.message).toContain('HEIC format');
                    expect(error.context.stage).toBe('HEIC conversion');
                    expect(error.context.fileSize).toBe(blob.size);
                }
            }
        });

        test('Keeps the error type when decoding the converted image fails', async () => {
            vi.mocked(getImageFromFile).mockRejectedValue(new CorruptedImageError({ context: {} }));

            const blob = new Blob(['heic content'], { type: 'image/heic' });
            const promise = handler.generate(
                blob,
                'photo.heic',
                blob.size,
                SupportedMimeTypes.webp,
                [ThumbnailType.Type1],
                'image/heic'
            );

            await expect(promise).rejects.toThrow(CorruptedImageError);
            await expect(promise).rejects.not.toThrow(UnsupportedFormatError);
        });

        test('Keeps the error type when drawing the thumbnail fails', async () => {
            mockDecodedImage(4032, 3024);
            vi.mocked(scaleImage).mockRejectedValue(new CanvasError('Failed to draw image on canvas'));

            const blob = new Blob(['heic content'], { type: 'image/heic' });

            await expect(
                handler.generate(
                    blob,
                    'photo.heic',
                    blob.size,
                    SupportedMimeTypes.webp,
                    [ThumbnailType.Type1],
                    'image/heic'
                )
            ).rejects.toThrow(CanvasError);
        });

        test('Handler name is HeicHandler', () => {
            expect(handler.handlerName).toBe('HeicHandler');
        });
    });
});
