import { detectImageFormat, resolveImageFile, withExtension } from './imageFormat';

const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
// Start of a real generated image ("/9j/4AAQSkZJRgAB...")
const JPEG_BYTES = Uint8Array.fromBase64('/9j/4AAQSkZJRgABAgAAAQABAAD/');
const WEBP_BYTES = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50]);

describe('detectImageFormat', () => {
    it('detects PNG', () => {
        expect(detectImageFormat(PNG_BYTES)).toEqual({ mimeType: 'image/png', extension: 'png' });
    });

    it('detects JPEG', () => {
        expect(detectImageFormat(JPEG_BYTES)).toEqual({ mimeType: 'image/jpeg', extension: 'jpg' });
    });

    it('detects WebP', () => {
        expect(detectImageFormat(WEBP_BYTES)).toEqual({ mimeType: 'image/webp', extension: 'webp' });
    });

    it('returns undefined for unknown or missing data', () => {
        expect(detectImageFormat(new Uint8Array([1, 2, 3]))).toBeUndefined();
        expect(detectImageFormat(new Uint8Array([]))).toBeUndefined();
        expect(detectImageFormat(undefined)).toBeUndefined();
    });
});

describe('withExtension', () => {
    it('replaces an existing extension', () => {
        expect(withExtension('Lumo generated 2026-12-02 03.07.png', 'jpg')).toBe('Lumo generated 2026-12-02 03.07.jpg');
    });

    it('keeps collision suffixes', () => {
        expect(withExtension('Lumo generated 2026-12-02 03.07 (2).png', 'jpg')).toBe(
            'Lumo generated 2026-12-02 03.07 (2).jpg'
        );
    });

    it('adds an extension when there is none', () => {
        expect(withExtension('image', 'png')).toBe('image.png');
    });
});

describe('resolveImageFile', () => {
    it('corrects a JPEG mislabelled as PNG', () => {
        expect(resolveImageFile(JPEG_BYTES, 'Lumo generated 2026-12-02 03.07.png')).toEqual({
            mimeType: 'image/jpeg',
            filename: 'Lumo generated 2026-12-02 03.07.jpg',
        });
    });

    it('keeps a matching filename untouched', () => {
        expect(resolveImageFile(PNG_BYTES, 'a.png')).toEqual({ mimeType: 'image/png', filename: 'a.png' });
        expect(resolveImageFile(JPEG_BYTES, 'a.jpeg')).toEqual({ mimeType: 'image/jpeg', filename: 'a.jpeg' });
    });

    it('falls back to the given MIME type when the format is unknown', () => {
        expect(resolveImageFile(new Uint8Array([1, 2, 3]), 'a.png', 'image/png')).toEqual({
            mimeType: 'image/png',
            filename: 'a.png',
        });
    });
});
