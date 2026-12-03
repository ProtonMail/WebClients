import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { NodeWithSameNameExistsValidationError } from '@proton/drive/sdk';

import { findDriveFolderUidAtPath, resolveDriveFolderUid } from './driveFolder';

const mocks = vi.hoisted(() => ({
    getMyFilesRootFolder: vi.fn(),
    iterateFolderChildrenNodeUids: vi.fn(),
    iterateNodes: vi.fn(),
    createFolder: vi.fn(),
    getNode: vi.fn(),
}));

vi.mock('@proton/drive/sdk', async (importOriginal) => ({
    ...(await importOriginal<object>()),
    getDrive: () => mocks,
}));

const children = (...nodes: { uid: string; name: string }[]) => {
    mocks.iterateFolderChildrenNodeUids.mockImplementationOnce(async function* () {
        yield* nodes.map(({ uid }) => uid);
    });
    mocks.iterateNodes.mockImplementationOnce(async function* () {
        yield* nodes.map(({ uid, name }) => ({ uid, name: { ok: true, value: name } }));
    });
};

const noChildren = () =>
    mocks.iterateFolderChildrenNodeUids.mockImplementationOnce(async function* () {
        // The folder is empty.
    });

beforeEach(() => {
    mocks.getMyFilesRootFolder.mockResolvedValue({ uid: 'root' });
});

afterEach(() => {
    vi.resetAllMocks();
    localStorage.clear();
});

describe('resolveDriveFolderUid', () => {
    const resolve = () => resolveDriveFolderUid({ path: ['Chat files'], storageKey: 'test-folder', create: true });

    it('uses the folder another upload created meanwhile', async () => {
        noChildren();
        children({ uid: 'folder-created-meanwhile', name: 'Chat files' });
        mocks.createFolder.mockRejectedValue(new NodeWithSameNameExistsValidationError('exists', 2500));

        await expect(resolve()).resolves.toBe('folder-created-meanwhile');
    });

    it('rethrows when the name belongs to something that is not a folder', async () => {
        noChildren();
        noChildren();
        const error = new NodeWithSameNameExistsValidationError('exists', 2500, 'a-file-named-chat-files');
        mocks.createFolder.mockRejectedValue(error);

        await expect(resolve()).rejects.toBe(error);
    });

    it('rethrows other errors from creating the folder', async () => {
        noChildren();
        const error = new Error('quota');
        mocks.createFolder.mockRejectedValue(error);

        await expect(resolve()).rejects.toBe(error);
    });
});

describe('findDriveFolderUidAtPath', () => {
    it('finds the folder at the path by name, without reading or writing a remembered folder', async () => {
        children({ uid: 'meet', name: 'Proton Meet' });
        children({ uid: 'chat', name: 'Chat files' }, { uid: 'renamed', name: 'Q3 deck' });

        await expect(findDriveFolderUidAtPath(['Proton Meet', 'Chat files'])).resolves.toBe('chat');
        expect(mocks.getNode).not.toHaveBeenCalled();
        expect(localStorage.length).toBe(0);
    });

    it('returns nothing and creates nothing when the path does not exist', async () => {
        children({ uid: 'meet', name: 'Proton Meet' }, { uid: 'moved', name: 'Chat files' });
        noChildren();

        await expect(findDriveFolderUidAtPath(['Proton Meet', 'Chat files'])).resolves.toBeUndefined();
        expect(mocks.createFolder).not.toHaveBeenCalled();
    });
});
