import { generateThumbnail } from '@proton/drive/public/thumbnails';
import type { ProtonDriveClient } from '@proton/drive/sdk';
import {
    AbortError,
    ConnectionError,
    DecryptionError,
    NodeWithSameNameExistsValidationError,
    ProtonDriveError,
    RateLimitedError,
    ServerError,
    ThumbnailType,
    ValidationError,
} from '@proton/drive/sdk';
import { API_CUSTOM_ERROR_CODES } from '@proton/shared/lib/errors';

import type { DriveFile } from '../saveToDrive';
import { saveToDrive } from '../saveToDrive';
import { SaveToDriveError } from '../saveToDriveFailure';

vi.mock('@proton/drive/public/thumbnails', () => ({ generateThumbnail: vi.fn() }));

const root = { uid: 'volume~root' };
const bytes = new Uint8Array([1, 2, 3, 4]);
const file: DriveFile = { data: bytes, name: 'invoice.pdf', mediaType: 'application/pdf', size: bytes.byteLength };
const image: DriveFile = { data: bytes, name: 'photo.png', mediaType: 'image/png', size: bytes.byteLength };
const thumbnails = [
    { type: ThumbnailType.Type1, thumbnail: new Uint8Array([5, 6]) },
    { type: ThumbnailType.Type2, thumbnail: new Uint8Array([7, 8]) },
];

const mockGenerator = (
    thumbnailsResult: () => ReturnType<typeof generateThumbnail>['thumbnailsPromise'],
    detectedType: string
) => {
    vi.mocked(generateThumbnail).mockImplementation(() => {
        return { thumbnailsPromise: thumbnailsResult(), mimeTypePromise: Promise.resolve(detectedType) };
    });
};
const mockImageThumbnails = () => {
    mockGenerator(() => {
        return Promise.resolve({ ok: true, result: { width: 1920, height: 1080, duration: 120, thumbnails } });
    }, 'image/png');
};

const sameNameError = () => {
    return new NodeWithSameNameExistsValidationError('A file with this name already exists', 2500);
};
const validationError = (code: number) => {
    return new ValidationError('Refused', code);
};

const readStream = async (stream: ReadableStream<Uint8Array<ArrayBuffer>>) => {
    const chunks: number[] = [];
    const reader = stream.getReader();
    let result = await reader.read();
    while (!result.done) {
        chunks.push(...result.value);
        result = await reader.read();
    }
    return chunks;
};

const setup = () => {
    vi.mocked(generateThumbnail).mockReset();
    mockGenerator(() => {
        return Promise.resolve({ ok: false, error: new Error('No handler') });
    }, 'application/pdf');

    const uploaded: number[][] = [];
    const completion = vi.fn().mockResolvedValue({ nodeUid: 'volume~file', nodeRevisionUid: 'volume~file~revision' });
    // Reads the whole stream and reports it sent before answering, as the SDK does before Drive reports a taken name.
    const uploadFromStream = vi.fn(
        async (
            stream: ReadableStream<Uint8Array<ArrayBuffer>>,
            _thumbnails: unknown,
            onProgress?: (uploadedBytes: number) => void
        ) => {
            const chunks = await readStream(stream);
            uploaded.push(chunks);
            onProgress?.(chunks.length);
            return { completion };
        }
    );
    const getFileUploader = vi.fn().mockResolvedValue({ uploadFromStream });
    const getMyFilesRootFolder = vi.fn().mockResolvedValue(root);
    const getAvailableName = vi.fn().mockResolvedValue('invoice (1).pdf');
    const drive = { getMyFilesRootFolder, getFileUploader, getAvailableName } as unknown as ProtonDriveClient;

    return { drive, uploaded, completion, uploadFromStream, getFileUploader, getMyFilesRootFolder, getAvailableName };
};

const getSaveFailure = async (drive: ProtonDriveClient) => {
    try {
        await saveToDrive(drive, file);
    } catch (error) {
        return error as SaveToDriveError;
    }
    throw new Error('Expected the save to fail');
};

describe('saveToDrive', () => {
    it("uploads to the My files root with the file's name, type and exact byte size, and returns its name and Drive path", async () => {
        const { drive, uploaded, uploadFromStream, getFileUploader } = setup();

        await expect(saveToDrive(drive, file)).resolves.toEqual({ name: 'invoice.pdf', drivePath: '/n/volume~file' });

        expect(getFileUploader).toHaveBeenCalledWith(root, 'invoice.pdf', {
            mediaType: 'application/pdf',
            expectedSize: 4,
        });
        expect(uploadFromStream).toHaveBeenCalledWith(expect.any(ReadableStream), [], undefined);
        expect(uploaded).toEqual([[1, 2, 3, 4]]);
    });

    it("passes each upload's sent bytes to the caller, also for the upload under the free name", async () => {
        const { drive, completion } = setup();
        completion.mockRejectedValueOnce(sameNameError());
        const onProgress = vi.fn();

        await saveToDrive(drive, file, onProgress);

        expect(onProgress.mock.calls).toEqual([[4], [4]]);
    });

    it("saves under the free name Drive suggests when the name is taken, returning the new copy's Drive path", async () => {
        const { drive, uploaded, completion, getFileUploader, getAvailableName } = setup();
        completion
            .mockRejectedValueOnce(sameNameError())
            .mockResolvedValueOnce({ nodeUid: 'volume~copy', nodeRevisionUid: 'volume~copy~revision' });

        await expect(saveToDrive(drive, file)).resolves.toEqual({
            name: 'invoice (1).pdf',
            drivePath: '/n/volume~copy',
        });

        expect(getAvailableName).toHaveBeenCalledWith(root, 'invoice.pdf', 'file');
        expect(getFileUploader).toHaveBeenLastCalledWith(root, 'invoice (1).pdf', {
            mediaType: 'application/pdf',
            expectedSize: 4,
        });
        expect(uploaded).toEqual([
            [1, 2, 3, 4],
            [1, 2, 3, 4],
        ]);
    });

    it("fails with Drive's message, not reported, when the free name is taken too, without a third attempt", async () => {
        const { drive, completion, getFileUploader, getAvailableName } = setup();
        const secondError = sameNameError();
        completion.mockRejectedValueOnce(sameNameError()).mockRejectedValueOnce(secondError);

        const failure = await getSaveFailure(drive);

        expect(failure).toBeInstanceOf(SaveToDriveError);
        expect(failure.failure).toEqual({
            kind: 'driveFailed',
            driveMessage: secondError.message,
            shouldReport: false,
        });
        expect(failure.cause).toBe(secondError);
        expect(getAvailableName).toHaveBeenCalledTimes(1);
        expect(getFileUploader).toHaveBeenCalledTimes(2);
    });

    it('reports not enough storage when Drive refuses for quota', async () => {
        const { drive, completion } = setup();
        const quotaError = validationError(API_CUSTOM_ERROR_CODES.INSUFFICIENT_STORAGE);
        completion.mockRejectedValueOnce(quotaError);

        const failure = await getSaveFailure(drive);

        expect(failure.failure).toEqual({ kind: 'driveFull' });
        expect(failure.cause).toBe(quotaError);
    });

    it('reports not enough storage when the upload under the free name is refused for quota', async () => {
        const { drive, completion, getFileUploader } = setup();
        const quotaError = validationError(API_CUSTOM_ERROR_CODES.INSUFFICIENT_STORAGE);
        completion.mockRejectedValueOnce(sameNameError()).mockRejectedValueOnce(quotaError);

        const failure = await getSaveFailure(drive);

        expect(failure.failure).toEqual({ kind: 'driveFull' });
        expect(failure.cause).toBe(quotaError);
        expect(getFileUploader).toHaveBeenLastCalledWith(root, 'invoice (1).pdf', expect.anything());
    });

    it("fails with Drive's own message, not reported, when My files can't be set up", async () => {
        const { drive, getMyFilesRootFolder, getFileUploader } = setup();
        const setupError = new ValidationError(
            "Please verify your account's email address",
            API_CUSTOM_ERROR_CODES.NOT_ALLOWED
        );
        getMyFilesRootFolder.mockRejectedValueOnce(setupError);

        const failure = await getSaveFailure(drive);

        expect(failure.failure).toEqual({
            kind: 'driveFailed',
            driveMessage: "Please verify your account's email address",
            shouldReport: false,
        });
        expect(failure.cause).toBe(setupError);
        expect(getFileUploader).not.toHaveBeenCalled();
    });

    it.each([
        ['the connection', new ConnectionError('Network failure')],
        ['the server', new ServerError('Server failure')],
        ['too many requests', new RateLimitedError('Too many requests')],
        ['a refused request', new ValidationError('Not allowed', API_CUSTOM_ERROR_CODES.NOT_ALLOWED)],
        ['an abort', new AbortError('Aborted')],
    ])("fails with Drive's message, not reported, for %s", async (_, driveError) => {
        const { drive, uploadFromStream } = setup();
        uploadFromStream.mockRejectedValueOnce(driveError);

        const failure = await getSaveFailure(drive);

        expect(failure.failure).toEqual({ kind: 'driveFailed', driveMessage: driveError.message, shouldReport: false });
        expect(failure.cause).toBe(driveError);
    });

    it.each([
        ['a decryption failure', new DecryptionError('Decryption failed')],
        ['any other Drive error', new ProtonDriveError('Something went wrong')],
    ])("fails with Drive's message, reported, for %s", async (_, driveError) => {
        const { drive, uploadFromStream } = setup();
        uploadFromStream.mockRejectedValueOnce(driveError);

        const failure = await getSaveFailure(drive);

        expect(failure.failure).toEqual({ kind: 'driveFailed', driveMessage: driveError.message, shouldReport: true });
    });

    it('fails with no Drive message, reported, when the failure is not from Drive', async () => {
        const { drive, uploadFromStream } = setup();
        uploadFromStream.mockRejectedValueOnce(new TypeError('Unexpected'));

        const failure = await getSaveFailure(drive);

        expect(failure.failure).toEqual({ kind: 'driveFailed', driveMessage: undefined, shouldReport: true });
    });

    it("saves the generator's thumbnails, Mail's own type and the media's width, height and duration", async () => {
        const { drive, uploadFromStream, getFileUploader } = setup();
        mockImageThumbnails();

        await expect(saveToDrive(drive, image)).resolves.toEqual({ name: 'photo.png', drivePath: '/n/volume~file' });

        expect(generateThumbnail).toHaveBeenCalledWith(expect.objectContaining({ type: 'image/png' }), 'photo.png', 4);
        expect(getFileUploader).toHaveBeenCalledWith(root, 'photo.png', {
            mediaType: 'image/png',
            expectedSize: 4,
            additionalMetadata: { Media: { Width: 1920, Height: 1080, Duration: 120 } },
        });
        expect(uploadFromStream).toHaveBeenCalledWith(expect.any(ReadableStream), thumbnails, undefined);
    });

    it('works the type out from the name when Mail only knows it as application/octet-stream, even with no thumbnail', async () => {
        const { drive, getFileUploader } = setup();
        const untyped: DriveFile = { ...file, name: 'report.pdf', mediaType: 'application/octet-stream' };

        await saveToDrive(drive, untyped);

        expect(generateThumbnail).toHaveBeenCalledWith(expect.objectContaining({ type: '' }), 'report.pdf', 4);
        expect(getFileUploader).toHaveBeenCalledWith(root, 'report.pdf', {
            mediaType: 'application/pdf',
            expectedSize: 4,
        });
    });

    it("still saves, with no thumbnail and Mail's type, when making the thumbnail fails unexpectedly", async () => {
        const { drive, uploadFromStream, getFileUploader } = setup();
        mockGenerator(() => {
            return Promise.reject(new Error('Worker crashed'));
        }, 'image/png');

        await expect(saveToDrive(drive, image)).resolves.toEqual({ name: 'photo.png', drivePath: '/n/volume~file' });

        expect(getFileUploader).toHaveBeenCalledWith(root, 'photo.png', { mediaType: 'image/png', expectedSize: 4 });
        expect(uploadFromStream).toHaveBeenCalledWith(expect.any(ReadableStream), [], undefined);
    });

    it('saves under the free name with the same thumbnails, type and media details, making them once', async () => {
        const { drive, completion, uploadFromStream, getFileUploader, getAvailableName } = setup();
        mockImageThumbnails();
        completion.mockRejectedValueOnce(sameNameError());
        getAvailableName.mockResolvedValueOnce('photo (1).png');

        await expect(saveToDrive(drive, image)).resolves.toEqual({
            name: 'photo (1).png',
            drivePath: '/n/volume~file',
        });

        expect(getFileUploader).toHaveBeenNthCalledWith(2, root, 'photo (1).png', {
            mediaType: 'image/png',
            expectedSize: 4,
            additionalMetadata: { Media: { Width: 1920, Height: 1080, Duration: 120 } },
        });
        expect(uploadFromStream).toHaveBeenNthCalledWith(2, expect.any(ReadableStream), thumbnails, undefined);
        expect(generateThumbnail).toHaveBeenCalledTimes(1);
    });
});
