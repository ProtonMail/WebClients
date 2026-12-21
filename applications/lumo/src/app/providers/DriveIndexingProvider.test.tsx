import { render, waitFor } from '@testing-library/react';

import { NodeType } from '@proton/drive/sdk';

import type { DriveEvent } from '../hooks/useDriveSDK';
import type { IndexedDriveFolder } from '../redux/slices/lumoUserSettings';
import { cancelFolderIndexing, clearFolderIndexingCancellation } from '../services/driveFolderIndexingState';
import type { DriveDocument } from '../types/documents';
import { DriveIndexingProvider, useDriveIndexing } from './DriveIndexingProvider';

vi.mock('@proton/account/user/hooks', () => ({
    useUser: () => [{ ID: 'user-1' }],
}));

vi.mock('./IsGuestProvider', () => ({
    useIsGuest: () => false,
}));

const fileProcessing = { processFile: vi.fn() };
vi.mock('../hooks/useFileProcessing', () => ({
    useFileProcessing: () => fileProcessing,
}));

const searchService = {
    withDriveRecoveryLock: vi.fn(),
    ensureManifestReady: vi.fn(),
    getDriveDocuments: vi.fn(),
    startRehydration: vi.fn(),
    waitForRehydration: vi.fn(),
    rehydrationActive: true,
    finishRehydration: vi.fn(),
    removeDocumentsMissingFromFolder: vi.fn(),
    removeDocument: vi.fn(),
    removeDriveFileFromFolders: vi.fn(),
    indexDocuments: vi.fn(),
};
const getSearchService = vi.fn(() => searchService);
vi.mock('../services/search/searchService', () => ({
    SearchService: { get: () => getSearchService() },
}));

const driveSdk = {
    browseFolderChildren: vi.fn(),
    getNode: vi.fn(),
    downloadFile: vi.fn(),
    subscribeToTreeEvents: vi.fn(),
    isInitialized: true,
};
vi.mock('../hooks/useDriveSDK', () => ({
    useDriveSDK: () => driveSdk,
}));

const lumoUserSettings: { indexedDriveFolders?: IndexedDriveFolder[] } = {};
const updateSettings = vi.fn();
vi.mock('../hooks', () => ({
    useLumoUserSettings: () => ({ lumoUserSettings, updateSettings }),
}));

let masterKeysReady = true;
vi.mock('../redux/hooks', () => ({
    useLumoSelector: (selector: (state: unknown) => unknown) =>
        selector({
            initialization: { spacesPullSettled: true },
            credentials: { masterKeyState: { status: masterKeysReady ? 'ready' : 'loading' } },
        }),
}));

const recoveryFolder: IndexedDriveFolder = {
    id: 'recovery-folder',
    nodeUid: 'recovery-folder',
    name: 'Recovery folder',
    path: '/Recovery folder',
    indexedAt: 1,
    documentCount: 0,
    isActive: true,
    treeEventScopeId: 'recovery-scope',
};

const driveFile = (id: string) => ({ nodeUid: id, type: NodeType.File, name: `${id}.txt` });

function mockRecovery(files: ReturnType<typeof driveFile>[]) {
    lumoUserSettings.indexedDriveFolders = [recoveryFolder];
    searchService.withDriveRecoveryLock.mockImplementation((recover: () => Promise<void>) => recover());
    searchService.startRehydration.mockReturnValue(true);
    searchService.getDriveDocuments.mockResolvedValue([]);
    searchService.removeDocumentsMissingFromFolder.mockResolvedValue(0);
    searchService.indexDocuments.mockResolvedValue({ success: true });
    driveSdk.browseFolderChildren.mockResolvedValue(files);
    driveSdk.downloadFile.mockResolvedValue(new Uint8Array([97]).buffer);
    driveSdk.subscribeToTreeEvents.mockResolvedValue({ dispose: vi.fn() });
    fileProcessing.processFile.mockResolvedValue({ type: 'text', content: 'searchable text' });
}

describe('DriveIndexingProvider', () => {
    afterEach(() => {
        delete lumoUserSettings.indexedDriveFolders;
        masterKeysReady = true;
        clearFolderIndexingCancellation(recoveryFolder.nodeUid);
        vi.resetAllMocks();
    });

    it('settles when Drive is ready and the user has no indexed folders', () => {
        const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
        let renders = 0;
        const Consumer = () => {
            renders += 1;
            const { isSubscribed, subscribedScopes } = useDriveIndexing();
            return <span>{`${isSubscribed}:${subscribedScopes.length}`}</span>;
        };

        const { container } = render(
            <DriveIndexingProvider>
                <Consumer />
            </DriveIndexingProvider>
        );

        expect(container.textContent).toBe('false:0');
        expect(renders).toBeLessThan(5);
        expect(getSearchService).not.toHaveBeenCalled();
        expect(consoleError).not.toHaveBeenCalledWith(expect.stringContaining('Maximum update depth exceeded'));
        consoleError.mockRestore();
    });

    it.each([
        { name: 'renamed.txt', revisionUid: 'revision-1' },
        { name: 'original.txt', revisionUid: 'revision-2' },
    ])(
        'refreshes a checkpoint with changed identity and the same timestamp ($name, $revisionUid)',
        async (identity) => {
            lumoUserSettings.indexedDriveFolders = [
                {
                    id: 'folder',
                    nodeUid: 'folder',
                    name: 'Folder',
                    path: '/Folder',
                    indexedAt: 1,
                    documentCount: 2,
                    isActive: true,
                },
            ];
            const modifiedTime = new Date(1000);
            searchService.getDriveDocuments.mockResolvedValue([
                {
                    id: 'changed',
                    name: 'original.txt',
                    revisionUid: 'revision-1',
                    modifiedTime: 1000,
                    folderId: 'folder',
                },
                {
                    id: 'unchanged',
                    name: 'other.txt',
                    revisionUid: 'revision-1',
                    modifiedTime: 1000,
                    folderId: 'folder',
                },
            ]);
            searchService.startRehydration.mockReturnValue(true);
            searchService.withDriveRecoveryLock.mockImplementation((recover: () => Promise<void>) => recover());
            driveSdk.browseFolderChildren.mockResolvedValue([
                { nodeUid: 'changed', type: NodeType.File, modifiedTime, ...identity },
                {
                    nodeUid: 'unchanged',
                    type: NodeType.File,
                    modifiedTime,
                    name: 'other.txt',
                    revisionUid: 'revision-1',
                },
            ]);
            driveSdk.downloadFile.mockResolvedValue(new Uint8Array([97]));
            fileProcessing.processFile.mockResolvedValue({ type: 'text', content: 'updated searchable text' });
            const indexed: DriveDocument[] = [];
            searchService.indexDocuments.mockImplementation(async (documents: DriveDocument[]) => {
                indexed.push(...documents);
                return { success: true };
            });

            render(
                <DriveIndexingProvider>
                    <span />
                </DriveIndexingProvider>
            );

            await waitFor(() => expect(searchService.finishRehydration).toHaveBeenCalledWith(true));
            expect(driveSdk.downloadFile.mock.calls).toEqual([['changed']]);
            expect(indexed).toEqual([
                expect.objectContaining({ id: 'changed', ...identity, content: 'updated searchable text' }),
            ]);
        }
    );

    it('subscribes to Drive before the master keys arrive and starts recovery once they are ready', async () => {
        masterKeysReady = false;
        mockRecovery([driveFile('first')]);
        const provider = () => (
            <DriveIndexingProvider>
                <span />
            </DriveIndexingProvider>
        );
        const { rerender } = render(provider());

        await waitFor(() => expect(driveSdk.subscribeToTreeEvents).toHaveBeenCalled());
        expect(searchService.startRehydration).not.toHaveBeenCalled();
        expect(driveSdk.downloadFile).not.toHaveBeenCalled();

        masterKeysReady = true;
        rerender(provider());
        await waitFor(() => expect(searchService.finishRehydration).toHaveBeenCalledWith(true));
        expect(driveSdk.downloadFile).toHaveBeenCalledExactlyOnceWith('first');
    });

    it.each([
        { count: 10, chars: 10, batches: [8, 2], limit: 'file count' },
        { count: 3, chars: 1024 * 1024, batches: [2, 1], limit: 'parsed text size' },
    ])('checkpoints by $limit and flushes the final batch', async ({ count, chars, batches }) => {
        const files = Array.from({ length: count }, (_, index) => driveFile(`file-${index}`));
        mockRecovery(files);
        fileProcessing.processFile.mockResolvedValue({ type: 'text', content: 'a'.repeat(chars) });
        const persisted: string[][] = [];
        searchService.indexDocuments.mockImplementation(async (documents: DriveDocument[]) => {
            persisted.push(documents.map(({ id }) => id));
            return { success: true };
        });

        render(
            <DriveIndexingProvider>
                <span />
            </DriveIndexingProvider>
        );

        await waitFor(() => expect(searchService.finishRehydration).toHaveBeenCalledWith(true));
        expect(persisted.map((ids) => ids.length)).toEqual(batches);
        expect(persisted.flat()).toEqual(files.map(({ nodeUid }) => nodeUid));
    });

    it('leaves recovery resumable and preserves unseen files when a nested listing fails', async () => {
        const visible = driveFile('visible');
        mockRecovery([]);
        driveSdk.browseFolderChildren
            .mockResolvedValueOnce([visible, { nodeUid: 'unavailable', name: 'Unavailable', type: NodeType.Folder }])
            .mockRejectedValueOnce(new Error('Drive listing failed'));

        render(
            <DriveIndexingProvider>
                <span />
            </DriveIndexingProvider>
        );

        await waitFor(() => expect(searchService.finishRehydration).toHaveBeenCalledWith(false));
        expect(searchService.indexDocuments).toHaveBeenCalledOnce();
        expect(driveSdk.downloadFile).toHaveBeenCalledExactlyOnceWith('visible');
        expect(searchService.removeDocumentsMissingFromFolder).not.toHaveBeenCalled();
        expect(updateSettings).not.toHaveBeenCalled();
    });

    it('does not write a file after its folder is unlinked during download', async () => {
        const download = Promise.withResolvers<ArrayBuffer>();
        mockRecovery([driveFile('first'), driveFile('second')]);
        driveSdk.downloadFile.mockReturnValue(download.promise);

        render(
            <DriveIndexingProvider>
                <span />
            </DriveIndexingProvider>
        );

        await waitFor(() => expect(driveSdk.downloadFile).toHaveBeenCalledWith('first'));
        cancelFolderIndexing(recoveryFolder.nodeUid);
        download.resolve(new Uint8Array([97]).buffer);

        await waitFor(() => expect(searchService.finishRehydration).toHaveBeenCalledWith(false));
        expect(driveSdk.downloadFile).toHaveBeenCalledExactlyOnceWith('first');
        expect(searchService.indexDocuments).not.toHaveBeenCalled();
    });

    it('corrects the stored folder count when a prior recovery already pruned a file', async () => {
        lumoUserSettings.indexedDriveFolders = [
            {
                id: 'folder',
                nodeUid: 'folder',
                name: 'Folder',
                path: '/Folder',
                indexedAt: 1,
                documentCount: 2,
                isActive: true,
            },
        ];
        const file = { nodeUid: 'kept', type: NodeType.File, name: 'kept.txt', modifiedTime: new Date(1000) };
        driveSdk.browseFolderChildren.mockResolvedValue([file]);
        searchService.getDriveDocuments.mockResolvedValue([
            { id: 'kept-chunk-1', parentDocumentId: 'kept', name: file.name, modifiedTime: 1000, folderId: 'folder' },
            { id: 'kept-chunk-2', parentDocumentId: 'kept', name: file.name, modifiedTime: 1000, folderId: 'folder' },
        ]);
        searchService.removeDocumentsMissingFromFolder.mockResolvedValue(0);
        searchService.startRehydration.mockReturnValue(true);
        searchService.withDriveRecoveryLock.mockImplementation((recover: () => Promise<void>) => recover());

        render(
            <DriveIndexingProvider>
                <span />
            </DriveIndexingProvider>
        );

        await waitFor(() => expect(searchService.finishRehydration).toHaveBeenCalledWith(true));
        expect(driveSdk.downloadFile).not.toHaveBeenCalled();
        expect(updateSettings).toHaveBeenCalledExactlyOnceWith({
            indexedDriveFolders: [expect.objectContaining({ nodeUid: 'folder', documentCount: 1 })],
            _autoSave: true,
        });
    });

    it('processes a buffered deletion after the provider remounts and recovery finishes', async () => {
        lumoUserSettings.indexedDriveFolders = [
            {
                id: 'folder',
                nodeUid: 'folder',
                name: 'Folder',
                path: '/Folder',
                indexedAt: 1,
                documentCount: 1,
                isActive: true,
                treeEventScopeId: 'scope',
            },
        ];
        searchService.removeDriveFileFromFolders.mockImplementation(async (id: string) =>
            id === 'deleted' ? 'folder' : undefined
        );
        const recovery = Promise.withResolvers<void>();
        const subscribed = Promise.withResolvers<(event: DriveEvent) => Promise<void>>();
        searchService.withDriveRecoveryLock.mockImplementation((recover: () => Promise<void>) => recover());
        searchService.startRehydration.mockReturnValue(false);
        searchService.waitForRehydration.mockReturnValue(recovery.promise);
        driveSdk.subscribeToTreeEvents.mockImplementation(async (_, onEvent) => {
            subscribed.resolve(onEvent);
            return { dispose: vi.fn() };
        });
        const provider = (
            <DriveIndexingProvider>
                <span />
            </DriveIndexingProvider>
        );

        const firstMount = render(provider);
        const sendEvent = await subscribed.promise;
        await sendEvent({ eventId: 'deletion', type: 'node_deleted', nodeUid: 'deleted', treeEventScopeId: 'scope' });
        await sendEvent({
            eventId: 'unlinked-folder-deletion',
            type: 'node_deleted',
            nodeUid: 'unlinked-folder-file',
            treeEventScopeId: 'scope',
        });
        firstMount.unmount();
        render(provider);
        expect(searchService.removeDriveFileFromFolders).not.toHaveBeenCalled();

        recovery.resolve();
        await waitFor(() =>
            expect(searchService.removeDriveFileFromFolders).toHaveBeenCalledWith(
                'unlinked-folder-file',
                new Set(['folder'])
            )
        );
        expect(searchService.removeDriveFileFromFolders).toHaveBeenCalledWith('deleted', new Set(['folder']));
        expect(updateSettings).toHaveBeenCalledExactlyOnceWith({
            indexedDriveFolders: [expect.objectContaining({ nodeUid: 'folder', documentCount: 0 })],
            _autoSave: true,
        });
    });
});
