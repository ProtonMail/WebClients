import { getDriveNodePath } from '@proton/drive/public/nodes';
import { generateThumbnail } from '@proton/drive/public/thumbnails';
import type { AdditionalMetadata, NodeEntity, ProtonDriveClient, Thumbnail } from '@proton/drive/sdk';
import {
    AbortError,
    ConnectionError,
    NodeType,
    NodeWithSameNameExistsValidationError,
    ProtonDriveError,
    ServerError,
    ValidationError,
} from '@proton/drive/sdk';
import { API_CUSTOM_ERROR_CODES } from '@proton/shared/lib/errors';

import type { SaveToDriveFailure } from './saveToDriveFailure';
import { SaveToDriveError } from './saveToDriveFailure';

/*
 * This file imports Drive SDK and thumbnail code, so Mail must only load it with a dynamic import, never statically,
 * to keep them out of Mail's main bundle.
 */

export interface DriveFile {
    data: Uint8Array<ArrayBuffer>;
    name: string;
    mediaType: string;
    size: number;
}

const isStorageFull = (error: unknown) => {
    return error instanceof ValidationError && error.code === API_CUSTOM_ERROR_CODES.INSUFFICIENT_STORAGE;
};

// Not bugs, like the same failures of Mail's request for the attachment
const isServerOrConnectionFailure = (error: unknown) => {
    return (
        error instanceof ConnectionError ||
        error instanceof ServerError ||
        error instanceof ValidationError ||
        error instanceof AbortError
    );
};

const getDriveFailure = (error: unknown): SaveToDriveFailure => {
    if (isStorageFull(error)) {
        return { kind: 'driveFull' };
    }
    return {
        kind: 'driveFailed',
        driveMessage: error instanceof ProtonDriveError ? error.message : undefined,
        shouldReport: !isServerOrConnectionFailure(error),
    };
};

interface PreparedUpload {
    thumbnails: Thumbnail[];
    metadata: { mediaType: string; expectedSize: number; additionalMetadata?: AdditionalMetadata };
}

/**
 * Makes the thumbnails, detected type and media details Drive's own web upload saves with a file
 * (`FileUploadExecutor.generateThumbnails`), so the file looks the same in Drive as one uploaded there.
 */
const prepareUpload = async (file: DriveFile): Promise<PreparedUpload> => {
    try {
        // Mail turns a missing type into application/octet-stream. Drive's upload gets an empty type from the browser
        // for such files and works the type out from the name, so give the generator the same empty type.
        const type = file.mediaType.toLowerCase() === 'application/octet-stream' ? '' : file.mediaType;
        const { thumbnailsPromise, mimeTypePromise } = generateThumbnail(
            new Blob([file.data], { type }),
            file.name,
            file.size
        );
        const [thumbnailsResult, mediaType] = await Promise.all([thumbnailsPromise, mimeTypePromise]);
        const result = thumbnailsResult.ok ? thumbnailsResult.result : undefined;

        // The generator never returns an empty thumbnail or two of the same type, which the SDK refuses.
        return {
            thumbnails: result?.thumbnails ?? [],
            metadata: {
                mediaType,
                expectedSize: file.size,
                // Drive reads the capitalised `Media` key (as Drive's own upload writes it), not a lowercase `media`.
                ...(result && {
                    additionalMetadata: {
                        Media: { Width: result.width, Height: result.height, Duration: result.duration },
                    },
                }),
            },
        };
    } catch {
        // Saved as a plain file instead. Drive's generator already reports its own failures in its metrics.
        return { thumbnails: [], metadata: { mediaType: file.mediaType, expectedSize: file.size } };
    }
};

/** Drive's running total of bytes sent for one upload attempt. It can go down when a block is sent again. */
export type SaveToDriveProgress = (uploadedBytes: number) => void;

const upload = async (
    drive: ProtonDriveClient,
    root: NodeEntity,
    file: DriveFile,
    name: string,
    prepared: PreparedUpload,
    onProgress?: SaveToDriveProgress
) => {
    // A new stream for each attempt: the SDK reads the whole stream before Drive reports a taken name.
    const stream = new ReadableStream<Uint8Array<ArrayBuffer>>({
        start(controller) {
            controller.enqueue(file.data);
            controller.close();
        },
    });
    const uploader = await drive.getFileUploader(root, name, prepared.metadata);
    const controller = await uploader.uploadFromStream(stream, prepared.thumbnails, onProgress);
    const { nodeUid } = await controller.completion();

    return { nodeUid, name };
};

const uploadUnderFreeName = async (
    drive: ProtonDriveClient,
    root: NodeEntity,
    file: DriveFile,
    prepared: PreparedUpload,
    onProgress?: SaveToDriveProgress
) => {
    try {
        return await upload(drive, root, file, file.name, prepared, onProgress);
    } catch (error) {
        if (!(error instanceof NodeWithSameNameExistsValidationError)) {
            throw error;
        }
        const freeName = await drive.getAvailableName(root, file.name, NodeType.File);
        return upload(drive, root, file, freeName, prepared, onProgress);
    }
};

/**
 * Uploads a file to the root of My files, with the thumbnail, type and media details Drive's own upload would save,
 * setting up Drive first for someone who has never used it. If the name is taken, it's saved once more under the
 * free name Drive suggests. Failures are thrown as a SaveToDriveError: `driveFull` when Drive is out of space,
 * otherwise `driveFailed` with Drive's own message to show. Resolves with the saved name and the file's path in Drive.
 */
export const saveToDrive = async (drive: ProtonDriveClient, file: DriveFile, onProgress?: SaveToDriveProgress) => {
    try {
        const root = await drive.getMyFilesRootFolder();
        const prepared = await prepareUpload(file);
        const saved = await uploadUnderFreeName(drive, root, file, prepared, onProgress);
        return { name: saved.name, drivePath: getDriveNodePath(saved.nodeUid) };
    } catch (error) {
        throw new SaveToDriveError(getDriveFailure(error), error);
    }
};
