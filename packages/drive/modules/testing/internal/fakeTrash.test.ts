import { describe, expect, it } from 'vitest';

import { ServerError, ValidationError } from '../../../sdk';
import { createFakeDriveVolume } from './fakeDriveVolume';

describe('fake trash', () => {
    it('restores an item, as the backend', async () => {
        const { drive } = createFakeDriveVolume({ file: { name: 'a.txt', state: 'Trashed' } });

        const results = await Array.fromAsync(drive.restoreNodes(['volume~file']));

        expect(results).toEqual([{ uid: 'volume~file', ok: true }]);
        expect((await drive.getNode('volume~file')).trashTime).toBeUndefined();
        expect(await Array.fromAsync(drive.iterateTrashedNodeUids())).toEqual([]);
    });

    it('fails to restore an item whose parent is in the trash, as the backend (2511)', async () => {
        const { drive } = createFakeDriveVolume({
            folder: { name: 'Folder', state: 'Trashed', children: { file: { name: 'a.txt', state: 'Trashed' } } },
        });

        const [result] = await Array.fromAsync(drive.restoreNodes(['volume~folder.file']));

        expect(result).toMatchObject({
            ok: false,
            error: {
                message: 'This file or folder is no longer available. A parent folder has been deleted.',
                code: 2511,
            },
        });
        expect(!result.ok && result.error).toBeInstanceOf(ServerError);
    });

    it('fails to restore an item whose name is taken in its folder, as the backend (2500)', async () => {
        const { drive } = createFakeDriveVolume({
            trashed: { name: 'a.txt', state: 'Trashed' },
            active: { name: 'a.txt' },
        });

        const [result] = await Array.fromAsync(drive.restoreNodes(['volume~trashed']));

        expect(result).toMatchObject({
            ok: false,
            error: { message: 'A file or folder with that name already exists', code: 2500 },
        });
        expect(!result.ok && result.error).toBeInstanceOf(ValidationError);
    });

    it('serves an empty Photos trash', async () => {
        const { photos } = createFakeDriveVolume();

        expect(await Array.fromAsync(photos.iterateTrashedNodeUids())).toEqual([]);
    });
});
