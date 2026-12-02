import { act, renderHook } from '@testing-library/react';

import type { DownloadController, ProtonDriveClient, SeekableReadableStream } from '@proton/drive/sdk';
import { traceError } from '@proton/shared/lib/helpers/sentry';

import { initDownloadSW } from '../../modules/fileSaver/download';
import { useVideoStreaming } from './streaming';

vi.mock('../../modules/fileSaver/download');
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
}));

function createFakeSeekableStream(): SeekableReadableStream {
    return Object.assign(new ReadableStream<Uint8Array<ArrayBuffer>>(), {
        seek: async () => {},
        read: async (): Promise<{ value: Uint8Array<ArrayBuffer>; done: boolean }> => ({
            value: new Uint8Array(0),
            done: true,
        }),
    });
}

function createFakeDrive(): Pick<ProtonDriveClient, 'getFileDownloader'> {
    return {
        getFileDownloader: async () => ({
            getClaimedSizeInBytes: () => undefined,
            getSeekableStream: () => createFakeSeekableStream(),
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
    beforeEach(() => {
        vi.clearAllMocks();
        mockedInitDownloadSW.mockResolvedValue(undefined);

        Object.defineProperty(navigator, 'serviceWorker', {
            value: {
                ready: Promise.resolve(),
                addEventListener: vi.fn(),
                removeEventListener: vi.fn(),
            },
            configurable: true,
        });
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

    it('reports playback errors with the mimeType and media error code as tags', async () => {
        vi.spyOn(HTMLMediaElement.prototype, 'canPlayType').mockReturnValue('probably');
        const { result, unmount } = renderHook(() =>
            useVideoStreaming({ drive: createFakeDrive(), nodeUid: 'node-1', mimeType: 'video/mp4' })
        );
        await waitForUrl(() => result.current?.url, '/sw/stream/stream-id-for-node-1');

        act(() => {
            result.current?.onVideoPlaybackError({
                type: 'error',
                target: { error: { code: 4 } },
            });
        });

        expect(traceError).toHaveBeenCalledTimes(1);
        expect(traceError).toHaveBeenCalledWith(
            expect.any(Error),
            expect.objectContaining({ tags: { mimeType: 'video/mp4', mediaErrorCode: 4 } })
        );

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
