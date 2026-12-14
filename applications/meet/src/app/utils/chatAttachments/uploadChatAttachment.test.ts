import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
    MemberRole,
    NodeType,
    NodeWithSameNameExistsValidationError,
    ThumbnailType,
    ValidationError,
} from '@proton/drive/sdk';
import { DAY } from '@proton/shared/lib/constants';

import { getChatFilesFolderUidStorageKey } from './chatFilesFolderStorageKey';
import { trashChatAttachment, trashExpiredChatAttachments, uploadChatAttachment } from './uploadChatAttachment';

const mocks = vi.hoisted(() => ({
    resolveDriveFolderUid: vi.fn(),
    findDriveFolderUidAtPath: vi.fn(),
    generateThumbnail: vi.fn(),
    getFileUploader: vi.fn(),
    getAvailableName: vi.fn(),
    shareNode: vi.fn(),
    unshareNode: vi.fn(),
    trashNodes: vi.fn(),
    iterateFolderChildrenNodeUids: vi.fn(),
    iterateNodes: vi.fn(),
    getSharingInfo: vi.fn(),
}));

vi.mock('../drive/driveFolder', () => ({
    resolveDriveFolderUid: mocks.resolveDriveFolderUid,
    findDriveFolderUidAtPath: mocks.findDriveFolderUidAtPath,
}));

vi.mock('@proton/drive/public/thumbnails', () => ({ generateThumbnail: mocks.generateThumbnail }));

vi.mock('@proton/drive/sdk', async (importOriginal) => ({
    ...(await importOriginal<object>()),
    getDrive: () => ({
        getFileUploader: mocks.getFileUploader,
        getAvailableName: mocks.getAvailableName,
        shareNode: mocks.shareNode,
        unshareNode: mocks.unshareNode,
        trashNodes: mocks.trashNodes,
        iterateFolderChildrenNodeUids: mocks.iterateFolderChildrenNodeUids,
        iterateNodes: mocks.iterateNodes,
        getSharingInfo: mocks.getSharingInfo,
    }),
}));

const NOW = new Date('2026-12-01T12:00:00Z');
const SHARE_URL = 'https://drive.proton.black/urls/TOKEN1234#abcdefghijkl';

const mockUploader = (nodeUid = 'node-1') => ({
    uploadFromStream: vi.fn(async () => ({ completion: async () => ({ nodeUid }) })),
});

const report = vi.fn();

const upload = (file: File, signal = new AbortController().signal) =>
    uploadChatAttachment({ file, userId: 'user-1', signal, report });

const trashResults = (...results: object[]) =>
    mocks.trashNodes.mockImplementation(async function* () {
        yield* results;
    });

describe('uploadChatAttachment', () => {
    beforeEach(() => {
        vi.stubGlobal('window', { location: { host: 'meet.proton.black' } });
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(NOW);
        mocks.resolveDriveFolderUid.mockResolvedValue('folder-1');
        mocks.getFileUploader.mockResolvedValue(mockUploader());
        mocks.shareNode.mockResolvedValue({ urlAccess: { url: SHARE_URL } });
        trashResults({ uid: 'node-1', ok: true });
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.clearAllMocks();
        vi.unstubAllGlobals();
    });

    it('uploads to Proton Meet/Chat files and shares a Viewer link that expires after 7 days', async () => {
        const file = new File(['hello'], 'notes.txt', { type: 'text/plain' });
        const controller = new AbortController();

        const uploaded = await upload(file, controller.signal);

        expect(mocks.resolveDriveFolderUid).toHaveBeenCalledWith(
            expect.objectContaining({
                path: ['Proton Meet', 'Chat files'],
                storageKey: getChatFilesFolderUidStorageKey('user-1'),
                create: true,
                signal: controller.signal,
            })
        );
        expect(mocks.getFileUploader).toHaveBeenCalledWith(
            'folder-1',
            'notes.txt',
            { mediaType: 'text/plain', expectedSize: file.size },
            controller.signal
        );
        expect(mocks.shareNode).toHaveBeenCalledWith('node-1', {
            urlAccess: { role: MemberRole.Viewer, expiration: new Date(NOW.getTime() + 7 * DAY) },
        });
        expect(uploaded).toEqual({
            attachment: {
                url: 'https://drive.proton.me/urls/TOKEN1234#abcdefghijkl',
                expires: Math.floor((NOW.getTime() + 7 * DAY) / 1000),
            },
            nodeUid: 'node-1',
        });
        expect(mocks.generateThumbnail).not.toHaveBeenCalled();
        expect(mocks.trashNodes).not.toHaveBeenCalled();
    });

    it('sends the link as Drive built it in production', async () => {
        vi.stubGlobal('window', { location: { host: 'meet.proton.me' } });

        const uploaded = await upload(new File(['hello'], 'notes.txt'));

        expect(uploaded.attachment.url).toBe(SHARE_URL);
    });

    it('uploads under an available name when the folder already holds a file with the same name', async () => {
        mocks.getFileUploader
            .mockRejectedValueOnce(new NodeWithSameNameExistsValidationError('exists', 2500))
            .mockResolvedValueOnce(mockUploader('node-2'));
        mocks.getAvailableName.mockResolvedValue('notes (1).txt');

        await upload(new File(['hello'], 'notes.txt', { type: 'text/plain' }));

        expect(mocks.getAvailableName).toHaveBeenCalledWith('folder-1', 'notes.txt', NodeType.File);
        expect(mocks.getFileUploader).toHaveBeenLastCalledWith(
            'folder-1',
            'notes (1).txt',
            expect.anything(),
            expect.any(AbortSignal)
        );
        expect(mocks.shareNode).toHaveBeenCalledWith('node-2', expect.anything());
    });

    it('rethrows other upload errors without retrying', async () => {
        const error = new Error('quota');
        mocks.getFileUploader.mockRejectedValue(error);

        await expect(upload(new File(['hello'], 'notes.txt'))).rejects.toBe(error);
        expect(mocks.getAvailableName).not.toHaveBeenCalled();
        expect(mocks.shareNode).not.toHaveBeenCalled();
    });

    it('fails when Drive returns no usable public link', async () => {
        mocks.shareNode.mockResolvedValue({ urlAccess: { url: 'https://drive.proton.me/urls/TOKEN1234' } });

        await expect(upload(new File(['hello'], 'notes.txt'))).rejects.toThrow('no public link');
        expect(mocks.unshareNode).toHaveBeenCalledWith('node-1', { urlAccess: 'remove' });
        expect(mocks.trashNodes).toHaveBeenCalledWith(['node-1']);
    });

    it('trashes the uploaded file when sharing it fails', async () => {
        const error = new Error('share failed');
        mocks.shareNode.mockRejectedValue(error);

        await expect(upload(new File(['hello'], 'notes.txt'))).rejects.toBe(error);
        expect(mocks.trashNodes).toHaveBeenCalledWith(['node-1']);
        expect(report).not.toHaveBeenCalled();
    });

    it('trashes the shared file when the upload was cancelled before it finished', async () => {
        const controller = new AbortController();
        mocks.shareNode.mockImplementation(async () => {
            controller.abort();
            return { urlAccess: { url: SHARE_URL } };
        });

        await expect(upload(new File(['hello'], 'notes.txt'), controller.signal)).rejects.toThrow();
        expect(mocks.unshareNode).toHaveBeenCalledWith('node-1', { urlAccess: 'remove' });
        expect(mocks.trashNodes).toHaveBeenCalledWith(['node-1']);
    });

    it("returns the small thumbnail it uploaded with a video, for the sender's own message", async () => {
        const small = new Uint8Array([1]);
        const thumbnails = [
            { type: ThumbnailType.Type2, thumbnail: new Uint8Array([2]) },
            { type: ThumbnailType.Type1, thumbnail: small },
        ];
        mocks.generateThumbnail.mockReturnValue({
            thumbnailsPromise: Promise.resolve({ ok: true, result: { thumbnails } }),
        });
        const uploader = mockUploader();
        mocks.getFileUploader.mockResolvedValue(uploader);

        const uploaded = await upload(new File(['mov'], 'clip.mov', { type: 'video/quicktime' }));

        expect(uploader.uploadFromStream).toHaveBeenCalledWith(expect.anything(), thumbnails);
        expect(uploaded.thumbnail).toBe(small);
    });

    it.each([
        ['returns an error', () => Promise.resolve({ ok: false, error: new Error('decode') })],
        ['rejects', () => Promise.reject(new Error('no processor'))],
    ])('uploads an image without thumbnails when generating them %s', async (_, thumbnailsPromise) => {
        mocks.generateThumbnail.mockReturnValue({ thumbnailsPromise: thumbnailsPromise() });
        const uploader = mockUploader();
        mocks.getFileUploader.mockResolvedValue(uploader);

        await upload(new File(['png'], 'photo.png', { type: 'image/png' }));

        expect(mocks.generateThumbnail).toHaveBeenCalled();
        expect(uploader.uploadFromStream).toHaveBeenCalledWith(expect.anything(), []);
    });
});

describe('trashChatAttachment', () => {
    afterEach(() => {
        vi.clearAllMocks();
    });

    it('removes the public link before trashing the file, so a restore does not bring the link back', async () => {
        const calls: string[] = [];
        mocks.unshareNode.mockImplementationOnce(async () => {
            calls.push('unshare');
        });
        mocks.trashNodes.mockImplementation(async function* () {
            calls.push('trash');
            yield { uid: 'node-1', ok: true };
        });

        await trashChatAttachment('node-1', report);

        expect(mocks.unshareNode).toHaveBeenCalledWith('node-1', { urlAccess: 'remove' });
        expect(calls).toEqual(['unshare', 'trash']);
        expect(report).not.toHaveBeenCalled();
    });

    it('still trashes the file and reports a fixed message when removing the link fails', async () => {
        mocks.unshareNode.mockRejectedValueOnce(new TypeError('boom notes.txt'));
        trashResults({ uid: 'node-1', ok: true });

        await trashChatAttachment('node-1', report);

        expect(mocks.trashNodes).toHaveBeenCalledWith(['node-1']);
        expect(report).toHaveBeenCalledWith('Failed to remove the link of a chat attachment', {
            context: { errorName: 'TypeError', errorCode: undefined },
        });
    });

    it('reports an unexpected failure with a fixed message', async () => {
        trashResults({ uid: 'node-1', ok: false, error: new TypeError('boom notes.txt') });

        await trashChatAttachment('node-1', report);

        expect(report).toHaveBeenCalledWith('Failed to trash a chat attachment', {
            context: { errorName: 'TypeError', errorCode: undefined },
        });
    });

    it('does not report a file that is already gone', async () => {
        trashResults({ uid: 'node-1', ok: false, error: new ValidationError('Node not found', 2501) });

        await trashChatAttachment('node-1', report);

        expect(report).not.toHaveBeenCalled();
    });
});

describe('trashExpiredChatAttachments', () => {
    const linkExpirations = new Map<string, Date | undefined>();

    const file = (uid: string, ageInDays: number, extra: object = {}) => ({
        uid,
        type: NodeType.File,
        creationTime: new Date(NOW.getTime() - ageInDays * DAY),
        isSharedByUrl: false,
        ...extra,
    });

    const linkedFile = (uid: string, ageInDays: number, linkExpiresInDays: number | undefined, extra: object = {}) => {
        linkExpirations.set(
            uid,
            linkExpiresInDays === undefined ? undefined : new Date(NOW.getTime() + linkExpiresInDays * DAY)
        );
        return file(uid, ageInDays, { isSharedByUrl: true, ...extra });
    };

    const listFolder = (...nodes: ({ uid: string } | { missingUid: string })[]) => {
        mocks.iterateFolderChildrenNodeUids.mockImplementation(async function* () {
            yield* nodes.map((node) => ('uid' in node ? node.uid : node.missingUid));
        });
        mocks.iterateNodes.mockImplementation(async function* () {
            yield* nodes;
        });
    };

    const sweep = (signal = new AbortController().signal) => trashExpiredChatAttachments({ signal, report });

    beforeEach(() => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(NOW);
        mocks.findDriveFolderUidAtPath.mockResolvedValue('folder-1');
        mocks.getSharingInfo.mockImplementation(async (uid: string) => ({
            urlAccess: { expirationTime: linkExpirations.get(uid) },
        }));
        trashResults();
    });

    afterEach(() => {
        linkExpirations.clear();
        vi.useRealTimers();
        vi.clearAllMocks();
    });

    it('trashes only the files whose public link has expired', async () => {
        listFolder(
            linkedFile('expired-1', 9, -2),
            linkedFile('expired-2', 30, -23),
            linkedFile('link-extended', 30, 5),
            linkedFile('link-without-expiry', 30, undefined),
            linkedFile('recent', 2, 5),
            file('no-link', 30),
            file('folder', 30, { type: NodeType.Folder, isSharedByUrl: true }),
            linkedFile('trashed', 30, -23, { trashTime: new Date() }),
            { missingUid: 'gone' }
        );

        await sweep();

        expect(mocks.trashNodes).toHaveBeenCalledTimes(1);
        expect(mocks.trashNodes).toHaveBeenCalledWith(['expired-1', 'expired-2'], expect.any(AbortSignal));
        expect(mocks.getSharingInfo).not.toHaveBeenCalledWith('no-link');
        expect(mocks.getSharingInfo).not.toHaveBeenCalledWith('recent');
        expect(report).not.toHaveBeenCalled();
    });

    it('sweeps only the folder at My files/Proton Meet/Chat files, never a remembered one the user may have renamed or moved', async () => {
        listFolder(linkedFile('expired', 9, -2));
        const controller = new AbortController();

        await sweep(controller.signal);

        expect(mocks.findDriveFolderUidAtPath).toHaveBeenCalledWith(['Proton Meet', 'Chat files'], controller.signal);
        expect(mocks.resolveDriveFolderUid).not.toHaveBeenCalled();
        expect(mocks.iterateFolderChildrenNodeUids).toHaveBeenCalledWith('folder-1', undefined, controller.signal);
    });

    it('still trashes the other expired files when reading one file’s link fails', async () => {
        listFolder(linkedFile('expired-1', 9, -2), linkedFile('unreadable', 9, -2), linkedFile('expired-2', 9, -2));
        mocks.getSharingInfo.mockImplementation(async (uid: string) => {
            if (uid === 'unreadable') {
                throw new TypeError('No address found');
            }
            return { urlAccess: { expirationTime: linkExpirations.get(uid) } };
        });

        await sweep();

        expect(mocks.trashNodes).toHaveBeenCalledWith(['expired-1', 'expired-2'], expect.any(AbortSignal));
        expect(report).toHaveBeenCalledTimes(1);
        expect(report).toHaveBeenCalledWith('Failed to trash expired chat attachments', {
            context: { errorName: 'TypeError', errorCode: undefined },
        });
    });

    it('does nothing when there is no chat files folder or nothing has expired', async () => {
        mocks.findDriveFolderUidAtPath.mockResolvedValueOnce(undefined);
        await sweep();

        listFolder(linkedFile('live', 9, 1));
        await sweep();

        expect(mocks.trashNodes).not.toHaveBeenCalled();
    });

    it('reports an unexpected failure without throwing, and stays silent once aborted', async () => {
        mocks.findDriveFolderUidAtPath.mockRejectedValueOnce(new TypeError('boom'));
        await expect(sweep()).resolves.toBeUndefined();

        expect(report).toHaveBeenCalledWith('Failed to trash expired chat attachments', {
            context: { errorName: 'TypeError', errorCode: undefined },
        });

        report.mockClear();
        const controller = new AbortController();
        controller.abort();
        mocks.findDriveFolderUidAtPath.mockRejectedValueOnce(new TypeError('aborted'));
        await sweep(controller.signal);

        expect(report).not.toHaveBeenCalled();
    });
});
