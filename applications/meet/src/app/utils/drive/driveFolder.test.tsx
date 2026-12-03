import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { NodeWithSameNameExistsValidationError } from '@proton/drive/sdk';

import { resolveDriveFolderUid } from './driveFolder';

const mocks = vi.hoisted(() => ({
    getMyFilesRootFolder: vi.fn(),
    iterateFolderChildrenNodeUids: vi.fn(),
    iterateNodes: vi.fn(),
    createFolder: vi.fn(),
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

const resolve = () => resolveDriveFolderUid({ path: ['Chat files'], storageKey: 'test-folder', create: true });

describe('resolveDriveFolderUid', () => {
    beforeEach(() => {
        mocks.getMyFilesRootFolder.mockResolvedValue({ uid: 'root' });
    });

    afterEach(() => {
        vi.resetAllMocks();
        localStorage.clear();
    });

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
