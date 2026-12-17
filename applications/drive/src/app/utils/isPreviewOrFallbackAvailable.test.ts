import { isDrivePreviewAvailable, isPreviewOrFallbackAvailable } from './isPreviewOrFallbackAvailable';

it.each(['video/x-matroska', 'video/matroska', 'video/webm', 'video/mp4', 'video/quicktime'])(
    'extends large-file preview and navigation to %s only when enabled',
    (type) => {
        for (const available of [isDrivePreviewAvailable, isPreviewOrFallbackAvailable]) {
            expect(available(type, 10 ** 10, false)).toBe(false);
            expect(available(type, 10 ** 10, true)).toBe(true);
            expect(available('video/x-msvideo', 10 ** 10, true)).toBe(false);
        }
    }
);

it('normalizes MP4 for Proton Stream while preserving the original checks when disabled', () => {
    for (const available of [isDrivePreviewAvailable, isPreviewOrFallbackAvailable]) {
        expect(available(' VIDEO/MP4 ', 42, false)).toBe(false);
        expect(available(' VIDEO/MP4 ', 42, true)).toBe(true);
    }
});

it('keeps the original MIME checks outside supported formats', () => {
    for (const enabled of [false, true]) {
        expect(isPreviewOrFallbackAvailable(undefined, 42, enabled)).toBe(false);
        expect(isPreviewOrFallbackAvailable('image/heic', 42, enabled)).toBe(true);
        expect(isPreviewOrFallbackAvailable(' IMAGE/HEIC ; extra=1', 42, enabled)).toBe(false);
        expect(isDrivePreviewAvailable(' VIDEO/AVI ', 42, enabled)).toBe(false);
    }
});
