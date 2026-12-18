import { describe, expect, it } from 'vitest';

import { MemberRole, ServerError } from '../../../sdk';
import { createFakeDriveVolume } from './fakeDriveVolume';

const createVolume = () =>
    createFakeDriveVolume({
        folder: { name: 'Folder', children: { sub: { name: 'Sub', children: {} } } },
        file: { name: 'a.txt' },
    });

const move = async (drive: ReturnType<typeof createVolume>['drive'], uid: string, to: string) => {
    const results = [];
    for await (const result of drive.moveNodes([uid], to)) {
        results.push(result);
    }
    return results;
};

describe('createFakeDriveVolume', () => {
    it('fails to move into a file, as the SDK', async () => {
        const { drive } = createVolume();

        const [result] = await move(drive, 'volume~folder', 'volume~file');

        expect(result).toMatchObject({ ok: false, error: { message: 'Moving item to a non-folder is not allowed' } });
    });

    it('fails to move a folder into itself or a sub-folder, as the backend', async () => {
        const { drive } = createVolume();

        const [intoItself] = await move(drive, 'volume~folder', 'volume~folder');
        const [intoSub] = await move(drive, 'volume~folder', 'volume~folder.sub');

        const error = { message: 'Cannot move a folder into a sub-folder', code: 2000 };
        expect(intoItself).toMatchObject({ ok: false, error });
        expect(intoSub).toMatchObject({ ok: false, error });
        expect((await drive.getNode('volume~folder')).parentUid).toBe('volume~root');
    });

    it('makes a node uid from the share and node id of an app URL, and fails for an unknown share, as the SDK', async () => {
        const { drive } = createVolume();

        expect(await drive.getNodeUid('share', 'folder.sub')).toBe('volume~folder.sub');
        // The SDK only loads the share: it does not check the node.
        expect(await drive.getNodeUid('share', 'unknown')).toBe('volume~unknown');
        const error = drive.getNodeUid('unknown', 'folder.sub');
        await expect(error).rejects.toBeInstanceOf(ServerError);
        await expect(error).rejects.toMatchObject({ message: 'Invalid ID', code: 2061 });
    });

    it('rejects a public link expiring in the past, as the SDK', async () => {
        const { drive } = createVolume();

        await expect(
            drive.shareNode('volume~file', {
                urlAccess: { role: MemberRole.Viewer, expiration: new Date(Date.now() - 1000) },
            })
        ).rejects.toThrow('Expiration date cannot be in the past');
        expect(await drive.getSharingInfo('volume~file')).toBeUndefined();
    });

    it('sets an existing link back to viewer with `urlAccess: true`, as the SDK', async () => {
        const { drive } = createVolume();
        const editorLink = await drive.shareNode('volume~file', { urlAccess: { role: MemberRole.Editor } });

        const result = await drive.shareNode('volume~file', { urlAccess: true });

        expect(result.urlAccess).toMatchObject({ url: editorLink.urlAccess?.url, role: MemberRole.Viewer });
    });

    it('does not fake invites', async () => {
        const { drive } = createVolume();

        await expect(drive.shareNode('volume~file', { users: ['someone@example.com'] })).rejects.toThrow(
            'not supported'
        );
        await expect(drive.unshareNode('volume~file', { users: ['someone@example.com'] })).rejects.toThrow(
            'not supported'
        );
    });
});
