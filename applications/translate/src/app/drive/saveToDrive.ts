import { getDriveNodePath } from '@proton/drive/public/nodes';
import { generateThumbnail } from '@proton/drive/public/thumbnails';
import type { AdditionalMetadata, NodeEntity, ProtonDriveClient, Thumbnail } from '@proton/drive/sdk';
import { NodeType, NodeWithSameNameExistsValidationError, ValidationError } from '@proton/drive/sdk';
import { API_CUSTOM_ERROR_CODES } from '@proton/shared/lib/errors';

export class DriveFullError extends Error {
    constructor() {
        super('Drive storage is full');
        this.name = 'DriveFullError';
    }
}

interface PreparedUpload {
    thumbnails: Thumbnail[];
    metadata: { mediaType: string; expectedSize: number; additionalMetadata?: AdditionalMetadata };
}

/**
 * Makes the thumbnails, detected type and media details Drive's own upload saves with a file, so that a translation
 * looks the same in Drive as a file uploaded there.
 */
const prepareUpload = async (file: Blob, name: string): Promise<PreparedUpload> => {
    try {
        const { thumbnailsPromise, mimeTypePromise } = generateThumbnail(file, name, file.size);
        const [thumbnailsResult, mediaType] = await Promise.all([thumbnailsPromise, mimeTypePromise]);
        const result = thumbnailsResult.ok ? thumbnailsResult.result : undefined;
        return {
            thumbnails: result?.thumbnails ?? [],
            metadata: {
                mediaType,
                expectedSize: file.size,
                // Drive reads the capitalised `Media` key, as its own upload writes it.
                ...(result && {
                    additionalMetadata: {
                        Media: { Width: result.width, Height: result.height, Duration: result.duration },
                    },
                }),
            },
        };
    } catch {
        // Saved as a plain file instead.
        return {
            thumbnails: [],
            metadata: { mediaType: file.type || 'application/octet-stream', expectedSize: file.size },
        };
    }
};

const upload = async (
    drive: ProtonDriveClient,
    folder: NodeEntity,
    file: Blob,
    name: string,
    prepared: PreparedUpload
) => {
    const uploader = await drive.getFileUploader(folder, name, prepared.metadata);
    // A new stream for each attempt: the SDK reads the whole stream before Drive reports a taken name.
    const controller = await uploader.uploadFromStream(file.stream(), prepared.thumbnails);
    const { nodeUid } = await controller.completion();
    return { nodeUid, name };
};

/** Saves a file to the root of My files, setting up Drive first for someone who has never used it. */
export const saveToDrive = async (drive: ProtonDriveClient, file: Blob, name: string) => {
    try {
        const root = await drive.getMyFilesRootFolder();
        const prepared = await prepareUpload(file, name);
        let saved;
        try {
            saved = await upload(drive, root, file, name, prepared);
        } catch (error) {
            if (!(error instanceof NodeWithSameNameExistsValidationError)) {
                throw error;
            }
            const freeName = await drive.getAvailableName(root, name, NodeType.File);
            saved = await upload(drive, root, file, freeName, prepared);
        }
        return { name: saved.name, drivePath: getDriveNodePath(saved.nodeUid) };
    } catch (error) {
        if (error instanceof ValidationError && error.code === API_CUSTOM_ERROR_CODES.INSUFFICIENT_STORAGE) {
            throw new DriveFullError();
        }
        throw error;
    }
};
