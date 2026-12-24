import { act, renderHook, waitFor } from '@testing-library/react';

import { mountNativeVideoPlayer, mountVideoPlayer } from '@proton/drive/modules/videoPreview';
import type { DownloadController, ProtonDriveClient, SeekableReadableStream } from '@proton/drive/sdk';
import { traceError } from '@proton/shared/lib/helpers/sentry';

import { initDownloadSW } from '../../modules/fileSaver/download';
import { isFragmentedMp4, startMseStream } from './mseStreaming';
import { useVideoStreaming } from './streaming';
import { createVideoDiagnostics } from './videoDiagnostics';

vi.mock('../../modules/fileSaver/download');
vi.mock('@proton/drive/modules/videoPreview', () => ({
    mountNativeVideoPlayer: vi.fn(),
    mountVideoPlayer: vi.fn(),
}));
vi.mock('@proton/shared/lib/helpers/sentry', async () => ({
    ...(await vi.importActual('@proton/shared/lib/helpers/sentry')),
    traceError: vi.fn(),
}));
const mockedInitDownloadSW = vi.mocked(initDownloadSW);

// Force the Service Worker path: MSE detection is irrelevant to this test, and stubbing it
// out avoids having to fabricate a byte-accurate fragmented-mp4 header just to sniff past it.
vi.mock('./mseStreaming', async () => ({
    ...(await vi.importActual('./mseStreaming')),
    isFragmentedMp4: vi.fn().mockReturnValue(false),
    startMseStream: vi.fn(),
}));

function createFakeSeekableStream(header = new Uint8Array(0), done = true): SeekableReadableStream {
    return Object.assign(new ReadableStream<Uint8Array<ArrayBuffer>>(), {
        seek: async () => {},
        read: async (): Promise<{ value: Uint8Array<ArrayBuffer>; done: boolean }> => ({
            value: header,
            done,
        }),
    });
}

function createFakeDrive(
    header?: Uint8Array<ArrayBuffer>,
    getSeekableStream = () => createFakeSeekableStream(header)
): Pick<ProtonDriveClient, 'getFileDownloader'> {
    return {
        getFileDownloader: async () => ({
            getClaimedSizeInBytes: () => header?.length,
            getSeekableStream,
            downloadToStream: (): DownloadController => {
                throw new Error('not implemented in fake');
            },
            unsafeDownloadToStream: (): DownloadController => {
                throw new Error('not implemented in fake');
            },
        }),
    };
}

// Everything downstream of the fakes above resolves in a handful of microtask ticks
// (no real network/timer involved), so a small bounded poll is enough and never flaky-slow.
async function waitForUrl(getUrl: () => string | undefined, expected: string) {
    for (let attempt = 0; attempt < 20; attempt++) {
        if (getUrl() === expected) {
            return;
        }
        await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
    }
    throw new Error(`Timed out waiting for url to become "${expected}", last seen "${getUrl()}"`);
}

describe('useVideoStreaming', () => {
    const ebml = Uint8Array.of(0x1a, 0x45, 0xdf, 0xa3);
    const isoBox = (box: string) => Uint8Array.of(0, 0, 0, 12, ...new TextEncoder().encode(box));

    beforeEach(() => {
        vi.clearAllMocks();
        mockedInitDownloadSW.mockResolvedValue(undefined);
        vi.mocked(isFragmentedMp4).mockReturnValue(false);

        Object.defineProperty(navigator, 'serviceWorker', {
            value: {
                ready: Promise.resolve(),
                addEventListener: vi.fn(),
                removeEventListener: vi.fn(),
            },
            configurable: true,
        });
    });

    it.each(['video/mp4', 'video/quicktime', 'video/webm'])(
        'keeps native playback for %s when Proton Stream is off',
        async (mimeType) => {
            const drive = createFakeDrive(mimeType === 'video/webm' ? ebml : isoBox('ftyp'));
            const { result } = renderHook(() => useVideoStreaming({ drive, nodeUid: 'node-1', mimeType }));

            await waitForUrl(() => result.current?.url, '/sw/stream/stream-id-for-node-1');
            expect(result.current?.mountPlayer).toBeUndefined();
            expect(mountVideoPlayer).not.toHaveBeenCalled();
        }
    );

    it('keeps native MSE for a fragmented MP4 when Proton Stream is off', async () => {
        vi.mocked(isFragmentedMp4).mockReturnValue(true);
        vi.mocked(startMseStream).mockReturnValue({ url: 'blob:mock', dispose: vi.fn(), onSeek: vi.fn() });
        const header = isoBox('ftyp');
        const headerStream = createFakeSeekableStream(header, false);
        const nativeStream = createFakeSeekableStream();
        const getSeekableStream = vi.fn(() => nativeStream).mockReturnValueOnce(headerStream);
        const drive = createFakeDrive(header, getSeekableStream);
        const { result } = renderHook(() => useVideoStreaming({ drive, nodeUid: 'node-1', mimeType: 'video/mp4' }));

        await waitForUrl(() => result.current?.url, 'blob:mock');
        expect(result.current?.mountPlayer).toBeUndefined();
        expect(mockedInitDownloadSW).not.toHaveBeenCalled();
        const mseOptions = vi.mocked(startMseStream).mock.lastCall?.[0];
        expect(mseOptions?.initSegment).toEqual(header);
        expect(mseOptions?.createStream()).toBe(nativeStream);
        expect(getSeekableStream).toHaveBeenCalledTimes(2);
    });

    it('waits for the service worker to take control with Proton Stream off', async () => {
        const controlled = Promise.withResolvers<void>();
        mockedInitDownloadSW.mockReturnValueOnce(controlled.promise);
        const { result } = renderHook(() =>
            useVideoStreaming({ drive: createFakeDrive(), nodeUid: 'node-1', mimeType: 'video/mp4' })
        );

        await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
        expect(mockedInitDownloadSW).toHaveBeenCalledOnce();
        expect(result.current).toMatchObject({ url: undefined, isLoading: true });

        await act(async () => controlled.resolve());
        await waitForUrl(() => result.current?.url, '/sw/stream/stream-id-for-node-1');
    });

    it('falls back to a buffered preview without a service worker when Proton Stream is off', () => {
        Object.defineProperty(navigator, 'serviceWorker', { value: undefined, configurable: true });
        const drive = { getFileDownloader: vi.fn() };
        const { result } = renderHook(() => useVideoStreaming({ drive, nodeUid: 'node-1', mimeType: 'video/mp4' }));

        expect(result.current).toBeUndefined();
        expect(drive.getFileDownloader).not.toHaveBeenCalled();
    });

    it('retries a file with Proton Stream when native playback had failed', async () => {
        const drive = createFakeDrive(Uint8Array.of(0x1a, 0x45, 0xdf, 0xa3));
        const { result, rerender } = renderHook(
            ({ enableStreamPlayer }: { enableStreamPlayer: boolean }) =>
                useVideoStreaming({ drive, nodeUid: 'node-1', mimeType: 'video/x-matroska', enableStreamPlayer }),
            { initialProps: { enableStreamPlayer: false } }
        );

        await waitForUrl(() => result.current?.url, '/sw/stream/stream-id-for-node-1');
        act(() => result.current?.onVideoPlaybackError(new Error('Native playback unavailable')));
        expect(result.current).toBeUndefined();

        rerender({ enableStreamPlayer: true });

        await waitFor(() => expect(result.current?.mountPlayer).toEqual(expect.any(Function)));
    });

    it.each([
        ['video/x-matroska', ebml],
        ['video/webm', ebml],
        ['video/mp4', isoBox('ftyp')],
        ['video/quicktime', isoBox('ftyp')],
        ['video/quicktime', isoBox('moov')],
        ['video/quicktime', isoBox('wide')],
        ['video/quicktime', isoBox('mdat')],
    ] as const)('selects the sandbox for a matching %s header', async (mimeType, header) => {
        const drive = createFakeDrive(header);
        const { result } = renderHook(() =>
            useVideoStreaming({ enableStreamPlayer: true, drive, nodeUid: 'node-1', mimeType })
        );
        await waitFor(() => expect(result.current?.mountPlayer).toEqual(expect.any(Function)));
        expect(result.current?.isLoading).toBe(false);
        expect(mockedInitDownloadSW).not.toHaveBeenCalled();
    });

    it('hands the sandbox the inspected bytes and reuses the open SDK stream once', async () => {
        const stream = createFakeSeekableStream(ebml, false);
        const getSeekableStream = vi.fn(() => createFakeSeekableStream(ebml)).mockReturnValueOnce(stream);
        const drive = createFakeDrive(ebml, getSeekableStream);
        const { result } = renderHook(() =>
            useVideoStreaming({ enableStreamPlayer: true, drive, nodeUid: 'node-1', mimeType: 'video/webm' })
        );

        await waitFor(() => expect(result.current?.mountPlayer).toEqual(expect.any(Function)));
        const onReady = vi.fn();
        result.current?.mountPlayer?.(document.createElement('div'), onReady);
        const mountCall = vi.mocked(mountVideoPlayer).mock.lastCall;
        expect(mountCall?.[4]?.onReady).toBe(onReady);
        expect(mountCall?.[4]?.initialBytes).toEqual(ebml);
        expect(mountCall?.[2]()).toBe(stream);
        expect(getSeekableStream).toHaveBeenCalledOnce();
        expect(mountCall?.[2]()).not.toBe(stream);
        expect(getSeekableStream).toHaveBeenCalledTimes(2);
    });

    it('pins the header and background readers to the same revision', async () => {
        const fake = createFakeDrive(ebml);
        const drive = {
            getFileDownloader: vi.fn(fake.getFileDownloader),
            getNode: vi
                .fn<ProtonDriveClient['getNode']>()
                .mockResolvedValue({ activeRevision: { uid: 'rev' } } as Awaited<
                    ReturnType<ProtonDriveClient['getNode']>
                >),
            getFileRevisionDownloader: vi.fn(fake.getFileDownloader),
        };
        const { result } = renderHook(() =>
            useVideoStreaming({
                drive,
                nodeUid: 'node',
                mimeType: 'video/webm',
                enableStreamPlayer: true,
            })
        );
        await waitFor(() => expect(result.current?.mountPlayer).toEqual(expect.any(Function)));
        result.current?.mountPlayer?.(document.createElement('div'), vi.fn());
        const openReader = vi.mocked(mountVideoPlayer).mock.lastCall?.[4]?.openReader;
        const signal = new AbortController().signal;
        await openReader?.(signal);
        expect(drive.getFileRevisionDownloader).toHaveBeenNthCalledWith(1, 'rev', expect.any(AbortSignal));
        expect(drive.getFileRevisionDownloader).toHaveBeenNthCalledWith(2, 'rev', signal);
        expect(drive.getFileDownloader).not.toHaveBeenCalled();
    });

    it('aborts the SDK downloader when the preview closes', async () => {
        const client = createFakeDrive(ebml);
        const getFileDownloader = vi.fn(client.getFileDownloader);
        const { result, unmount } = renderHook(() =>
            useVideoStreaming({
                enableStreamPlayer: true,
                drive: { getFileDownloader },
                nodeUid: 'node-1',
                mimeType: 'video/webm',
            })
        );

        await waitFor(() => expect(result.current?.mountPlayer).toEqual(expect.any(Function)));
        const signal = getFileDownloader.mock.calls[0][1];
        expect(signal?.aborted).toBe(false);
        unmount();
        expect(signal?.aborted).toBe(true);
    });

    it.each([
        ['video/webm', isoBox('ftyp')],
        ['video/x-matroska', Uint8Array.of(0)],
        ['video/mp4', ebml],
        ['video/mp4', isoBox('wide')],
        ['video/quicktime', isoBox('ft')],
        ['video/x-msvideo', isoBox('ftyp')],
    ] as const)('keeps native playback for a mismatched %s header', async (mimeType, header) => {
        const drive = createFakeDrive(header);
        const { result } = renderHook(() =>
            useVideoStreaming({ enableStreamPlayer: true, drive, nodeUid: 'node-1', mimeType })
        );
        await waitForUrl(() => result.current?.url, '/sw/stream/stream-id-for-node-1');
        expect(result.current?.mountPlayer).toBeUndefined();
    });

    it('returns to native MSE when the sandbox rejects a fragmented MP4', async () => {
        vi.mocked(isFragmentedMp4).mockReturnValue(true);
        vi.mocked(startMseStream).mockReturnValue({ url: 'blob:fallback', dispose: vi.fn(), onSeek: vi.fn() });
        const drive = createFakeDrive(isoBox('ftyp'));
        const diagnostics = createVideoDiagnostics('video/mp4');
        const { result } = renderHook(() =>
            useVideoStreaming({
                diagnostics,
                enableStreamPlayer: true,
                drive,
                nodeUid: 'node-1',
                mimeType: 'video/mp4',
            })
        );
        await waitFor(() => expect(result.current?.mountPlayer).toEqual(expect.any(Function)));
        result.current?.mountPlayer?.(document.createElement('div'), vi.fn());
        act(() => vi.mocked(mountVideoPlayer).mock.lastCall?.[3]({ code: 'delayed_start', phase: 'playback' }));
        await waitForUrl(() => result.current?.url, 'blob:fallback');
        expect(traceError).not.toHaveBeenCalled();
        expect(diagnostics.snapshot()).toMatchObject({
            route: 'mse',
            lastIssue: { phase: 'playback', code: 'delayed_start', format: 'mp4', route: 'sandbox' },
        });
        expect(mockedInitDownloadSW).not.toHaveBeenCalled();
    });

    it('falls back to the service worker after sandbox failure', async () => {
        const drive = createFakeDrive(Uint8Array.of(0x1a, 0x45, 0xdf, 0xa3));
        const { result } = renderHook(() =>
            useVideoStreaming({ enableStreamPlayer: true, drive, nodeUid: 'node-1', mimeType: 'video/x-matroska' })
        );
        await waitFor(() => expect(result.current?.mountPlayer).toEqual(expect.any(Function)));
        result.current?.mountPlayer?.(document.createElement('div'), vi.fn());
        act(() => vi.mocked(mountVideoPlayer).mock.lastCall?.[3]({ code: 'unsupported_audio', phase: 'playback' }));
        await waitForUrl(() => result.current?.url, '/sw/stream/stream-id-for-node-1');
        expect(result.current?.mountPlayer).toBeUndefined();
    });

    it('plays the original with Proton Stream controls after the sandbox rejects an AAC layout', async () => {
        vi.mocked(isFragmentedMp4).mockReturnValue(true);
        const swReady = Promise.withResolvers<void>();
        mockedInitDownloadSW.mockReturnValueOnce(swReady.promise);
        const drive = createFakeDrive(isoBox('ftyp'));
        const { result } = renderHook(() =>
            useVideoStreaming({ enableStreamPlayer: true, drive, nodeUid: 'node-1', mimeType: 'video/mp4' })
        );

        await waitFor(() => expect(result.current?.mountPlayer).toEqual(expect.any(Function)));
        result.current?.mountPlayer?.(document.createElement('div'), vi.fn());
        act(() =>
            vi.mocked(mountVideoPlayer).mock.lastCall?.[3]({ code: 'unsupported_aac_layout', phase: 'playback' })
        );
        expect(result.current).toMatchObject({ isLoading: true, url: undefined });
        expect(result.current?.mountPlayer).toBeUndefined();

        await act(async () => swReady.resolve());
        await waitForUrl(() => result.current?.url, '/sw/stream/stream-id-for-node-1');
        expect(startMseStream).not.toHaveBeenCalled();
        const mount = document.createElement('div');
        const dispose = vi.fn();
        vi.mocked(mountNativeVideoPlayer).mockReturnValueOnce(dispose);
        const onReady = vi.fn();
        expect(result.current?.mountPlayer?.(mount, onReady)).toBe(dispose);
        expect(mountNativeVideoPlayer).toHaveBeenCalledWith(
            mount,
            '/sw/stream/stream-id-for-node-1',
            result.current?.onVideoPlaybackError,
            undefined,
            onReady
        );
        act(() => vi.mocked(mountNativeVideoPlayer).mock.lastCall?.[2](new Event('error')));
        expect(result.current).toBeUndefined();
    });

    it('reports a synchronous startup exception once without its message, cause, node or MIME parameters', async () => {
        const drive = createFakeDrive(ebml);
        vi.mocked(mountVideoPlayer).mockImplementationOnce(() => {
            throw new Error('private-file.webm');
        });
        const diagnostics = createVideoDiagnostics('video/webm; name=private-file.webm');
        const { result } = renderHook(() =>
            useVideoStreaming({
                diagnostics,
                enableStreamPlayer: true,
                drive,
                nodeUid: 'private-node',
                mimeType: 'video/webm; name=private-file.webm',
            })
        );
        await waitFor(() => expect(result.current?.mountPlayer).toEqual(expect.any(Function)));
        act(() => {
            result.current?.mountPlayer?.(document.createElement('div'), vi.fn());
        });
        await waitForUrl(() => result.current?.url, '/sw/stream/stream-id-for-private-node');
        expect(traceError).toHaveBeenCalledOnce();
        const [error] = vi.mocked(traceError).mock.calls[0];
        expect(error).toEqual(new Error('Drive video preview issue'));
        expect(error).not.toHaveProperty('cause');
        expect(diagnostics.snapshot()).toMatchObject({
            route: 'sw',
            lastIssue: { phase: 'startup', code: 'sandbox', format: 'webm' },
        });
        expect(JSON.stringify(diagnostics.snapshot())).not.toContain('private');
    });

    it('changes the Service Worker stream URL when nodeUid changes, so the <video> reloads', async () => {
        const drive = createFakeDrive();
        const { result, rerender, unmount } = renderHook(
            (props: { nodeUid: string }) => useVideoStreaming({ drive, mimeType: 'video/mp4', ...props }),
            { initialProps: { nodeUid: 'node-1' } }
        );

        await waitForUrl(() => result.current?.url, '/sw/stream/stream-id-for-node-1');
        const firstUrl = result.current?.url;

        rerender({ nodeUid: 'node-2' });

        await waitForUrl(() => result.current?.url, '/sw/stream/stream-id-for-node-2');
        const secondUrl = result.current?.url;

        expect(secondUrl).not.toBe(firstUrl);

        unmount();
    });

    it('reports playback errors with bounded media state and no raw event data', async () => {
        vi.spyOn(HTMLMediaElement.prototype, 'canPlayType').mockReturnValue('probably');
        const { result, unmount } = renderHook(() =>
            useVideoStreaming({ drive: createFakeDrive(), nodeUid: 'node-1', mimeType: 'video/mp4' })
        );
        await waitForUrl(() => result.current?.url, '/sw/stream/stream-id-for-node-1');

        act(() => {
            result.current?.onVideoPlaybackError({
                type: 'error',
                target: { error: { code: 4, message: 'private-url' }, readyState: 1, networkState: 3 },
            });
        });

        expect(traceError).toHaveBeenCalledTimes(1);
        expect(traceError).toHaveBeenCalledWith(
            expect.any(Error),
            expect.objectContaining({
                tags: {
                    component: 'drive-video-preview',
                    mode: 'sw',
                    format: 'mp4',
                    errorType: 'media',
                    mediaErrorCode: 4,
                    readyState: 1,
                    networkState: 3,
                },
            })
        );

        unmount();
    });

    it('serves the next file without waiting for a stale Service Worker read', async () => {
        const pending = Promise.withResolvers<{ value: Uint8Array<ArrayBuffer>; done: boolean }>();
        const read = vi.fn(() => pending.promise);
        const oldStream = Object.assign(createFakeSeekableStream(), { read });
        const drive = createFakeDrive(
            undefined,
            vi
                .fn(() => createFakeSeekableStream())
                .mockReturnValueOnce(createFakeSeekableStream())
                .mockReturnValueOnce(oldStream)
        );
        const { result, rerender, unmount } = renderHook(
            (nodeUid: string) => useVideoStreaming({ drive, nodeUid, mimeType: 'video/mp4' }),
            { initialProps: 'one' }
        );
        const request = (id: string) => {
            const handler = vi
                .mocked(navigator.serviceWorker.addEventListener)
                .mock.calls.filter(([type]) => type === 'message')
                .at(-1)?.[1] as (event: Partial<MessageEvent>) => void;
            const port = { postMessage: vi.fn() };
            handler({
                data: { type: 'get_stream_chunk', streamId: 'stream-id-for-' + id, range: [0, 9] },
                ports: [port as unknown as MessagePort],
            });
            return port;
        };
        await waitForUrl(() => result.current?.url, '/sw/stream/stream-id-for-one');
        const stale = request('one');
        await waitFor(() => expect(read).toHaveBeenCalledOnce());
        rerender('two');
        await waitForUrl(() => result.current?.url, '/sw/stream/stream-id-for-two');
        const current = request('two');
        await waitFor(() => expect(current.postMessage).toHaveBeenCalledOnce());
        await act(async () => pending.resolve({ done: true, value: new Uint8Array(0) }));
        expect(stale.postMessage).not.toHaveBeenCalled();
        unmount();
    });

    it('does not report playback errors for containers the browser cannot decode', async () => {
        vi.spyOn(HTMLMediaElement.prototype, 'canPlayType').mockReturnValue('');
        const { result, unmount } = renderHook(() =>
            useVideoStreaming({ drive: createFakeDrive(), nodeUid: 'node-1', mimeType: 'video/x-msvideo' })
        );
        await waitForUrl(() => result.current?.url, '/sw/stream/stream-id-for-node-1');

        act(() => {
            result.current?.onVideoPlaybackError({
                type: 'error',
                target: { error: { code: 4 } },
            });
        });

        expect(traceError).not.toHaveBeenCalled();

        unmount();
    });

    it.each([{ range: null }, { range: [-1, 0] }, { range: [0, 4194304] }])(
        'answers an invalid range with an empty chunk %j',
        async ({ range }) => {
            const { result, unmount } = renderHook(() =>
                useVideoStreaming({ drive: createFakeDrive(), nodeUid: 'node-1', mimeType: 'video/mp4' })
            );
            await waitForUrl(() => result.current?.url, '/sw/stream/stream-id-for-node-1');
            const handler = vi
                .mocked(navigator.serviceWorker.addEventListener)
                .mock.calls.find(([type]) => type === 'message')?.[1] as (event: Partial<MessageEvent>) => void;
            const port = { postMessage: vi.fn() };
            handler({
                data: { type: 'get_stream_chunk', streamId: 'stream-id-for-node-1', range },
                ports: [port as unknown as MessagePort],
            });
            await waitFor(() => expect(port.postMessage).toHaveBeenCalledWith({ data: new Uint8Array() }));
            unmount();
        }
    );

    it.each([
        ['video/mp4', 'video/mp4'],
        ['video/x-unknown; codecs=avc1', 'video/x-unknown'],
        ['video/mp4,text/html', 'application/octet-stream'],
    ])('gives the Service Worker a sanitised type for %j', async (mimeType, expected) => {
        const { result, unmount } = renderHook(() =>
            useVideoStreaming({ drive: createFakeDrive(), nodeUid: 'node-1', mimeType })
        );
        await waitForUrl(() => result.current?.url, '/sw/stream/stream-id-for-node-1');

        const addEventListener = vi.mocked(navigator.serviceWorker.addEventListener);
        const messageHandler = addEventListener.mock.calls.find(([type]) => type === 'message')?.[1] as (
            event: Partial<MessageEvent>
        ) => void;
        const port = { postMessage: vi.fn() };
        messageHandler({
            data: { type: 'get_stream_chunk', streamId: 'stream-id-for-node-1', range: [0, 9] },
            ports: [port as unknown as MessagePort],
        });

        for (let attempt = 0; attempt < 20 && !port.postMessage.mock.calls.length; attempt++) {
            await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
        }
        expect(port.postMessage).toHaveBeenCalledWith(expect.objectContaining({ mimeType: expected }));

        unmount();
    });
});
