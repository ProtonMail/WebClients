import type { FileDownloader, NodeEntity } from '@protontech/drive-sdk';

import { AbortError } from '../../../sdk';

/**
 * How the fake downloads go: `complete`, `fail` (as when the block requests fail) or `hang` (in progress until
 * cancelled). A download reads it when it starts, so a test can change it between downloads.
 */
export type FakeDownloadBehaviour = 'complete' | 'fail' | 'hang';

export type FakeDownloads = {
    behaviour: FakeDownloadBehaviour;
};

// The SDK downloads and reports progress block by block.
const BLOCK_SIZE = 4 * 1024 * 1024;

/**
 * As the error the SDK throws once the block requests fail with a network error and its retries are done: the app's
 * HTTP client turns the failed `fetch` into an error named `NetworkError` (it also adds the request to the message).
 */
const createNetworkError = () => Object.assign(new Error('Failed to fetch'), { name: 'NetworkError' });

/** Downloaders of the fake client: they write as many zeros as the file size, and go as `downloads.behaviour` says. */
export const createFakeDownloads = () => {
    const downloads: FakeDownloads = { behaviour: 'complete' };

    // Resolves when the blocks can be written, rejects as the SDK does when they fail or the download is cancelled.
    const waitForBlocks = (behaviour: FakeDownloadBehaviour, signal?: AbortSignal) =>
        new Promise<void>((resolve, reject) => {
            if (signal?.aborted) {
                reject(new AbortError('Operation aborted'));
                return;
            }
            signal?.addEventListener('abort', () => reject(new AbortError('Operation aborted')));
            if (behaviour === 'complete') {
                resolve();
            } else if (behaviour === 'fail') {
                reject(createNetworkError());
            }
        });

    const createDownloader = (node: NodeEntity, signal?: AbortSignal): FileDownloader => {
        const size = node.activeRevision?.claimedSize ?? node.activeRevision?.storageSize ?? 0;
        let started = false;
        const downloadToStream: FileDownloader['downloadToStream'] = (stream, onProgress) => {
            if (started) {
                throw new Error('Download already started');
            }
            started = true;
            const behaviour = downloads.behaviour;
            const writer = stream.getWriter();
            const writing = (async () => {
                const checkCancellation = () => {
                    if (signal?.aborted) {
                        throw new AbortError('Operation aborted');
                    }
                };
                try {
                    await waitForBlocks(behaviour, signal);
                    checkCancellation();
                    for (let written = 0; written < size; written += BLOCK_SIZE) {
                        const block = new Uint8Array(Math.min(BLOCK_SIZE, size - written));
                        await writer.write(block);
                        checkCancellation();
                        onProgress?.(written + block.length);
                        checkCancellation();
                    }
                } finally {
                    // As the SDK: it releases the stream, the caller closes it.
                    writer.releaseLock();
                }
            })();
            return {
                pause: () => {},
                resume: () => {},
                completion: () => writing,
                isDownloadCompleteWithSignatureIssues: () => false,
            };
        };
        return {
            getClaimedSizeInBytes: () => size,
            downloadToStream,
            unsafeDownloadToStream: downloadToStream,
            getSeekableStream: () => {
                throw new Error('Seeking is not served by the fake yet');
            },
        };
    };

    return { downloads, createDownloader };
};
