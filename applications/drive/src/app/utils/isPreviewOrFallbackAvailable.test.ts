import {
    getStreamMimeType,
    isDrivePreviewAvailable,
    isPreviewOrFallbackAvailable,
} from './isPreviewOrFallbackAvailable';

it.each(['video/x-matroska', 'video/matroska', 'video/webm', 'video/mp4', 'video/quicktime'])(
    'extends large-file preview and navigation to %s only when enabled',
    (type) => {
        for (const available of [isDrivePreviewAvailable, isPreviewOrFallbackAvailable]) {
            expect(available(type, 10 ** 10, undefined, false)).toBe(false);
            expect(available(type, 10 ** 10, undefined, true)).toBe(true);
            expect(available('video/x-msvideo', 10 ** 10, undefined, true)).toBe(false);
        }
    }
);

it('normalizes MP4 for Proton Stream while preserving the original checks when disabled', () => {
    for (const available of [isDrivePreviewAvailable, isPreviewOrFallbackAvailable]) {
        expect(available(' VIDEO/MP4 ', 42, undefined, false)).toBe(false);
        expect(available(' VIDEO/MP4 ', 42, undefined, true)).toBe(true);
    }
});

it('keeps the original MIME checks outside supported formats', () => {
    for (const enabled of [false, true]) {
        expect(isPreviewOrFallbackAvailable(undefined, 42, undefined, enabled)).toBe(false);
        expect(isPreviewOrFallbackAvailable('image/heic', 42, undefined, enabled)).toBe(true);
        expect(isPreviewOrFallbackAvailable(' IMAGE/HEIC ; extra=1', 42, undefined, enabled)).toBe(false);
        expect(isDrivePreviewAvailable(' VIDEO/AVI ', 42, undefined, enabled)).toBe(false);
    }
});

it('uses the MKV extension for generic binary files with either player', () => {
    for (const available of [isDrivePreviewAvailable, isPreviewOrFallbackAvailable]) {
        const binary = 'application/octet-stream';
        expect(available(binary, 10 ** 10, 'film.MKV', true)).toBe(true);
        expect(available(binary, 42, 'film.mkv', false)).toBe(true);
        expect(available(binary, 42, 'film.mkv.exe', true)).toBe(false);
        expect(available(binary, 42, undefined, true)).toBe(false);
        expect(available('application/zip', 42, 'film.mkv', true)).toBe(false);
    }
});

it.each([
    ['movie.MKV', 'video/matroska'],
    ['movie.webm', 'video/webm'],
    ['movie.part.Mp4', 'video/mp4'],
    ['movie.m4v', 'video/mp4'],
    ['movie.mov', 'video/quicktime'],
])('infers the stream type for %s only when metadata is missing or generic', (name, expected) => {
    for (const type of [undefined, '', 'application/octet-stream; charset=binary']) {
        expect(getStreamMimeType(type, name)).toBe(expected);
        expect(getStreamMimeType(type, name, 'previous')).toBe(type);
        expect(isDrivePreviewAvailable(type, 42, name)).toBe(true);
        expect(isDrivePreviewAvailable(type, 10 ** 10, name, true)).toBe(true);
        expect(isDrivePreviewAvailable(type, 10 ** 10, name, false)).toBe(false);
    }
    expect(getStreamMimeType('video/x-matroska', name)).toBe('video/x-matroska');
    expect(getStreamMimeType('application/zip', name)).toBe('application/zip');
});

it.each(['mp4', 'movie.avi', 'movie.mp4.exe', 'movie', undefined])('does not infer a stream type from %s', (name) => {
    expect(getStreamMimeType(undefined, name)).toBeUndefined();
});
