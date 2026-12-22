import { describe, expect, it } from 'vitest';

import { MemberRole, ValidationError } from '../../../../sdk';
import { FakeDriveClient } from '../../internal/fakeDriveClients';
import { createFakeDriveVolume } from '../../internal/fakeDriveVolume';
import { serveFakePublicLink } from './fakePublicLink';

const LINK = 'https://drive.proton.me/urls/TOKEN1#PASSWORD1';

const createLink = (shareUrl: { password?: string; expiresIn?: number; permission?: 'read' | 'read_write' } = {}) => {
    const { drive: owner } = createFakeDriveVolume({
        folder: {
            name: 'Folder',
            share: { shareUrl },
            children: { file: { name: 'a.txt', content: { type: 'size', size: '3B' } } },
        },
        other: { name: 'b.txt' },
    });
    const drive = new FakeDriveClient();
    const publicLink = serveFakePublicLink(drive, 'volume~folder', { owner });
    return { drive, owner, publicLink };
};

describe('serveFakePublicLink', () => {
    it('fails to open a missing or expired link as the backend: does not exist', async () => {
        const { drive } = createLink({ expiresIn: 0 });

        const error = drive.experimental.getURLAccessInfo(LINK);
        await expect(error).rejects.toBeInstanceOf(ValidationError);
        await expect(error).rejects.toMatchObject({ message: 'This file or folder does not exist', code: 2501 });
    });

    it.each(['/urls/OTHER#PASSWORD1', '/urls/TOKEN1#OTHER', '/urls/TOKEN1'])(
        'rejects a mismatched public link %s at lookup and authentication',
        async (path) => {
            const { drive } = createLink();
            const url = new URL(path, LINK).href;
            await expect(drive.experimental.getURLAccessInfo(url)).rejects.toMatchObject({ code: 2501 });
            await expect(drive.experimental.authURLAccess(url)).rejects.toMatchObject({ code: 2501 });
        }
    );

    it('asks for the custom password, and fails with a wrong one as the backend', async () => {
        const { drive } = createLink({ password: 'secret' });

        expect(await drive.experimental.getURLAccessInfo(LINK)).toMatchObject({ isCustomPasswordProtected: true });
        const error = drive.experimental.authURLAccess(LINK, 'wrong');
        await expect(error).rejects.toMatchObject({ message: 'Invalid SRP parameter', code: 2026 });
        await expect(drive.experimental.authURLAccess(LINK, 'secret')).resolves.toBeDefined();
    });

    it('serves the shared item as the root, and its children, with the role of the link', async () => {
        const { drive } = createLink({ permission: 'read_write' });

        const client = await drive.experimental.authURLAccess(LINK);
        const root = await client.getRootNode();
        const children = await Array.fromAsync(client.iterateFolderChildren(root.uid));

        expect(root).toMatchObject({ uid: 'volume~folder', parentUid: undefined, directRole: MemberRole.Editor });
        expect(children).toMatchObject([{ uid: 'volume~folder.file', directRole: MemberRole.Editor }]);
    });

    it('downloads the content of a file, as many zeros as its size, without closing the stream', async () => {
        const { drive } = createLink();
        const client = await drive.experimental.authURLAccess(LINK);
        const calls: unknown[] = [];
        // The calls the downloader makes on the stream's writer.
        const stream = {
            getWriter: () => ({
                write: async (chunk: Uint8Array<ArrayBuffer>) => {
                    calls.push(chunk);
                },
                releaseLock: () => {
                    calls.push('releaseLock');
                },
                close: async () => {
                    calls.push('close');
                },
            }),
        } as unknown as WritableStream;

        const downloader = await client.getFileDownloader('volume~folder.file');
        await downloader.downloadToStream(stream).completion();

        // As the SDK: the stream is released, not closed.
        expect(calls).toEqual([new Uint8Array(3), 'releaseLock']);
    });
});
