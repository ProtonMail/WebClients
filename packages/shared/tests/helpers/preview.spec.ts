import { SupportedMimeTypes } from '../../lib/drive/constants';
import {
    MAX_PREVIEW_FILE_SIZE,
    MAX_PREVIEW_TEXT_SIZE,
    isPreviewAvailable,
    isPreviewTooLarge,
} from '../../lib/helpers/preview';

describe('isPreviewAvailable()', () => {
    const textTypes = ['text/any', 'application/json'];
    const supportedTypes = [SupportedMimeTypes.jpg, 'video/any', 'audio/any', ...textTypes];
    const unsupportedTypes = ['image/any', 'application/any', 'any'];

    supportedTypes.forEach((type) => {
        describe(`for supported type ${type}`, () => {
            it('should return positive answer without size', () => {
                expect(isPreviewAvailable(type)).toBe(true);
            });

            const size = textTypes.includes(type) ? MAX_PREVIEW_TEXT_SIZE : MAX_PREVIEW_FILE_SIZE;
            it('should return positive answer with reasonable size', () => {
                expect(isPreviewAvailable(type, size / 2)).toBe(true);
            });

            it('should return negative answer with too big size', () => {
                expect(isPreviewAvailable(type, size + 1)).toBe(false);
            });
        });
    });

    unsupportedTypes.forEach((type) => {
        it(`should return negative answer for unsupported ${type} without size`, () => {
            expect(isPreviewAvailable(type)).toBe(false);
        });
    });
});

describe('isPreviewTooLarge', () => {
    // Replaces e2e: tests/drive/features/preview/preview-sizes.test.ts > preview max size > Above 2MB > should show broken image, text, and download button for text files above 2MB
    // Not checked here: what the preview shows (the message, the "Unsupported file" image and the Download button).
    // The e2e test keeps checking it until a browser test of the preview replaces it.
    it('limits a text preview to 2 MB', () => {
        expect(MAX_PREVIEW_TEXT_SIZE).toBe(2 * 1024 * 1024);
        expect(isPreviewTooLarge('text/plain', MAX_PREVIEW_TEXT_SIZE - 1)).toBe(false);
        expect(isPreviewTooLarge('text/plain', MAX_PREVIEW_TEXT_SIZE)).toBe(true);
        expect(isPreviewTooLarge('text/plain', 4 * 1024 * 1024)).toBe(true);
    });

    // Replaces e2e: tests/drive/features/preview/preview-sizes.test.ts > preview max size > Large image > should show broken image, text, and download button for files above 100MB
    // Not checked here: what the preview shows, as above.
    it('limits any other preview to 100 MB', () => {
        expect(MAX_PREVIEW_FILE_SIZE).toBe(100 * 1024 * 1024);
        expect(isPreviewTooLarge('image/jpeg', 4 * 1024 * 1024)).toBe(false);
        expect(isPreviewTooLarge('image/jpeg', MAX_PREVIEW_FILE_SIZE - 1)).toBe(false);
        expect(isPreviewTooLarge('image/jpeg', MAX_PREVIEW_FILE_SIZE)).toBe(true);
        expect(isPreviewTooLarge('image/jpeg', 104 * 1024 * 1024)).toBe(true);
    });

    it('does not limit a file without a type or a size', () => {
        expect(isPreviewTooLarge(undefined, MAX_PREVIEW_FILE_SIZE)).toBe(false);
        expect(isPreviewTooLarge('image/jpeg', undefined)).toBe(false);
    });
});
