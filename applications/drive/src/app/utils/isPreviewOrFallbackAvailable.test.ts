import { isDrivePreviewAvailable, isPreviewOrFallbackAvailable } from './isPreviewOrFallbackAvailable';

it('only extends large-file preview and navigation to enabled Matroska videos', () => {
    for (const available of [isDrivePreviewAvailable, isPreviewOrFallbackAvailable]) {
        expect(available('video/x-matroska', 10 ** 10)).toBe(false);
        expect(available('video/x-matroska', 10 ** 10, true)).toBe(true);
        expect(available('video/webm', 10 ** 10, true)).toBe(available('video/webm', 10 ** 10));
    }
});

it('keeps the original MIME checks outside Matroska playback', () => {
    for (const enabled of [false, true]) {
        expect(isPreviewOrFallbackAvailable(undefined, 42, enabled)).toBe(false);
        expect(isPreviewOrFallbackAvailable('image/heic', 42, enabled)).toBe(true);
        expect(isPreviewOrFallbackAvailable(' IMAGE/HEIC ; extra=1', 42, enabled)).toBe(false);
        expect(isDrivePreviewAvailable(' VIDEO/MP4 ', 42, enabled)).toBe(false);
    }
});
