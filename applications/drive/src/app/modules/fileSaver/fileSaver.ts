import {
    EnrichedError,
    errorToString,
    isValidationError,
    logError,
    sendErrorReport,
} from '@proton/drive/legacy/errorHandling';
import { AbortError } from '@proton/drive/sdk';
import metrics from '@proton/metrics/metricsInstance';
import { MEMORY_DOWNLOAD_LIMIT } from '@proton/shared/lib/drive/constants';
import { getCookie } from '@proton/shared/lib/helpers/cookies';
import downloadFile from '@proton/shared/lib/helpers/downloadFile';
import { promiseWithTimeout } from '@proton/shared/lib/helpers/promise';

import { streamToBuffer } from '../../utils/stream';
import { isTransferCancelError } from '../../utils/transfer';
import { initDownloadSW, isOPFSSupported, isServiceWorkersSupported, openDownloadStream } from './download';
import { fileSaverLogDebug } from './fileSaverLogger';
import type { SavingMechanism, TransferMeta } from './types';

const DOWNLOAD_SW_INIT_TIMEOUT = 15 * 1000;
const MB = 1024 * 1024;
const getMemoryLimit = () => {
    // Default limit for in-memory downloads is 500MB for Desktop and 100MB on Mobile as per MEMORY_DOWNLOAD_LIMIT
    return MEMORY_DOWNLOAD_LIMIT;
};

// The selected mechanism, updated by each fallback --> metrics count the mechanism that saved (or failed) the file
type SaveAttempt = { mechanism: SavingMechanism };

enum DonwloadOutcome {
    Success = 'success',
    Failure = 'failure',
}

const hasEnoughOPFSStorage = async (size?: number): Promise<boolean> => {
    if (size && typeof navigator.storage !== 'undefined' && typeof navigator.storage.estimate !== 'undefined') {
        // https://developer.mozilla.org/en-US/docs/Web/API/StorageManager/estimate
        const estimate = await navigator.storage.estimate();
        const available = (estimate.quota || 0) - (estimate.usage || 0);
        // We verify the estimates can hold up to twice the size of the file
        // Moving a file from OPFS to user FS is like making a copy so must holds the file twice
        return available > size * 2;
    }
    return false;
};

const log = (message: string) => fileSaverLogDebug(message);

// Debug logs reach Sentry breadcrumbs --> sizes are rounded down to 100 MiB, enough to see the OPFS limit.
// The usage too: it includes what is already in OPFS, partly written files included.
const toMiBBucket = (bytes?: number) => (bytes === undefined ? undefined : Math.floor(bytes / (100 * MB)) * 100);

// Keeps the estimate next to what OPFS really accepted, so a change in the browser quota model can be diagnosed.
const logOPFSQuotaFailure = async (
    reason: string,
    details: { size?: number; bytesWritten?: number; error: unknown }
) => {
    const estimate = await navigator.storage.estimate().catch(() => undefined);
    fileSaverLogDebug(`OPFS quota failure: ${reason}`, {
        quotaMiB: toMiBBucket(estimate?.quota),
        usageMiB: toMiBBucket(estimate?.usage),
        sizeMiB: toMiBBucket(details.size),
        bytesWrittenMiB: toMiBBucket(details.bytesWritten),
        error: details.error instanceof Error ? details.error.name : String(details.error),
    });
};

const isQuotaExceededError = (error: unknown) => error instanceof DOMException && error.name === 'QuotaExceededError';

// Growing the file checks the real quota without writing data; it is shrunk back before writing.
// Any failure (not only QuotaExceededError) means OPFS can't be trusted for this file, so SW is used.
const reservesOPFSSpace = async (writable: FileSystemWritableFileStream, size: number): Promise<boolean> => {
    try {
        await writable.truncate(size);
        await writable.truncate(0);
        return true;
    } catch (e) {
        if (isQuotaExceededError(e)) {
            await logOPFSQuotaFailure('reservation', { size, error: e });
        } else {
            log(`OPFS reservation failed: ${e instanceof Error ? e.name : String(e)}`);
        }
        return false;
    }
};

const getRemovalTimeout = (size?: number): number => {
    if (size) {
        // To be really safe, we account for 1 second (1000ms) to each 30MB of file
        // This is extra, extra, extra, extra safe
        // A move should normally takes a very few seconds maximum
        const timeout = (size / (30 * MB)) * 1000;
        return Math.max(500, timeout); // Ensure minimum timeout of 500ms
    }
    return 4e4; // 40 seconds, same default as the file-saver package we use https://github.com/eligrey/FileSaver.js/blob/master/src/FileSaver.js#L106
};

// FileSaver provides functionality to start download to file. This class does
// not deal with API or anything else. Files which fit the memory (see
// MEMORY_DOWNLOAD_LIMIT constant) are buffered in browser and then saved in
// one go. Bigger files are streamed and user can see the progress almost like
// it would be normal file. See saveViaDownload for more info.
export class FileSaver {
    useSWFallback: boolean = false;

    private static instance: FileSaver | undefined;
    private useBlobFallback: boolean = false;

    private isSWReady: boolean = false;

    static getInstance(): FileSaver {
        if (!FileSaver.instance) {
            FileSaver.instance = new FileSaver();
        }

        return FileSaver.instance;
    }

    async selectMechanismForDownload(size?: number): Promise<SavingMechanism> {
        /** For E2E usage we need to enforce a certain mechanism and test all mechanism without any limits */
        const cookie = getCookie('DriveE2EDownloadMechanism');
        if (cookie && ['memory', 'opfs', 'sw'].includes(cookie)) {
            return cookie as 'memory' | 'opfs' | 'sw';
        }

        const limit = getMemoryLimit();
        if (size && size < limit) {
            return 'memory';
        }

        // https://developer.mozilla.org/en-US/docs/Web/API/File_System_API/Origin_private_file_system
        if ((await isOPFSSupported()) && this.useSWFallback === false && (await hasEnoughOPFSStorage(size))) {
            return 'opfs';
        }

        if (isServiceWorkersSupported()) {
            return 'sw';
        }

        this.useBlobFallback = true;
        return 'memory_fallback';
    }

    // saveViaDownload uses service workers to download file without need to
    // buffer the whole content in memory and open the download in browser as
    // is done for regular files. To do this, using service worker is used
    // local new address where is streamed the download and that address is
    // opened as hidden iframe in the main page to start download in browser.
    // To have this working, service workers and option to return stream as
    // the response is needed, which is not supported by all browsers. See
    // isUnsupported in download.ts for more info. When the support is missing,
    // it falls back to buffered download.
    // Ideally, once we update to openpgpjs v5 with custom web workers, would
    // be great if we could merge this to the same worker (but note the
    // difference between web and service worker) to reduce data exchanges.
    private async saveViaDownload(
        stream: ReadableStream<Uint8Array<ArrayBuffer>>,
        meta: TransferMeta,
        attempt: SaveAttempt
    ) {
        attempt.mechanism = 'sw';
        if (!this.isSWReady) {
            // Always wait for Service Worker initialization to complete
            try {
                await promiseWithTimeout({
                    timeoutMs: DOWNLOAD_SW_INIT_TIMEOUT,
                    promise: initDownloadSW(),
                });
            } catch (error: unknown) {
                this.useBlobFallback = true;
                if (error instanceof Error) {
                    console.warn('Saving file will fallback to in-memory downloads:', error.message);
                    log(`Service worker fail reason: ${error.message}`);
                } else {
                    log(`Service worker throw not an Error: ${typeof error} ${String(error)}`);
                }
            } finally {
                this.isSWReady = true;
            }
        }

        if (this.useBlobFallback) {
            attempt.mechanism = 'memory_fallback';
            return this.saveViaBuffer(stream, meta);
        }

        log('Saving via service worker');

        try {
            const abortController = new AbortController();
            const saveStream = await openDownloadStream(meta, { onCancel: () => abortController.abort() });
            await new Promise((resolve, reject) => {
                abortController.signal.addEventListener('abort', () => {
                    reject(new AbortError(`Transfer canceled`));
                });
                stream.pipeTo(saveStream, { preventCancel: true }).then(resolve).catch(reject);
            });
        } catch (err: unknown) {
            log(`Save via download failed. Reason: ${errorToString(err)}`);
            throw err;
        }
    }

    private async saveViaOPFS(
        stream: ReadableStream<Uint8Array<ArrayBuffer>>,
        meta: TransferMeta,
        attempt: SaveAttempt
    ) {
        if (this.useSWFallback) {
            return this.saveViaDownload(stream, meta, attempt);
        }

        log('Saving via OPFS');
        let root: FileSystemDirectoryHandle | undefined;
        try {
            let fileHandle: FileSystemFileHandle;
            let writable: FileSystemWritableFileStream;
            try {
                root = await navigator.storage.getDirectory();
                // Create or open the file in the OPFS
                fileHandle = await root.getFileHandle(meta.filename, { create: true });
                // Create a writable stream to the file
                writable = await fileHandle.createWritable();
            } catch (e: unknown) {
                log(`Failed to initiate OPFS: ${e instanceof Error ? e.message : String(e)}`);
                log('Fallback to SW download');
                this.useSWFallback = true;
                return await this.saveViaDownload(stream, meta, attempt);
            }

            // The quota estimate can be higher than what OPFS accepts (e.g. Chrome incognito), so
            // reserve the size before reading the stream and use SW right away if it doesn't fit
            if (meta.size && !(await reservesOPFSSpace(writable, meta.size))) {
                log('Not enough OPFS space, fallback to SW download');
                await writable.abort().catch((abortError) => {
                    log(
                        `Failed to abort OPFS writable: ${abortError instanceof Error ? abortError.message : String(abortError)}`
                    );
                });
                await root.removeEntry(meta.filename).catch((removeError) => {
                    log(
                        `Failed to remove OPFS entry: ${removeError instanceof Error ? removeError.message : String(removeError)}`
                    );
                });
                root = undefined;
                return await this.saveViaDownload(stream, meta, attempt);
            }

            // Manually read from the incoming stream and write to the OPFS file
            const reader = stream.getReader();
            let bytesWritten = 0;
            try {
                while (true) {
                    const { done, value } = await reader.read();
                    if (done) {
                        break;
                    }
                    await writable.write(value);
                    bytesWritten += value.byteLength;
                }
                await writable.close();
            } catch (e) {
                // The stream is already partly read, so this download fails; OPFS accepted less than reserved,
                // so the retry and the next downloads of the session use SW.
                if (isQuotaExceededError(e)) {
                    this.useSWFallback = true;
                    await logOPFSQuotaFailure('write', { size: meta.size, bytesWritten, error: e });
                }
                // A failed write leaves the writable errored, so closing it would throw
                // "Cannot close a ERRORED writable stream" and hide the real error.
                await writable.abort(e).catch((abortError) => {
                    log(
                        `Failed to abort OPFS writable: ${abortError instanceof Error ? abortError.message : String(abortError)}`
                    );
                });
                throw e;
            } finally {
                reader.releaseLock();
            }

            // Retrieve the written file as a File object
            const file = await fileHandle.getFile();
            downloadFile(file, meta.filename);
            log('File saved to OPFS and download triggered successfully');

            // We need to remove the file entry after the blob is moved
            // This operation usually takes a very few seconds but to be super safe we will account for 1 sec for each 30MB
            const timeout = getRemovalTimeout(meta.size);
            const removeEntry = async () => {
                try {
                    if (root) {
                        await root.removeEntry(meta.filename);
                        log('File removed from OPFS successfully');
                    }
                } catch (e) {
                    sendErrorReport(e);
                } finally {
                    window.removeEventListener('beforeunload', removeEntry);
                }
            };
            window.addEventListener('beforeunload', removeEntry);
            setTimeout(removeEntry, timeout);
        } catch (err: unknown) {
            if (root) {
                await root.removeEntry(meta.filename).catch(logError);
            }
            log(`Save via OPFS failed. Reason: ${errorToString(err)}`);
            throw err;
        }
    }

    // saveViaBuffer reads the stream and downloads the file in one go.

    private async saveViaBuffer(stream: ReadableStream<Uint8Array<ArrayBuffer>>, meta: TransferMeta) {
        log('Saving via buffer');
        try {
            const chunks = await streamToBuffer(stream);
            downloadFile(new Blob(chunks, { type: meta.mimeType }), meta.filename);
        } catch (err: unknown) {
            log(`Save via buffer failed. Reason: ${errorToString(err)}`);
            if (!isTransferCancelError(err)) {
                if (isValidationError(err)) {
                    throw err;
                }

                if (err instanceof EnrichedError) {
                    throw err;
                }

                throw new EnrichedError(`Download failed: ${errorToString(err)}`, {
                    extra: { err },
                });
            }
        }
    }

    private recordMetrics(selected: SavingMechanism, used: SavingMechanism, outcome: DonwloadOutcome) {
        fileSaverLogDebug('FileSaver Download Metrics', {
            status: outcome,
            mechanismSelected: selected,
            mechanismUsed: used,
        });
        metrics.drive_download_mechanism_success_rate_total.increment({
            status: outcome,
            retry: 'false',
            mechanism: used,
        });
    }

    private async saveWithMechanism(
        stream: ReadableStream<Uint8Array<ArrayBuffer>>,
        meta: TransferMeta,
        attempt: SaveAttempt
    ) {
        log(`Saving file. meta size: ${meta.size}, mechanism: ${attempt.mechanism}`);

        if (attempt.mechanism === 'memory' || attempt.mechanism === 'memory_fallback') {
            return this.saveViaBuffer(stream, meta);
        }

        if (attempt.mechanism === 'opfs') {
            return this.saveViaOPFS(stream, meta, attempt);
        }

        return this.saveViaDownload(stream, meta, attempt);
    }

    async saveAsFile(stream: ReadableStream<Uint8Array<ArrayBuffer>>, meta: TransferMeta) {
        const mechanism = await this.selectMechanismForDownload(meta.size);
        const attempt: SaveAttempt = { mechanism };
        return this.saveWithMechanism(stream, meta, attempt)
            .then(() => {
                this.recordMetrics(mechanism, attempt.mechanism, DonwloadOutcome.Success);
            })
            .catch((error) => {
                this.recordMetrics(mechanism, attempt.mechanism, DonwloadOutcome.Failure);
                throw error;
            });
    }

    async wouldExceeedMemoryLImit(size: number): Promise<boolean> {
        const mechanism = await this.selectMechanismForDownload(size);
        return mechanism === 'memory_fallback' && size > getMemoryLimit();
    }
}

export const fileSaver = FileSaver.getInstance();
