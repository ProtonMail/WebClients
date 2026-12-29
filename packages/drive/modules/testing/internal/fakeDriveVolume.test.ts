import { describe, expect, it } from 'vitest';

import { MemberRole, NodeType, ServerError, ValidationError } from '../../../sdk';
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

    it('copies a folder with its content, and refuses a name taken in the target until given a free one', async () => {
        const { drive } = createVolume();
        const copy = async (item: string | { uid: string; name: string }) => {
            const results = [];
            for await (const result of drive.copyNodes([item], 'volume~root')) {
                results.push(result);
            }
            return results[0];
        };

        const conflict = await copy('volume~folder');
        const name = await drive.getAvailableName('volume~root', 'Folder', NodeType.Folder);
        const copied = await copy({ uid: 'volume~folder', name });

        expect(conflict).toMatchObject({ ok: false, error: { code: 2500 } });
        expect(name).toBe('Folder (1)');
        expect(await drive.getAvailableName('volume~root', 'a.txt', NodeType.File)).toBe('a (1).txt');
        if (!copied.ok) {
            throw copied.error;
        }
        const children = [];
        for await (const child of drive.iterateFolderChildren(copied.newUid)) {
            children.push(child.name);
        }
        expect(children).toEqual([{ ok: true, value: 'Sub' }]);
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

    it('removes a device with its folders and links, as the backend', async () => {
        const { drive } = createFakeDriveVolume({
            mac: {
                type: 'mac',
                synced: true,
                folders: { docs: { name: 'Docs', share: { shareUrl: {} }, children: {} } },
            },
        });

        await drive.deleteDevice('device~mac');

        expect(await Array.fromAsync(drive.iterateDevices())).toEqual([]);
        await expect(drive.getNode('volume~mac')).rejects.toThrow('Unknown node');
        await expect(drive.getNode('volume~mac.docs')).rejects.toThrow('Unknown node');
        await expect(drive.getNodeUid('device-mac', 'mac')).rejects.toMatchObject({ code: 2061 });
        expect(await drive.getSharingInfo('volume~mac.docs')).toBeUndefined();
    });

    it('fails to remove an unknown or removed device, as the backend', async () => {
        const { drive } = createFakeDriveVolume({ mac: { type: 'mac', folders: {} } });
        await drive.deleteDevice('device~mac');

        const error = drive.deleteDevice('device~mac');

        await expect(error).rejects.toBeInstanceOf(ValidationError);
        await expect(error).rejects.toMatchObject({ message: 'Device not found', code: 2501 });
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

    it('changes the role of a member and removes members, then the share with its last member, as the SDK', async () => {
        const { drive } = createFakeDriveVolume({
            folder: {
                name: 'Team',
                children: {},
                share: {
                    members: [
                        { email: 'viewer@example.com', permissions: 'read' },
                        { email: 'editor@example.com', permissions: 'read_write' },
                    ],
                },
            },
        });

        const updated = await drive.shareNode('volume~folder', {
            users: [{ email: 'viewer@example.com', role: MemberRole.Editor }],
        });
        expect(updated.members.map(({ inviteeEmail, role }) => [inviteeEmail, role])).toEqual([
            ['viewer@example.com', MemberRole.Editor],
            ['editor@example.com', MemberRole.Editor],
        ]);

        const afterRemoval = await drive.unshareNode('volume~folder', { users: ['editor@example.com'] });
        expect(afterRemoval?.members.map(({ inviteeEmail }) => inviteeEmail)).toEqual(['viewer@example.com']);

        expect(await drive.unshareNode('volume~folder', { users: ['viewer@example.com'] })).toBeUndefined();
        expect(await drive.getSharingInfo('volume~folder')).toBeUndefined();
        expect((await drive.getNode('volume~folder')).isShared).toBe(false);
    });

    it('lists no invitation, for Drive and Photos', async () => {
        const { drive, photos } = createVolume();

        expect(await Array.fromAsync(drive.iterateInvitations())).toEqual([]);
        expect(await Array.fromAsync(photos.iterateInvitations())).toEqual([]);
    });

    it('lists the nodes shared by link, not those whose link was removed, as the SDK', async () => {
        const { drive, photos } = createFakeDriveVolume({
            shared: { name: 'shared.txt', share: { shareUrl: {} } },
            other: { name: 'other.txt' },
        });
        await drive.shareNode('volume~other', { urlAccess: true });
        await drive.unshareNode('volume~shared', { urlAccess: 'remove' });

        expect(await Array.fromAsync(drive.iterateSharedNodeUids())).toEqual(['volume~other']);
        expect(await Array.fromAsync(photos.iterateSharedNodeUids())).toEqual([]);
    });
});
