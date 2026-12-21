import type { PickedFile } from '@proton/drive/public/drivePickerModal';
import type { DownloadController, ProtonDriveClient } from '@proton/drive/sdk';
import { ProtonDriveError } from '@proton/drive/sdk';

import type { AttachmentByteBudget } from './pickedDriveFilesSize';

/*
 * This file imports Drive SDK code, so Mail must only load it with a dynamic import, never statically,
 * to keep it out of Mail's main bundle.
 */

/**
 * One picked file: `fetched`, or `signatureInvalid` when its content signature failed (the contents still come back,
 * to attach only after a warning), `tooBig` when its bytes went over the room left in the email, or `failed`.
 */
export type PickedDriveFileResult =
    | { status: 'fetched' | 'signatureInvalid'; picked: PickedFile; file: File }
    | { status: 'tooBig'; picked: PickedFile }
    | {
          status: 'failed';
          picked: PickedFile;
          /** Drive's own translated explanation, to show as is. Undefined when the failure didn't come from Drive. */
          driveMessage?: string;
          cause: unknown;
      };

type Chunk = Uint8Array<ArrayBuffer>;

interface CappedChunkStream {
    stream: WritableStream<Chunk>;
    getChunks: () => Chunk[];
    isOverLimit: () => boolean;
    /** Gives the bytes of the chunks kept so far back to the budget. */
    releaseBytes: () => void;
}

/**
 * A stream for the SDK to write a file's decrypted blocks into (it never closes it). Each block's bytes are taken from
 * the budget; the first block that doesn't fit drops the file's blocks, gives their bytes back and calls `onOverLimit`.
 */
const createCappedChunkStream = (budget: AttachmentByteBudget, onOverLimit: () => void): CappedChunkStream => {
    let chunks: Chunk[] = [];
    let keptBytes = 0;
    let isOverLimit = false;

    const releaseBytes = () => {
        budget.giveBack(keptBytes);
        keptBytes = 0;
    };

    // eslint-disable-next-line compat/compat -- the Drive SDK only downloads into a WritableStream (Safari 14.1+)
    const stream = new WritableStream<Chunk>({
        write(chunk) {
            if (!budget.take(chunk.byteLength)) {
                isOverLimit = true;
                chunks = [];
                releaseBytes();
                onOverLimit();
                throw new Error('The file is bigger than the room left in the email');
            }
            keptBytes += chunk.byteLength;
            chunks.push(chunk);
        },
    });

    return {
        stream,
        getChunks: () => {
            return chunks;
        },
        isOverLimit: () => {
            return isOverLimit;
        },
        releaseBytes,
    };
};

/** The downloaded file as the composer attaches it, with Drive's name, type and modification date. */
const toAttachmentFile = (picked: PickedFile, chunks: Chunk[]) => {
    return new File(chunks, picked.name, {
        type: picked.mediaType ?? '',
        lastModified: picked.modificationTime.getTime(),
    });
};

interface FailedDownload {
    picked: PickedFile;
    error: unknown;
    isOverLimit: boolean;
    hasContentSignatureIssues: boolean;
    chunks: Chunk[];
}

/**
 * What a download that threw comes back as. Over the limit decides first, as the SDK may report its aborted block
 * downloads instead of the stream's error. The signature is checked once every block is written, so then the chunks
 * are the whole file.
 */
export const getFailedDownloadResult = ({
    picked,
    error,
    isOverLimit,
    hasContentSignatureIssues,
    chunks,
}: FailedDownload): PickedDriveFileResult => {
    if (isOverLimit) {
        return { status: 'tooBig', picked };
    }
    if (hasContentSignatureIssues) {
        return { status: 'signatureInvalid', picked, file: toAttachmentFile(picked, chunks) };
    }
    return {
        status: 'failed',
        picked,
        driveMessage: error instanceof ProtonDriveError ? error.message : undefined,
        cause: error,
    };
};

/** Downloads one picked file, never rejecting: every failure comes back as a result. */
export const downloadPickedDriveFile = async (
    drive: ProtonDriveClient,
    picked: PickedFile,
    budget: AttachmentByteBudget,
    signal: AbortSignal
): Promise<PickedDriveFileResult> => {
    // One per file, so a file over the limit stops only its own block downloads; the picker's signal stops them all.
    const downloadAbort = new AbortController();
    const abortFromPicker = () => {
        downloadAbort.abort();
    };
    signal.addEventListener('abort', abortFromPicker, { once: true });

    let chunkStream: CappedChunkStream | undefined;
    let controller: DownloadController | undefined;

    try {
        // Inside the try, so a browser without WritableStream gets `failed` instead of a crash.
        chunkStream = createCappedChunkStream(budget, () => {
            downloadAbort.abort();
        });
        const downloader = await drive.getFileDownloader(picked.uid, downloadAbort.signal);
        controller = downloader.downloadToStream(chunkStream.stream);
        await controller.completion();

        return { status: 'fetched', picked, file: toAttachmentFile(picked, chunkStream.getChunks()) };
    } catch (error) {
        const result = getFailedDownloadResult({
            picked,
            error,
            isOverLimit: chunkStream?.isOverLimit() ?? false,
            hasContentSignatureIssues: controller?.isDownloadCompleteWithSignatureIssues() ?? false,
            chunks: chunkStream?.getChunks() ?? [],
        });
        // A file that won't be attached gives its bytes back to the files still downloading.
        if (result.status === 'failed') {
            chunkStream?.releaseBytes();
        }
        return result;
    } finally {
        signal.removeEventListener('abort', abortFromPicker);
    }
};
