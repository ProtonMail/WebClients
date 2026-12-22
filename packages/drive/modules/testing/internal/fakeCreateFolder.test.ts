import { describe, expect, it } from 'vitest';

import { NodeWithSameNameExistsValidationError, ValidationError } from '../../../sdk';
import { createFakeDriveVolume } from './fakeDriveVolume';

describe('fake folder creation', () => {
    it('creates a folder, listed in its parent', async () => {
        const { drive } = createFakeDriveVolume({ folder: { name: 'Folder', children: {} } });

        const created = await drive.createFolder('volume~folder', 'New');

        expect(created).toMatchObject({ uid: 'volume~new-1', parentUid: 'volume~folder', name: { value: 'New' } });
        expect(await Array.fromAsync(drive.iterateFolderChildrenNodeUids('volume~folder'))).toEqual(['volume~new-1']);
    });

    it('preserves a seeded item whose uid would be assigned to a new folder', async () => {
        const { drive } = createFakeDriveVolume({ 'new-1': { name: 'Existing.txt' } });

        const created = await drive.createFolder('volume~root', 'New');

        expect(created.uid).toBe('volume~new-2');
        expect(await Array.fromAsync(drive.iterateFolderChildrenNodeUids('volume~root'))).toEqual([
            'volume~new-1',
            'volume~new-2',
        ]);
    });

    it('fails for a name taken in the folder, as the backend (2500), but not in another case', async () => {
        const { drive } = createFakeDriveVolume({ folder: { name: 'Folder', children: {} } });

        const error = drive.createFolder('volume~root', 'Folder');

        await expect(error).rejects.toBeInstanceOf(NodeWithSameNameExistsValidationError);
        await expect(error).rejects.toMatchObject({
            message: 'A file or folder with that name already exists',
            code: 2500,
            existingNodeUid: 'volume~folder',
        });
        await expect(drive.createFolder('volume~root', 'FOLDER')).resolves.toMatchObject({ uid: 'volume~new-1' });
    });

    it('fails for an empty or a too long name, as the SDK', async () => {
        const { drive } = createFakeDriveVolume();

        await expect(drive.createFolder('volume~root', '')).rejects.toEqual(
            new ValidationError('Name must not be empty')
        );
        await expect(drive.createFolder('volume~root', 'a'.repeat(256))).rejects.toEqual(
            new ValidationError('Name must be 255 characters long at most')
        );
    });
});
