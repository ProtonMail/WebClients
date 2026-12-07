import { ThumbnailType } from '@protontech/drive-sdk';

import { SupportedMimeTypes } from '@proton/shared/lib/drive/constants';

import * as constants from '../constants';
import { FileTooLargeError, UnsupportedFormatError } from '../thumbnailError';
import type * as Utils from '../utils';
import { parseMp4Metadata } from './utils/mp4BoxParser';
import type * as Mp4BoxParser from './utils/mp4BoxParser';
import { VideoHandler, getThumbnailSeekTime } from './videoHandler';

vi.mock('../constants', async () => ({
    ...(await vi.importActual('../constants')),
    isIosDevice: false,
    MAX_VIDEO_SIZE_FOR_THUMBNAIL_IOS: 500 * 1024 * 1024,
}));

vi.mock('./utils/mp4BoxParser', async (importOriginal) => {
    const actual = await importOriginal<typeof Mp4BoxParser>();
    return { ...actual, parseMp4Metadata: vi.fn(actual.parseMp4Metadata) };
});

// jsdom can't encode images: the frame capture and the scaling are out of scope here.
vi.mock('./utils/getImageFromCanvas', () => ({
    getImageFromCanvas: vi.fn(async () => Object.assign(new Image(), { src: 'blob:frame' })),
}));

vi.mock('../utils', async (importOriginal) => ({
    ...(await importOriginal<typeof Utils>()),
    scaleImage: vi.fn(async (_img: HTMLImageElement, type: ThumbnailType) => ({
        thumbnail: new Uint8Array([1]),
        type,
    })),
}));

describe('getThumbnailSeekTime', () => {
    test('Seeks a tenth into the video, at most 300 seconds', () => {
        expect(getThumbnailSeekTime(20)).toBe(2);
        expect(getThumbnailSeekTime(3600 * 2)).toBe(300);
    });

    test('Seeks to the first frame when the duration is unknown', () => {
        expect(getThumbnailSeekTime(Infinity)).toBe(0);
        expect(getThumbnailSeekTime(NaN)).toBe(0);
        expect(getThumbnailSeekTime(0)).toBe(0);
        expect(getThumbnailSeekTime(undefined)).toBe(0);
    });
});

describe('VideoHandler', () => {
    let handler: VideoHandler;

    // jsdom's Blob has no `arrayBuffer()`, unlike every browser we support.
    beforeAll(() => {
        if (!Blob.prototype.arrayBuffer) {
            Blob.prototype.arrayBuffer = async function () {
                return new Promise((resolve, reject) => {
                    const reader = new FileReader();
                    reader.onload = () => resolve(reader.result as ArrayBuffer);
                    reader.onerror = () => reject(reader.error);
                    reader.readAsArrayBuffer(this);
                });
            };
        }
    });

    beforeEach(() => {
        // The DOM never loads media: report a loading error like a browser given undecodable data.
        vi.spyOn(HTMLVideoElement.prototype, 'load').mockImplementation(function (this: HTMLVideoElement) {
            queueMicrotask(() => this.dispatchEvent(new Event('error')));
        });
        handler = new VideoHandler();
    });

    describe('canHandle', () => {
        test('Returns true for video MIME types', () => {
            expect(handler.canHandle('video/mp4')).toBe(true);
            expect(handler.canHandle('video/webm')).toBe(true);
            expect(handler.canHandle('video/quicktime')).toBe(true);
            expect(handler.canHandle('video/x-msvideo')).toBe(true);
        });

        test('Returns false for non-video MIME types', () => {
            expect(handler.canHandle('image/jpeg')).toBe(false);
            expect(handler.canHandle('application/pdf')).toBe(false);
            expect(handler.canHandle('text/plain')).toBe(false);
        });
    });

    describe('generate', () => {
        test('Throws UnsupportedFormatError for HEVC video (hev1 in MP4)', async () => {
            // Build a blob containing the 'hev1' codec identifier
            const header = new Uint8Array([0x00, 0x00, 0x00, 0x20, 0x68, 0x65, 0x76, 0x31]); // ...hev1
            const blob = new Blob([header], { type: 'video/mp4' });

            await expect(
                handler.generate(
                    blob,
                    'hevc.mp4',
                    blob.size,
                    SupportedMimeTypes.webp,
                    [ThumbnailType.Type1],
                    'video/mp4'
                )
            ).rejects.toThrow(UnsupportedFormatError);
        });

        test('Throws UnsupportedFormatError for HEVC video (hvc1 in MP4)', async () => {
            const header = new Uint8Array([0x00, 0x00, 0x00, 0x20, 0x68, 0x76, 0x63, 0x31]); // ...hvc1
            const blob = new Blob([header], { type: 'video/mp4' });

            await expect(
                handler.generate(
                    blob,
                    'hevc.mp4',
                    blob.size,
                    SupportedMimeTypes.webp,
                    [ThumbnailType.Type1],
                    'video/mp4'
                )
            ).rejects.toThrow(UnsupportedFormatError);
        });

        test('Throws UnsupportedFormatError for HEVC video in MKV container', async () => {
            const codecId = new TextEncoder().encode('V_MPEGH/ISO/HEVC');
            const padding = new Uint8Array(16);
            const blob = new Blob([padding, codecId], { type: 'video/x-matroska' });

            await expect(
                handler.generate(
                    blob,
                    'hevc.mkv',
                    blob.size,
                    SupportedMimeTypes.webp,
                    [ThumbnailType.Type1],
                    'video/x-matroska'
                )
            ).rejects.toThrow(UnsupportedFormatError);
        });

        test('Throws FileTooLargeError for large videos on iOS', async () => {
            Object.defineProperty(constants, 'isIosDevice', { value: true, writable: true });

            const largeSize = 600 * 1024 * 1024; // 600MB, exceeds 500MB limit
            const blob = new Blob(['video content'], { type: 'video/mp4' });

            await expect(
                handler.generate(
                    blob,
                    'large.mp4',
                    largeSize,
                    SupportedMimeTypes.webp,
                    [ThumbnailType.Type1],
                    'video/mp4'
                )
            ).rejects.toThrow(FileTooLargeError);

            Object.defineProperty(constants, 'isIosDevice', { value: false, writable: true });
        });

        test('Throws UnsupportedFormatError when browser cannot play the video format', async () => {
            const originalCreateElement = document.createElement.bind(document);
            vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
                const element = originalCreateElement(tagName);
                if (tagName === 'video') {
                    (element as HTMLVideoElement).canPlayType = vi.fn().mockReturnValue('');
                }
                return element;
            });

            const blob = new Blob(['video content'], { type: 'video/x-matroska' });

            await expect(
                handler.generate(
                    blob,
                    'test.mkv',
                    blob.size,
                    SupportedMimeTypes.webp,
                    [ThumbnailType.Type1],
                    'video/x-matroska'
                )
            ).rejects.toThrow(UnsupportedFormatError);

            vi.restoreAllMocks();
        });

        test('Falls back to video/mp4 canPlayType check for video/quicktime', async () => {
            const originalCreateElement = document.createElement.bind(document);
            vi.spyOn(document, 'createElement').mockImplementation((tagName: string) => {
                const element = originalCreateElement(tagName);
                if (tagName === 'video') {
                    (element as HTMLVideoElement).canPlayType = vi.fn().mockImplementation((mime: string) => {
                        if (mime === 'video/quicktime') {
                            return '';
                        }
                        if (mime === 'video/mp4') {
                            return 'probably';
                        }
                        return '';
                    });
                }
                return element;
            });

            const blob = new Blob(['video content'], { type: 'video/quicktime' });

            // Should not throw UnsupportedFormatError for canPlayType — it falls
            // through to video frame extraction which throws a different error in
            // the test environment (no real video data).
            await expect(
                handler.generate(
                    blob,
                    'test.mov',
                    blob.size,
                    SupportedMimeTypes.webp,
                    [ThumbnailType.Type1],
                    'video/quicktime'
                )
            ).rejects.not.toThrow(
                expect.objectContaining({
                    message: expect.stringContaining('video format not supported by browser'),
                })
            );

            vi.restoreAllMocks();
        });

        test('Throws UnsupportedFormatError when video extraction fails', async () => {
            const blob = new Blob(['video content'], { type: 'video/mp4' });

            await expect(
                handler.generate(
                    blob,
                    'corrupted.mp4',
                    blob.size,
                    SupportedMimeTypes.webp,
                    [ThumbnailType.Type1],
                    'video/mp4'
                )
            ).rejects.toThrow(UnsupportedFormatError);
        });

        test('UnsupportedFormatError includes proper context for canPlayType rejection', async () => {
            const blob = new Blob(['video content'], { type: 'video/mp4' });

            try {
                await handler.generate(
                    blob,
                    'test.mp4',
                    blob.size,
                    SupportedMimeTypes.webp,
                    [ThumbnailType.Type1],
                    'video/mp4'
                );
                expect.unreachable('Should have thrown UnsupportedFormatError');
            } catch (error) {
                expect(error).toBeInstanceOf(UnsupportedFormatError);
                if (error instanceof UnsupportedFormatError) {
                    expect(error.message).toContain('video format not supported by browser');
                    expect(error.context.stage).toBe('canPlayType check');
                    expect(error.context.originalMimeType).toBe('video/mp4');
                }
            }
        });

        describe('Fragmented MP4 with an unknown duration', () => {
            const REAL_DURATION = 2;
            let seekTargets: number[];
            const { createObjectURL, revokeObjectURL } = URL;

            beforeEach(() => {
                seekTargets = [];
                // Not every jsdom version has them.
                URL.createObjectURL = vi.fn(() => 'blob:video');
                URL.revokeObjectURL = vi.fn();
                vi.spyOn(HTMLVideoElement.prototype, 'canPlayType').mockReturnValue('probably');
                vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
                    drawImage: vi.fn(),
                } as unknown as CanvasRenderingContext2D);
                vi.mocked(parseMp4Metadata).mockReturnValue({
                    width: 1280,
                    height: 720,
                    durationInSeconds: REAL_DURATION,
                });

                // Like Chrome on a fragmented MP4: `duration` is `Infinity` and the dimensions are 0.
                // A seek past the real end gives no frame, reported here as a loading error.
                vi.spyOn(HTMLVideoElement.prototype, 'load').mockImplementation(function (this: HTMLVideoElement) {
                    let currentTime = 0;
                    Object.defineProperty(this, 'duration', { configurable: true, value: Infinity });
                    Object.defineProperty(this, 'currentTime', {
                        configurable: true,
                        get: () => currentTime,
                        set: (time: number) => {
                            seekTargets.push(time);
                            currentTime = time;
                            queueMicrotask(() =>
                                this.dispatchEvent(new Event(time <= REAL_DURATION ? 'seeked' : 'error'))
                            );
                        },
                    });
                    queueMicrotask(() => this.dispatchEvent(new Event('loadedmetadata')));
                });
            });

            afterEach(() => {
                URL.createObjectURL = createObjectURL;
                URL.revokeObjectURL = revokeObjectURL;
                vi.mocked(parseMp4Metadata).mockReset();
                vi.restoreAllMocks();
            });

            test('Seeks within the duration read from the container and generates a Type 1 thumbnail', async () => {
                const blob = new Blob(['fragmented video'], { type: 'video/mp4' });

                const result = await handler.generate(
                    blob,
                    'screen-recording.mp4',
                    blob.size,
                    SupportedMimeTypes.webp,
                    [ThumbnailType.Type1, ThumbnailType.Type2],
                    'video/mp4'
                );

                expect(seekTargets).toEqual([REAL_DURATION / 10]);
                expect(result.thumbnails).toEqual({
                    width: 1280,
                    height: 720,
                    duration: REAL_DURATION,
                    thumbnails: [{ thumbnail: new Uint8Array([1]), type: ThumbnailType.Type1 }],
                });
                // Parsed once, for both the seek and the dimensions.
                expect(parseMp4Metadata).toHaveBeenCalledTimes(1);
            });

            test('Seeks to the first frame when the container has no duration either', async () => {
                vi.mocked(parseMp4Metadata).mockReturnValue(null);
                vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
                vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
                const blob = new Blob(['fragmented video'], { type: 'video/mp4' });

                await handler.generate(
                    blob,
                    'screen-recording.mp4',
                    blob.size,
                    SupportedMimeTypes.webp,
                    [ThumbnailType.Type1],
                    'video/mp4'
                );

                expect(seekTargets).toEqual([0]);
            });
        });

        test('Handler name is VideoHandler', () => {
            expect(handler.handlerName).toBe('VideoHandler');
        });
    });
});
