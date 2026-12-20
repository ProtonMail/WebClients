import type { ProtonDriveClient } from '@proton/drive/sdk';

/** The file holds more bytes than asked for. Its claimed size can be wrong, so only the bytes that arrive tell. */
export class DriveFileTooLargeError extends Error {
    constructor() {
        super('The Drive file is larger than the allowed size');
        this.name = 'DriveFileTooLargeError';
    }
}

/**
 * The whole file arrived, but its signature couldn't be verified: its content may not be what its author wrote. The
 * file is refused, as Lumo, Docs and Meet refuse it, because a translation shows and acts on that content.
 */
export class DriveFileUnverifiedError extends Error {
    constructor() {
        super('The signature of the Drive file could not be verified');
        this.name = 'DriveFileUnverifiedError';
    }
}

interface Options {
    maxBytes: number;
    signal?: AbortSignal;
}

export const downloadDriveFile = async (
    drive: Pick<ProtonDriveClient, 'getFileDownloader'>,
    nodeUid: string,
    { maxBytes, signal }: Options
): Promise<Uint8Array<ArrayBuffer>[]> => {
    // Aborted by the caller, or from here once the file proves too large: the SDK then stops fetching its blocks.
    const controller = new AbortController();
    const abort = () => controller.abort();
    if (signal?.aborted) {
        abort();
    }
    signal?.addEventListener('abort', abort, { once: true });

    try {
        const downloader = await drive.getFileDownloader(nodeUid, controller.signal);

        let parts: Uint8Array<ArrayBuffer>[] = [];
        let received = 0;
        let isTooLarge = false;
        // oxlint-disable-next-line compat/compat -- the Drive SDK needs streams itself; without them the picker says the file couldn't be added
        const stream = new WritableStream<Uint8Array<ArrayBuffer>>({
            write(part) {
                received += part.length;
                if (received > maxBytes) {
                    isTooLarge = true;
                    parts = [];
                    abort();
                    throw new DriveFileTooLargeError();
                }
                parts.push(part);
            },
        });

        const download = downloader.downloadToStream(stream);
        try {
            await download.completion();
        } catch (error) {
            // The SDK may wrap the error of the stream.
            if (isTooLarge) {
                throw new DriveFileTooLargeError();
            }
            if (!signal?.aborted && download.isDownloadCompleteWithSignatureIssues()) {
                parts = [];
                throw new DriveFileUnverifiedError();
            }
            throw error;
        }
        return parts;
    } finally {
        signal?.removeEventListener('abort', abort);
    }
};
