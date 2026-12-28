import type { NodeEntity, NodeOrUid, UploadMetadata } from '@protontech/drive-sdk';

import { NodeType, NodeWithSameNameExistsValidationError, ValidationError } from '../../../sdk';
import type { FakeDriveClient } from './fakeDriveClients';

const uidOf = (node: NodeOrUid) => (typeof node === 'string' ? node : node.uid);

/** What the uploads need from the fake volume. */
export type FakeUploadsVolume = {
    volumeId: string;
    getNode: (uid: string) => Promise<NodeEntity>;
    /** The live item named `name` in the folder, if any. */
    findChild: (parentUid: string, name: string) => NodeEntity | undefined;
    hasNode: (uid: string) => boolean;
    setNode: (node: NodeEntity) => void;
    createFileNode: (fields: Partial<NodeEntity>, size: number) => NodeEntity;
    /** Bytes the user can still upload; unlimited when undefined. */
    availableSpace?: number;
};

// As the backend (422, 2500, `ConflictException::LINK_EXISTS_MESSAGE`) and the SDK, which adds the existing node.
const sameNameError = (existing: NodeEntity) =>
    new NodeWithSameNameExistsValidationError('A file or folder with that name already exists', 2500, existing.uid);

// As the backend (422, 200002 `INSUFFICIENT_SPACE`, "Storage quota exceeded") and the SDK, which turns it into a
// ValidationError.
const INSUFFICIENT_SPACE = 200002;
const quotaExceededError = () => new ValidationError('Storage quota exceeded', INSUFFICIENT_SPACE);

// As the SDK's `splitExtension` and `joinNameAndExtension`.
const splitExtension = (name: string) => {
    const dot = name.lastIndexOf('.');
    return dot <= 0 || dot === name.length - 1 ? [name, ''] : [name.slice(0, dot), name.slice(dot + 1)];
};
const joinNameAndExtension = (name: string, index: number, extension: string) =>
    `${name ? `${name} ` : ''}(${index})${extension ? `.${extension}` : ''}`;

/**
 * Serves file uploads on `drive`, as the SDK and the backend do: a name taken by a live item in the
 * folder fails with the same-name error, a file larger than `availableSpace` fails with the quota error before
 * any byte is read, a new file gets the uid `<volume>~upload-<n>`, and a new revision replaces the active one.
 * Each upload takes its size from `availableSpace`. The uploader reads the whole stream, then completes.
 */
export const serveUploads = (drive: FakeDriveClient, volume: FakeUploadsVolume) => {
    let createdNodes = 0;
    let availableSpace = volume.availableSpace ?? Infinity;
    const nextUid = (kind: string) => {
        let uid: string;
        do {
            uid = `${volume.volumeId}~${kind}-${++createdNodes}`;
        } while (volume.hasNode(uid));
        return uid;
    };

    // The SDK starts the upload in the background: a conflict or an error comes out of `completion()`.
    // The backend checks the quota when the upload creates its draft, from the size the SDK announces.
    const createUploader = (expectedSize: number | null, upload: (size: number) => Promise<NodeEntity>) => {
        const uploadFromStream = async (
            stream: ReadableStream,
            _thumbnails: unknown,
            onProgress?: (n: number) => void
        ) => {
            const promise = (async () => {
                if ((expectedSize ?? 0) > availableSpace) {
                    throw quotaExceededError();
                }
                const reader = stream.getReader();
                let uploadedBytes = 0;
                for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
                    uploadedBytes += chunk.value.byteLength;
                    onProgress?.(uploadedBytes);
                }
                const node = await upload(uploadedBytes);
                availableSpace -= uploadedBytes;
                return { nodeUid: node.uid, nodeRevisionUid: node.activeRevision?.uid ?? '' };
            })();
            // Handled by `completion()`: not an unhandled rejection before the app awaits it.
            promise.catch(() => {});
            return { pause: () => {}, resume: () => {}, completion: () => promise };
        };
        return {
            uploadFromStream,
            uploadFromFile: (file: File, thumbnails: unknown, onProgress?: (n: number) => void) =>
                uploadFromStream(file.stream(), thumbnails, onProgress),
        };
    };

    const withMetadata = (node: Partial<NodeEntity>, metadata: UploadMetadata) => ({
        ...node,
        mediaType: metadata.mediaType,
        modificationTime: metadata.modificationTime ?? new Date(),
    });

    // The backend checks the name when the upload creates its draft.
    drive.getFileUploader = async (parent, name, metadata) => {
        const parentUid = uidOf(parent);
        return createUploader(metadata.expectedSize, async (size) => {
            const existing = volume.findChild(parentUid, name);
            if (existing) {
                throw sameNameError(existing);
            }
            const file = volume.createFileNode(
                withMetadata({ uid: nextUid('upload'), parentUid, name: { ok: true, value: name } }, metadata),
                size
            );
            volume.setNode(file);
            return file;
        });
    };

    drive.getFileRevisionUploader = async (nodeOrUid, metadata) => {
        const uid = uidOf(nodeOrUid);
        return createUploader(metadata.expectedSize, async (size) => {
            const file = volume.createFileNode(withMetadata(await volume.getNode(uid), metadata), size);
            const revised = file.activeRevision
                ? { ...file, activeRevision: { ...file.activeRevision, uid: nextUid('revision') } }
                : file;
            volume.setNode(revised);
            return revised;
        });
    };

    // As the SDK: the name itself if free, then `name (1).ext`, `name (2).ext`... Folders have no extension.
    drive.getAvailableName = async (parent, name, nodeType) => {
        const parentUid = uidOf(parent);
        const [base, extension] =
            nodeType === NodeType.File || nodeType === NodeType.Photo ? splitExtension(name) : [name, ''];
        if (!volume.findChild(parentUid, name)) {
            return name;
        }
        for (let index = 1; ; index++) {
            const candidate = joinNameAndExtension(base, index, extension);
            if (!volume.findChild(parentUid, candidate)) {
                return candidate;
            }
        }
    };
};
