import { describe, expect, it } from 'vitest';

import { RevisionState } from '../../../sdk';
import { createFakeDriveVolume } from './fakeDriveVolume';

const createVolume = () =>
    createFakeDriveVolume({
        file: {
            name: 'a.txt',
            revisions: [
                { creationTime: '2023-05-10T12:00:00Z', content: { type: 'size', size: '2KB' } },
                { creationTime: '2023-06-15T12:00:00Z' },
            ],
        },
    });

const listRevisions = async (drive: ReturnType<typeof createVolume>['drive']) =>
    (await Array.fromAsync(drive.iterateRevisions('volume~file'))).map(({ uid, state }) => ({ uid, state }));

describe('fake revisions', () => {
    it('lists the active revision, then the earlier ones newest first, as the SDK', async () => {
        const { drive } = createVolume();

        expect(await listRevisions(drive)).toEqual([
            { uid: 'volume~file~revision', state: RevisionState.Active },
            { uid: 'volume~file~revision-2', state: RevisionState.Superseded },
            { uid: 'volume~file~revision-1', state: RevisionState.Superseded },
        ]);
    });

    it('restores an earlier revision as a new active copy and keeps the others, as the backend', async () => {
        const { drive } = createVolume();

        await drive.restoreRevision('volume~file~revision-1');

        const node = await drive.getNode('volume~file');
        expect(node.activeRevision?.uid).toBe('volume~file~restored-1');
        expect(await listRevisions(drive)).toEqual([
            { uid: 'volume~file~restored-1', state: RevisionState.Active },
            { uid: 'volume~file~revision', state: RevisionState.Superseded },
            { uid: 'volume~file~revision-2', state: RevisionState.Superseded },
            { uid: 'volume~file~revision-1', state: RevisionState.Superseded },
        ]);
    });

    it('fails to restore or delete the active revision, as the backend (2511)', async () => {
        const { drive } = createVolume();

        await expect(drive.restoreRevision('volume~file~revision')).rejects.toMatchObject({ code: 2511 });
        await expect(drive.deleteRevision('volume~file~revision')).rejects.toMatchObject({
            message: 'Cannot delete active revision',
            code: 2511,
        });
    });

    it('deletes an earlier revision, then fails to delete it again (2501)', async () => {
        const { drive } = createVolume();

        await drive.deleteRevision('volume~file~revision-2');

        expect((await listRevisions(drive)).map(({ uid }) => uid)).toEqual([
            'volume~file~revision',
            'volume~file~revision-1',
        ]);
        await expect(drive.deleteRevision('volume~file~revision-2')).rejects.toMatchObject({ code: 2501 });
    });

    it('downloads an earlier revision at its own size, and fails for an unknown one (2501)', async () => {
        const { drive } = createVolume();

        expect((await drive.getFileRevisionDownloader('volume~file~revision-1')).getClaimedSizeInBytes()).toBe(2048);
        expect((await drive.getFileRevisionDownloader('volume~file~revision-2')).getClaimedSizeInBytes()).toBe(1024);
        await expect(drive.getFileRevisionDownloader('volume~file~missing')).rejects.toMatchObject({ code: 2501 });
    });

    it('keeps the revision a new upload replaces as an earlier one', async () => {
        const { drive } = createFakeDriveVolume({ file: { name: 'a.txt' } });
        const uploader = await drive.getFileRevisionUploader('volume~file', {
            mediaType: 'text/plain',
            expectedSize: 5,
        });
        const controller = await uploader.uploadFromStream(new Blob(['hello']).stream(), []);
        const { nodeRevisionUid } = await controller.completion();

        expect((await listRevisions(drive)).map(({ uid }) => uid)).toEqual([nodeRevisionUid, 'volume~file~revision']);
    });
});
