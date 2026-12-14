import { act, renderHook } from '@testing-library/react';

import { DriveFileTooLargeError, useDriveSDK } from './useDriveSDK';

const getFileDownloader = vi.fn();
let renderedDrive: { getFileDownloader: typeof getFileDownloader } | undefined;
let liveDrive: { getFileDownloader: typeof getFileDownloader } | undefined;

vi.mock('@proton/account/user/hooks', () => ({ useUser: () => [{ ID: 'user' }] }));
vi.mock('@proton/drive/public/thumbnails', () => ({ generateThumbnail: vi.fn() }));
vi.mock('@proton/drive/sdk', () => ({
    NodeType: {},
    useDrive: () => ({ drive: renderedDrive, init: vi.fn(), internal: { clearCache: vi.fn() } }),
    getDrive: () => liveDrive,
}));
vi.mock('../providers/IsGuestProvider', () => ({ useIsGuest: () => false }));

/**
 * A downloader that writes these chunks to the stream, like the SDK, and claims the given size. With `wrapError`, its
 * completion rejects with a new error when a write fails, as the SDK does after retrying.
 */
const mockDownloader = (chunks: number[], claimedSize?: number, { wrapError = false } = {}) => {
    getFileDownloader.mockResolvedValue({
        getClaimedSizeInBytes: () => claimedSize,
        downloadToStream: (stream: WritableStream<Uint8Array<ArrayBuffer>>) => {
            const writing = (async () => {
                const writer = stream.getWriter();
                try {
                    for (const length of chunks) {
                        await writer.write(new Uint8Array(length));
                    }
                    await writer.close();
                } catch (error) {
                    throw wrapError ? new Error('Download failed') : error;
                }
            })();
            return { completion: () => writing };
        },
    });
};

describe('useDriveSDK downloadFile', () => {
    beforeEach(() => {
        getFileDownloader.mockReset();
        renderedDrive = { getFileDownloader };
        liveDrive = renderedDrive;
    });

    it('returns the downloaded bytes', async () => {
        mockDownloader([3, 4]);
        const { result } = renderHook(() => useDriveSDK());

        const data = await act(() => result.current.downloadFile('uid'));

        expect(data.byteLength).toBe(7);
    });

    it('stops with DriveFileTooLargeError once more than maxBytes arrive, even when the file claims less', async () => {
        mockDownloader([5, 5, 5], 1);
        const { result } = renderHook(() => useDriveSDK());

        await act(async () => {
            await expect(result.current.downloadFile('uid', undefined, { maxBytes: 8 })).rejects.toBeInstanceOf(
                DriveFileTooLargeError
            );
        });
    });

    it('accepts a file of exactly maxBytes', async () => {
        mockDownloader([4, 4]);
        const { result } = renderHook(() => useDriveSDK());

        const data = await act(() => result.current.downloadFile('uid', undefined, { maxBytes: 8 }));

        expect(data.byteLength).toBe(8);
    });

    it('says the file is too large even when the SDK reports a different error for the failed write', async () => {
        mockDownloader([5, 5, 5], 1, { wrapError: true });
        const { result } = renderHook(() => useDriveSDK());

        await act(async () => {
            await expect(result.current.downloadFile('uid', undefined, { maxBytes: 8 })).rejects.toBeInstanceOf(
                DriveFileTooLargeError
            );
        });
    });

    it('aborts the SDK download as soon as the file goes over maxBytes', async () => {
        mockDownloader([5, 5, 5]);
        const { result } = renderHook(() => useDriveSDK());

        await act(async () => {
            await result.current.downloadFile('uid', undefined, { maxBytes: 8 }).catch(() => {});
        });

        expect(getFileDownloader.mock.calls[0][1].aborted).toBe(true);
    });

    it('aborts the SDK download when the caller aborts, and does not log it', async () => {
        const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
        const controller = new AbortController();
        getFileDownloader.mockResolvedValue({
            getClaimedSizeInBytes: () => 1,
            downloadToStream: () => ({
                completion: () =>
                    new Promise((_, reject) =>
                        getFileDownloader.mock.calls[0][1].addEventListener('abort', () => reject(new Error('aborted')))
                    ),
            }),
        });
        const { result } = renderHook(() => useDriveSDK());

        await act(async () => {
            const download = result.current.downloadFile('uid', undefined, { signal: controller.signal });
            await vi.waitFor(() => expect(getFileDownloader).toHaveBeenCalled());
            expect(getFileDownloader.mock.calls[0][1].aborted).toBe(false);
            controller.abort();
            await expect(download).rejects.toThrow('aborted');
        });

        expect(consoleError).not.toHaveBeenCalled();
        consoleError.mockRestore();
    });

    it('uses the live Drive client when this render started without one', async () => {
        renderedDrive = undefined;
        mockDownloader([3]);
        const { result } = renderHook(() => useDriveSDK());

        const data = await act(() => result.current.downloadFile('uid'));

        expect(data.byteLength).toBe(3);
    });

    it('fails with DRIVE_NOT_INITIALIZED while Drive is not started at all', async () => {
        renderedDrive = undefined;
        liveDrive = undefined;
        const { result } = renderHook(() => useDriveSDK());

        await act(async () => {
            await expect(result.current.downloadFile('uid')).rejects.toThrow('DRIVE_NOT_INITIALIZED');
        });
    });
});
