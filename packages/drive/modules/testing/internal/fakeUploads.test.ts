import type { FileUploader } from '@protontech/drive-sdk';
import { describe, expect, it } from 'vitest';

import { NodeType, NodeWithSameNameExistsValidationError, ValidationError } from '../../../sdk';
import { createFakeDriveVolume } from './fakeDriveVolume';

const createVolume = () =>
    createFakeDriveVolume({
        folder: { name: 'Folder', children: {} },
        file: { name: 'a.txt' },
        upload: { name: 'a (1).txt' },
    });

const metadata = { mediaType: 'text/plain', expectedSize: 5, modificationTime: new Date('2024-03-01T00:00:00Z') };

const upload = async (uploader: FileUploader) => {
    const progress: number[] = [];
    const controller = await uploader.uploadFromStream(new Blob(['hello']).stream(), [], (bytes) =>
        progress.push(bytes)
    );
    return { completion: controller.completion(), progress };
};

const sameNameError = { message: 'A file or folder with that name already exists', code: 2500 };

describe('serveUploads', () => {
    it('uploads a new file into the folder', async () => {
        const { drive } = createVolume();

        const { completion, progress } = await upload(await drive.getFileUploader('volume~folder', 'b.txt', metadata));
        const { nodeUid } = await completion;

        expect(progress).toEqual([5]);
        const node = await drive.getNode(nodeUid);
        expect(node).toMatchObject({ parentUid: 'volume~folder', name: { ok: true, value: 'b.txt' } });
        expect(node.activeRevision?.storageSize).toBe(5);
    });

    it('preserves seeded nodes when allocating file and folder uids', async () => {
        const { drive } = createFakeDriveVolume({
            'upload-1': { name: 'seed.txt' },
            created4: { name: 'Seed', children: {} },
        });

        const { completion } = await upload(await drive.getFileUploader('volume~root', 'new.txt', metadata));
        const { nodeUid } = await completion;
        const folder = await drive.createFolder('volume~root', 'New');

        expect(nodeUid).not.toBe('volume~upload-1');
        expect(folder.uid).not.toBe('volume~created4');
        expect((await drive.getNode('volume~upload-1')).name).toMatchObject({ value: 'seed.txt' });
        expect((await drive.getNode('volume~created4')).name).toMatchObject({ value: 'Seed' });
    });

    it('fails the upload of a name taken in the folder, as the backend, with the existing node', async () => {
        const { drive } = createVolume();

        const { completion } = await upload(await drive.getFileUploader('volume~root', 'a.txt', metadata));

        await expect(completion).rejects.toBeInstanceOf(NodeWithSameNameExistsValidationError);
        await expect(completion).rejects.toMatchObject({ ...sameNameError, existingNodeUid: 'volume~file' });
    });

    it('fails an upload larger than the space left, as the backend, before reading it', async () => {
        const { drive } = createFakeDriveVolume({}, { availableSpace: 7 });

        const first = await upload(await drive.getFileUploader('volume~root', 'fits.txt', metadata));
        await first.completion;
        const second = await upload(await drive.getFileUploader('volume~root', 'too-big.txt', metadata));

        await expect(second.completion).rejects.toBeInstanceOf(ValidationError);
        await expect(second.completion).rejects.toMatchObject({ message: 'Storage quota exceeded', code: 200002 });
        expect(second.progress).toEqual([]);
    });

    it('uploads a new revision of a file', async () => {
        const { drive } = createVolume();

        const { completion } = await upload(await drive.getFileRevisionUploader('volume~file', metadata));
        const { nodeUid, nodeRevisionUid } = await completion;

        expect(nodeUid).toBe('volume~file');
        const node = await drive.getNode('volume~file');
        expect(node.activeRevision).toMatchObject({ uid: nodeRevisionUid, storageSize: 5 });
    });

    it('rejects folder creation under an unknown parent', async () => {
        const { drive } = createVolume();

        await expect(drive.createFolder('volume~missing', 'New')).rejects.toThrow('Unknown node volume~missing');
    });

    it('creates a folder, and fails for a name taken in the folder', async () => {
        const { drive } = createVolume();

        const folder = await drive.createFolder('volume~root', 'New', metadata.modificationTime);
        expect(folder.modificationTime).toEqual(metadata.modificationTime);
        const taken = drive.createFolder('volume~root', 'Folder');

        expect(await drive.getNode(folder.uid)).toMatchObject({ type: NodeType.Folder, parentUid: 'volume~root' });
        await expect(taken).rejects.toBeInstanceOf(NodeWithSameNameExistsValidationError);
        await expect(taken).rejects.toMatchObject({ ...sameNameError, existingNodeUid: 'volume~folder' });
    });

    it('gives the first free name, as the SDK: an index before the extension, at the end for a folder', async () => {
        const { drive } = createVolume();

        expect(await drive.getAvailableName('volume~root', 'b.txt', NodeType.File)).toBe('b.txt');
        expect(await drive.getAvailableName('volume~root', 'a.txt', NodeType.File)).toBe('a (2).txt');
        expect(await drive.getAvailableName('volume~root', 'Folder', NodeType.Folder)).toBe('Folder (1)');
        await drive.createFolder('volume~root', 'v1.2');
        expect(await drive.getAvailableName('volume~root', 'v1.2', NodeType.Folder)).toBe('v1.2 (1)');
    });
});
