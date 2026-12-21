import { WritableStream as WebWritableStream } from 'node:stream/web';

import type { PickedFile } from '@proton/drive/public/drivePickerModal';
import type { ProtonDriveClient } from '@proton/drive/sdk';
import { AbortError, ConnectionError, ValidationError } from '@proton/drive/sdk';
import { ATTACHMENT_MAX_SIZE } from '@proton/mail-composer/constants';

import type { PickedDriveFileResult } from '../downloadPickedDriveFile';
import type { FetchPickedDriveFilesResult } from '../fetchPickedDriveFiles';
import { fetchPickedDriveFiles } from '../fetchPickedDriveFiles';

interface MockDownload {
    /** Lengths of the decrypted blocks written to the stream, in order. */
    blocks?: number[];
    /** `getFileDownloader` itself rejects with this, as when Drive can't find the file. */
    downloaderError?: unknown;
    /** `completion()` rejects with this once every block is written. */
    completionError?: unknown;
    /** What `isDownloadCompleteWithSignatureIssues()` answers. */
    signatureIssues?: boolean;
    /** A failed write surfaces as the SDK's AbortError instead of the stream's own error. */
    wrapError?: boolean;
}

const modificationTime = new Date('2026-03-04T05:06:07Z');

const pickedFile = (uid: string, overrides: Partial<PickedFile> = {}): PickedFile => {
    return {
        uid,
        name: `${uid}.pdf`,
        mediaType: 'application/pdf',
        size: 3,
        modificationTime,
        hasSignatureIssues: false,
        ...overrides,
    };
};

/** A downloader that writes its blocks to the stream like the SDK: through a writer it never closes. */
const mockDownloader = ({
    blocks = [3],
    completionError,
    signatureIssues = false,
    wrapError = false,
}: MockDownload) => {
    const downloadToStream = (stream: WritableStream<Uint8Array<ArrayBuffer>>) => {
        const writeBlocks = async () => {
            const writer = stream.getWriter();
            try {
                for (const [index, length] of blocks.entries()) {
                    await writer.write(new Uint8Array(length).fill(index + 1));
                }
            } catch (error) {
                throw wrapError ? new AbortError('Download aborted') : error;
            } finally {
                writer.releaseLock();
            }
            if (completionError) {
                throw completionError;
            }
        };
        const writing = writeBlocks();
        return {
            completion: () => {
                return writing;
            },
            isDownloadCompleteWithSignatureIssues: () => {
                return signatureIssues;
            },
        };
    };
    return { getClaimedSizeInBytes: () => undefined, downloadToStream };
};

const setup = (downloads: Record<string, MockDownload> = {}) => {
    const getFileDownloader = vi.fn(async (uid: string, _signal?: AbortSignal) => {
        const download = downloads[uid] ?? {};
        if (download.downloaderError) {
            throw download.downloaderError;
        }
        return mockDownloader(download);
    });
    const drive = { getFileDownloader } as unknown as ProtonDriveClient;
    return { drive, getFileDownloader };
};

const fetchFiles = (drive: ProtonDriveClient, pickedFiles: PickedFile[], usedBytes = 0) => {
    return fetchPickedDriveFiles(drive, pickedFiles, { usedBytes, signal: new AbortController().signal });
};

const getFileResults = (result: FetchPickedDriveFilesResult) => {
    if (result.status !== 'done') {
        throw new Error(`Expected every file to be tried, got ${result.status}`);
    }
    return result.files;
};

const getFile = (fileResult: PickedDriveFileResult) => {
    if (!('file' in fileResult)) {
        throw new Error(`Expected a file, got ${fileResult.status}`);
    }
    return fileResult.file;
};

const readBytes = async (file: File) => {
    return Array.from(new Uint8Array(await file.arrayBuffer()));
};

/**
 * Makes each file's download wait until the test finishes it with `finish(uid)`. A download whose signal aborts
 * rejects with the SDK's AbortError.
 */
const holdDownloads = (getFileDownloader: ReturnType<typeof setup>['getFileDownloader']) => {
    const finishers: Record<string, () => void> = {};
    getFileDownloader.mockImplementation((uid: string, signal?: AbortSignal) => {
        return new Promise((resolve, reject) => {
            finishers[uid] = () => {
                resolve(mockDownloader({}));
            };
            signal?.addEventListener('abort', () => {
                reject(new AbortError());
            });
        });
    });
    return {
        startedUids: () => {
            return getFileDownloader.mock.calls.map(([uid]) => uid);
        },
        finish: (uid: string) => {
            finishers[uid]();
        },
    };
};

const flush = () => {
    return new Promise<void>((resolve) => setTimeout(resolve, 0));
};

describe('fetchPickedDriveFiles', () => {
    // happy-dom's WritableStream is Node's stream.Writable, which has no getWriter.
    beforeEach(() => {
        vi.stubGlobal('WritableStream', WebWritableStream);
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    describe('before fetching', () => {
        it("refuses the batch without downloading when listed sizes plus what's in the email pass the limit", async () => {
            const { drive, getFileDownloader } = setup();
            const files = [pickedFile('a', { size: 10 }), pickedFile('b', { size: 5 })];

            await expect(fetchFiles(drive, files, ATTACHMENT_MAX_SIZE - 14)).resolves.toEqual({ status: 'tooBig' });

            expect(getFileDownloader).not.toHaveBeenCalled();
        });

        it('accepts a batch that lands exactly on the limit', async () => {
            const { drive, getFileDownloader } = setup();
            const files = [pickedFile('a', { size: 10 }), pickedFile('b', { size: 5 })];

            const result = await fetchFiles(drive, files, ATTACHMENT_MAX_SIZE - 15);

            expect(result.status).toBe('done');
            expect(getFileDownloader).toHaveBeenCalledTimes(2);
        });

        it('counts a file with no listed size as zero before fetching', async () => {
            const { drive, getFileDownloader } = setup();

            const result = await fetchFiles(drive, [pickedFile('a', { size: undefined })], ATTACHMENT_MAX_SIZE);

            expect(result.status).toBe('done');
            expect(getFileDownloader).toHaveBeenCalledTimes(1);
        });
    });

    describe('fetching', () => {
        it("returns each file with Drive's name (right-to-left and reserved characters unchanged), type and modification date and its bytes", async () => {
            const name = 'تقرير <2026> | "final".pdf';
            const { drive, getFileDownloader } = setup({ a: { blocks: [2, 1] } });
            const picked = pickedFile('a', { name, mediaType: 'application/pdf' });

            const [fetched] = getFileResults(await fetchFiles(drive, [picked]));

            expect(getFileDownloader).toHaveBeenCalledWith('a', expect.any(AbortSignal));
            expect(fetched.status).toBe('fetched');
            expect(fetched.picked).toBe(picked);
            const file = getFile(fetched);
            expect(file.name).toBe(name);
            expect(file.type).toBe('application/pdf');
            expect(file.lastModified).toBe(modificationTime.getTime());
            expect(await readBytes(file)).toEqual([1, 1, 2]);
        });

        it('returns an empty file for a file with no content', async () => {
            const { drive } = setup({ a: { blocks: [] } });

            const [fetched] = getFileResults(await fetchFiles(drive, [pickedFile('a', { size: 0 })]));

            expect(fetched.status).toBe('fetched');
            expect(getFile(fetched).size).toBe(0);
        });

        it('leaves the type empty when Drive lists none', async () => {
            const { drive } = setup();

            const [fetched] = getFileResults(await fetchFiles(drive, [pickedFile('a', { mediaType: undefined })]));

            expect(getFile(fetched).type).toBe('');
        });
    });

    describe('when a file turns out bigger than the room left in the email', () => {
        it('stops a file with no listed size whose bytes pass the room left, reports it too big and aborts only its own download, while the other file comes back fetched', async () => {
            const { drive, getFileDownloader } = setup({ big: { blocks: [5, 5, 5] }, ok: { blocks: [3] } });
            const big = pickedFile('big', { size: undefined });
            const ok = pickedFile('ok', { size: 0 });

            const files = getFileResults(await fetchFiles(drive, [big, ok], ATTACHMENT_MAX_SIZE - 8));

            expect(files.map(({ status }) => status)).toEqual(['tooBig', 'fetched']);
            expect(files[0].picked).toBe(big);
            expect(await readBytes(getFile(files[1]))).toEqual([1, 1, 1]);
            expect(getFileDownloader.mock.calls[0][1]?.aborted).toBe(true);
            expect(getFileDownloader.mock.calls[1][1]?.aborted).toBe(false);
        });

        it('allows a file of exactly the room left', async () => {
            const { drive } = setup({ a: { blocks: [4, 4] } });

            const [fetched] = getFileResults(
                await fetchFiles(drive, [pickedFile('a', { size: undefined })], ATTACHMENT_MAX_SIZE - 8)
            );

            expect(fetched.status).toBe('fetched');
            expect(getFile(fetched).size).toBe(8);
        });

        it("reports too big even when the SDK surfaces an abort instead of the stream's error", async () => {
            const { drive } = setup({ a: { blocks: [5, 5], wrapError: true } });

            const [fetched] = getFileResults(
                await fetchFiles(drive, [pickedFile('a', { size: undefined })], ATTACHMENT_MAX_SIZE - 8)
            );

            expect(fetched.status).toBe('tooBig');
        });

        it("counts the room left across the batch, so two files with no listed size that each fit but not together don't both come back", async () => {
            const { drive } = setup({ a: { blocks: [5] }, b: { blocks: [5] } });
            const files = [pickedFile('a', { size: undefined }), pickedFile('b', { size: undefined })];

            const results = getFileResults(await fetchFiles(drive, files, ATTACHMENT_MAX_SIZE - 8));

            expect(results.map(({ status }) => status).sort()).toEqual(['fetched', 'tooBig']);
        });

        it('reports a file with no room left at all as too big', async () => {
            const { drive } = setup({ a: { blocks: [1] } });

            const [fetched] = getFileResults(
                await fetchFiles(drive, [pickedFile('a', { size: undefined })], ATTACHMENT_MAX_SIZE)
            );

            expect(fetched.status).toBe('tooBig');
        });
    });

    describe('when a file fails', () => {
        it("reports a file Drive can't find (the downloader itself fails) with Drive's message and keeps the others", async () => {
            const notFound = new ValidationError('This file no longer exists');
            const { drive } = setup({ gone: { downloaderError: notFound } });
            const gone = pickedFile('gone');

            const files = getFileResults(await fetchFiles(drive, [gone, pickedFile('ok')]));

            expect(files[0]).toEqual({
                status: 'failed',
                picked: gone,
                driveMessage: 'This file no longer exists',
                cause: notFound,
            });
            expect(files[1].status).toBe('fetched');
        });

        it("reports a file whose download fails part way (chunks written, completion rejects, no signature problem) as failed with Drive's message, not as a warning", async () => {
            const networkError = new ConnectionError('Network failure');
            const { drive } = setup({ a: { blocks: [3], completionError: networkError } });

            const [fetched] = getFileResults(await fetchFiles(drive, [pickedFile('a')]));

            expect(fetched).toMatchObject({ status: 'failed', driveMessage: 'Network failure', cause: networkError });
        });

        it('reports a failure from outside Drive without a message', async () => {
            const { drive } = setup({ a: { completionError: new TypeError('Unexpected') } });

            const [fetched] = getFileResults(await fetchFiles(drive, [pickedFile('a')]));

            expect(fetched.status).toBe('failed');
            expect(fetched).toHaveProperty('driveMessage', undefined);
        });

        it('returns a file whose content signature failed with its bytes, marked for a warning', async () => {
            const { drive } = setup({
                a: {
                    blocks: [2, 1],
                    completionError: new Error('Signature verification failed'),
                    signatureIssues: true,
                },
            });

            const [fetched] = getFileResults(await fetchFiles(drive, [pickedFile('a')]));

            expect(fetched.status).toBe('signatureInvalid');
            expect(await readBytes(getFile(fetched))).toEqual([1, 1, 2]);
        });
    });

    describe('several files', () => {
        const fiveFiles = ['a', 'b', 'c', 'd', 'e'].map((uid) => {
            return pickedFile(uid);
        });

        it('downloads at most three files at once and starts the next when one finishes', async () => {
            const { drive, getFileDownloader } = setup();
            const downloads = holdDownloads(getFileDownloader);

            const fetching = fetchFiles(drive, fiveFiles);
            await flush();
            expect(downloads.startedUids()).toEqual(['a', 'b', 'c']);

            downloads.finish('b');
            await flush();
            expect(downloads.startedUids()).toEqual(['a', 'b', 'c', 'd']);

            ['a', 'c', 'd'].forEach(downloads.finish);
            await flush();
            downloads.finish('e');

            const files = getFileResults(await fetching);
            expect(files.map(({ picked }) => picked.uid)).toEqual(['a', 'b', 'c', 'd', 'e']);
        });

        it('returns cancelled, aborts the downloads in flight and starts no more files when cancelled mid-batch', async () => {
            const { drive, getFileDownloader } = setup();
            const downloads = holdDownloads(getFileDownloader);
            const picker = new AbortController();

            const fetching = fetchPickedDriveFiles(drive, fiveFiles, { usedBytes: 0, signal: picker.signal });
            await flush();
            downloads.finish('a');
            await flush();
            picker.abort();

            await expect(fetching).resolves.toEqual({ status: 'cancelled' });
            expect(downloads.startedUids()).toEqual(['a', 'b', 'c', 'd']);
            const inFlightSignals = getFileDownloader.mock.calls.slice(1).map(([, signal]) => signal?.aborted);
            expect(inFlightSignals).toEqual([true, true, true]);
        });
    });
});
