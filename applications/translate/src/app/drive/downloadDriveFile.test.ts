import { DriveFileTooLargeError, DriveFileUnverifiedError, downloadDriveFile } from './downloadDriveFile';

type Drive = Parameters<typeof downloadDriveFile>[0];

const bytes = (length: number) => new Uint8Array(new ArrayBuffer(length));

/** A Drive whose one file comes in the given parts, and then fails with `completionError` if there is one. */
const fakeDrive = (parts: Uint8Array<ArrayBuffer>[], { completionError, hasSignatureIssues = false } = {} as any) => {
    const signals: (AbortSignal | undefined)[] = [];
    const drive = {
        getFileDownloader: async (_nodeUid: unknown, signal?: AbortSignal) => {
            signals.push(signal);
            return {
                downloadToStream: (stream: WritableStream) => {
                    const done = (async () => {
                        const writer = stream.getWriter();
                        for (const part of parts) {
                            await writer.write(part);
                        }
                        await writer.close();
                        if (completionError) {
                            throw completionError;
                        }
                    })();
                    return {
                        completion: () => done,
                        isDownloadCompleteWithSignatureIssues: () => hasSignatureIssues,
                    };
                },
            };
        },
    } as unknown as Drive;
    return { drive, signals };
};

describe('downloadDriveFile', () => {
    it('resolves with the parts of the file, in order', async () => {
        const parts = [bytes(3), bytes(5)];
        const { drive } = fakeDrive(parts);
        await expect(downloadDriveFile(drive, 'uid', { maxBytes: 8 })).resolves.toEqual(parts);
    });

    it('stops a file that holds more than allowed, whatever size it claimed', async () => {
        const { drive, signals } = fakeDrive([bytes(6), bytes(6)]);
        await expect(downloadDriveFile(drive, 'uid', { maxBytes: 10 })).rejects.toBeInstanceOf(DriveFileTooLargeError);
        expect(signals[0]?.aborted).toBe(true);
    });

    it('refuses a file whose signature could not be verified', async () => {
        const { drive } = fakeDrive([bytes(4)], { completionError: new Error('signature'), hasSignatureIssues: true });
        await expect(downloadDriveFile(drive, 'uid', { maxBytes: 8 })).rejects.toBeInstanceOf(DriveFileUnverifiedError);
    });

    it('rejects when the download fails', async () => {
        const error = new Error('offline');
        const { drive } = fakeDrive([bytes(4)], { completionError: error });
        await expect(downloadDriveFile(drive, 'uid', { maxBytes: 8 })).rejects.toBe(error);
    });

    it('passes on the abort of the caller', async () => {
        const controller = new AbortController();
        controller.abort();
        const { drive, signals } = fakeDrive([]);
        await downloadDriveFile(drive, 'uid', { maxBytes: 8, signal: controller.signal });
        expect(signals[0]?.aborted).toBe(true);
    });
});
