import { NodeType } from '@protontech/drive-sdk';

import { FakeDriveClient } from '../testing';
import { UploadManager } from './UploadManager';
import { EMPTY_FOLDER_PLACEHOLDER_FILE, EMPTY_FOLDER_PLACEHOLDER_MIMETYPE } from './constants';
import { useUploadControllerStore } from './store/uploadController.store';
import { useUploadQueueStore } from './store/uploadQueue.store';
import {
    EmptyFileDecision,
    type FileUploadItem,
    type PhotosUploadItem,
    UploadStatus,
    isPhotosUploadItem,
} from './types';
import { FileUnreadableError } from './utils/findUnreadableFiles';
import { getNextTasks } from './utils/schedulerHelpers';
import { uploadLogError } from './utils/uploadLogger';

vi.mock('./utils/uploadLogger');

const createFileWithPath = (name: string, path: string) => {
    const file = new File(['test content'], name);
    Object.defineProperty(file, 'webkitRelativePath', { value: path });
    return file;
};

const createEmptyFileWithPath = (name: string, path: string, type?: string) => {
    const file = new File([], name, type ? { type } : undefined);
    Object.defineProperty(file, 'webkitRelativePath', { value: path });
    return file;
};

// Some browsers hand over a dropped file that is not empty on disk as a 0-byte File: a 0-length
// slice reads fine, but reading it whole fails (DRVWEB-5615). Only the whole read is mocked.
const createUnreadableFileWithPath = (name: string, path: string, errorName = 'NotFoundError') => {
    const file = createEmptyFileWithPath(name, path);
    vi.spyOn(file, 'arrayBuffer').mockRejectedValue(new DOMException('File could not be read', errorName));
    return file;
};

const getQueueItem = (name: string) =>
    Array.from(useUploadQueueStore.getState().queue.values()).find((item) => item.name === name) as FileUploadItem;

vi.mock('./orchestration/UploadOrchestrator', () => {
    return {
        UploadOrchestrator: vi.fn().mockImplementation(function () {
            return {
                start: vi.fn().mockResolvedValue(undefined),
                stop: vi.fn(),
                reset: vi.fn(),
                cancel: vi.fn(),
                chooseConflictStrategy: vi.fn(),
                setConflictResolver: vi.fn(),
                removeConflictResolver: vi.fn(),
                subscribeToEvents: vi.fn().mockReturnValue(() => {}),
                hasSubscriptions: vi.fn().mockReturnValue(false),
                setDriveClient: vi.fn(),
                emitFileQueued: vi.fn(),
            };
        }),
    };
});

describe('UploadManager', () => {
    let uploadManager: UploadManager;

    beforeEach(() => {
        uploadManager = new UploadManager();
        useUploadQueueStore.getState().clearQueue();
    });

    afterEach(() => {
        uploadManager.clearUploadQueue();
    });

    it('keeps concurrent uploads and their folders bound to the originating client', async () => {
        const first = new FakeDriveClient();
        const second = new FakeDriveClient();
        await Promise.all([
            uploadManager.upload([createFileWithPath('one.txt', 'Folder/one.txt')], 'root', first),
            uploadManager.upload([new File(['two'], 'two.txt')], 'root', second),
        ]);
        expect(getQueueItem('Folder').drive).toBe(first);
        expect(getQueueItem('one.txt').drive).toBe(first);
        expect(getQueueItem('two.txt').drive).toBe(second);

        const tasks = getNextTasks(
            useUploadQueueStore.getState().getQueue(),
            {
                activePreparingFiles: 0,
                activeUploadingFiles: 0,
                activeFolders: 0,
                activeBytesTotal: 0,
                taskLoads: new Map(),
            },
            2,
            2
        );
        expect(tasks).toHaveLength(2);
        expect(tasks.find((task) => task.type === NodeType.Folder)?.drive).toBe(first);
        expect(tasks.find((task) => task.type === NodeType.File)?.drive).toBe(second);
    });

    describe('upload with mixed files and folders', () => {
        it('should correctly handle standalone files mixed with folder structures', async () => {
            const files = [
                createFileWithPath('standalone1.txt', ''),
                createFileWithPath('standalone2.pdf', ''),
                createFileWithPath('file-in-folder.txt', 'MyFolder/file-in-folder.txt'),
                createFileWithPath('nested-file.js', 'MyFolder/subfolder/nested-file.js'),
            ];

            await uploadManager.upload(files, 'parent-uid-123');

            const queueState = useUploadQueueStore.getState();
            const queueItems = Array.from(queueState.queue.values());

            const folderItems = queueItems.filter((item) => item.type === NodeType.Folder);
            const fileItems = queueItems.filter((item) => item.type === NodeType.File);

            expect(folderItems).toHaveLength(2);
            expect(folderItems.some((item) => item.name === 'MyFolder')).toBe(true);
            expect(folderItems.some((item) => item.name === 'subfolder')).toBe(true);

            expect(fileItems).toHaveLength(4);
            expect(fileItems.some((item) => item.name === 'standalone1.txt')).toBe(true);
            expect(fileItems.some((item) => item.name === 'standalone2.pdf')).toBe(true);
            expect(fileItems.some((item) => item.name === 'file-in-folder.txt')).toBe(true);
            expect(fileItems.some((item) => item.name === 'nested-file.js')).toBe(true);

            const standalone1 = fileItems.find((item) => item.name === 'standalone1.txt') as FileUploadItem;
            expect(standalone1?.parentUid).toBe('parent-uid-123');
            expect(standalone1?.parentUploadId).toBeUndefined();
        });

        it('should not create folders for standalone files', async () => {
            const files = [
                createFileWithPath('file1.txt', ''),
                createFileWithPath('file2.pdf', 'file2.pdf'),
                createFileWithPath('folder-file.txt', 'RealFolder/folder-file.txt'),
            ];

            await uploadManager.upload(files, 'parent-uid-456');

            const queueState = useUploadQueueStore.getState();
            const queueItems = Array.from(queueState.queue.values());

            const folderItems = queueItems.filter((item) => item.type === NodeType.Folder);

            expect(folderItems).toHaveLength(1);
            expect(folderItems[0].name).toBe('RealFolder');

            const fileItems = queueItems.filter((item) => item.type === NodeType.File);
            const standaloneFiles = fileItems.filter(
                (item) => item.name === 'file1.txt' || item.name === 'file2.pdf'
            ) as FileUploadItem[];

            expect(standaloneFiles).toHaveLength(2);
            standaloneFiles.forEach((file) => {
                expect(file.parentUid).toBe('parent-uid-456');
                expect(file.parentUploadId).toBeUndefined();
            });
        });

        it('should handle multiple folders with standalone files', async () => {
            const files = [
                createFileWithPath('root-file.txt', ''),
                createFileWithPath('file1.txt', 'Folder1/file1.txt'),
                createFileWithPath('file2.txt', 'Folder2/file2.txt'),
                createFileWithPath('another-root.pdf', 'another-root.pdf'),
            ];

            await uploadManager.upload(files, 'parent-uid-789');

            const queueState = useUploadQueueStore.getState();
            const queueItems = Array.from(queueState.queue.values());

            const folderItems = queueItems.filter((item) => item.type === NodeType.Folder);
            expect(folderItems).toHaveLength(2);
            expect(folderItems.some((item) => item.name === 'Folder1')).toBe(true);
            expect(folderItems.some((item) => item.name === 'Folder2')).toBe(true);

            const fileItems = queueItems.filter((item) => item.type === NodeType.File);
            expect(fileItems).toHaveLength(4);

            const rootFiles = fileItems.filter(
                (item) => item.name === 'root-file.txt' || item.name === 'another-root.pdf'
            ) as FileUploadItem[];
            expect(rootFiles).toHaveLength(2);
            rootFiles.forEach((file) => {
                expect(file.parentUid).toBe('parent-uid-789');
                expect(file.parentUploadId).toBeUndefined();
            });
        });
    });

    describe('empty file handling', () => {
        it('should not prompt for the .proton-drive-keep placeholder and still create its empty folder', async () => {
            const emptyFileResolver = vi.fn().mockResolvedValue(EmptyFileDecision.Cancel);
            uploadManager.setEmptyFileResolver(emptyFileResolver);

            const files = [
                createEmptyFileWithPath(
                    EMPTY_FOLDER_PLACEHOLDER_FILE,
                    `EmptyFolder/${EMPTY_FOLDER_PLACEHOLDER_FILE}`,
                    EMPTY_FOLDER_PLACEHOLDER_MIMETYPE
                ),
            ];

            await uploadManager.upload(files, 'parent-uid-123');

            // The placeholder is a 0-byte marker for an empty folder, so it must be exempt
            // from the empty-file prompt (otherwise cancelling would drop the folder).
            expect(emptyFileResolver).not.toHaveBeenCalled();

            const queueItems = Array.from(useUploadQueueStore.getState().queue.values());
            const folderItems = queueItems.filter((item) => item.type === NodeType.Folder);
            expect(folderItems.some((item) => item.name === 'EmptyFolder')).toBe(true);
        });

        it('should prompt for genuine 0-byte files', async () => {
            const emptyFileResolver = vi.fn().mockResolvedValue(EmptyFileDecision.Allow);
            uploadManager.setEmptyFileResolver(emptyFileResolver);

            const files = [createEmptyFileWithPath('empty.txt', 'empty.txt', 'text/plain')];

            await uploadManager.upload(files, 'parent-uid-123');

            expect(emptyFileResolver).toHaveBeenCalledWith(['empty.txt']);

            const queueItems = Array.from(useUploadQueueStore.getState().queue.values());
            const emptyItem = queueItems.find((item) => item.name === 'empty.txt') as FileUploadItem;
            expect(emptyItem?.allowEmptyFile).toBe(true);
        });

        it('should allow a confirmed 0-byte file nested in a folder structure', async () => {
            const emptyFileResolver = vi.fn().mockResolvedValue(EmptyFileDecision.Allow);
            uploadManager.setEmptyFileResolver(emptyFileResolver);

            const files = [
                createFileWithPath('file.txt', 'MyFolder/file.txt'),
                createEmptyFileWithPath('empty.txt', 'MyFolder/subfolder/empty.txt', 'text/plain'),
            ];

            await uploadManager.upload(files, 'parent-uid-123');

            expect(emptyFileResolver).toHaveBeenCalledWith(['empty.txt']);

            const queueItems = Array.from(useUploadQueueStore.getState().queue.values());
            const emptyItem = queueItems.find((item) => item.name === 'empty.txt') as FileUploadItem;
            // Without allowEmptyFile the executor blocks the file, so "Upload anyway"
            // would silently do nothing for files inside a folder.
            expect(emptyItem?.allowEmptyFile).toBe(true);
        });

        it('should not queue a genuine 0-byte file when the user cancels', async () => {
            const emptyFileResolver = vi.fn().mockResolvedValue(EmptyFileDecision.Cancel);
            uploadManager.setEmptyFileResolver(emptyFileResolver);

            const files = [createEmptyFileWithPath('empty.txt', 'empty.txt', 'text/plain')];

            await uploadManager.upload(files, 'parent-uid-123');

            const queueItems = Array.from(useUploadQueueStore.getState().queue.values());
            expect(queueItems).toHaveLength(0);
        });
    });

    describe('unreadable 0-byte files', () => {
        beforeEach(() => {
            vi.mocked(uploadLogError).mockClear();
        });

        it.each(['NotFoundError', 'NotReadableError', 'SecurityError'])(
            'should fail a 0-byte file whose whole read fails with %s instead of prompting for it',
            async (errorName) => {
                const emptyFileResolver = vi.fn().mockResolvedValue(EmptyFileDecision.Allow);
                uploadManager.setEmptyFileResolver(emptyFileResolver);
                const file = createUnreadableFileWithPath('gone.txt', 'gone.txt', errorName);
                await expect(file.slice(0).arrayBuffer()).resolves.toHaveProperty('byteLength', 0);

                await uploadManager.upload([file], 'parent-uid-123');

                expect(emptyFileResolver).not.toHaveBeenCalled();
                const item = getQueueItem('gone.txt');
                expect(item.status).toBe(UploadStatus.Failed);
                expect(item.error).toBeInstanceOf(FileUnreadableError);
                expect(item.allowEmptyFile).toBe(false);
            }
        );

        it('should still prompt for a 0-byte file whose read fails with another error', async () => {
            const emptyFileResolver = vi.fn().mockResolvedValue(EmptyFileDecision.Allow);
            uploadManager.setEmptyFileResolver(emptyFileResolver);

            await uploadManager.upload([createUnreadableFileWithPath('odd.txt', 'odd.txt', 'AbortError')], 'parent');

            expect(emptyFileResolver).toHaveBeenCalledWith(['odd.txt']);
            expect(getQueueItem('odd.txt').status).toBe(UploadStatus.Pending);
        });

        it('should queue the other files of the drop as usual', async () => {
            const emptyFileResolver = vi.fn().mockResolvedValue(EmptyFileDecision.Allow);
            uploadManager.setEmptyFileResolver(emptyFileResolver);

            await uploadManager.upload(
                [
                    createUnreadableFileWithPath('gone.txt', 'gone.txt'),
                    createUnreadableFileWithPath('nested-gone.txt', 'MyFolder/nested-gone.txt'),
                    createEmptyFileWithPath('empty.txt', 'MyFolder/empty.txt'),
                    createFileWithPath('file.txt', 'file.txt'),
                ],
                'parent-uid-123'
            );

            expect(emptyFileResolver).toHaveBeenCalledWith(['empty.txt']);
            expect(getQueueItem('nested-gone.txt').status).toBe(UploadStatus.Failed);
            expect(getQueueItem('nested-gone.txt').error).toBeInstanceOf(FileUnreadableError);
            expect(getQueueItem('empty.txt')).toMatchObject({ status: UploadStatus.Pending, allowEmptyFile: true });
            expect(getQueueItem('file.txt')).toMatchObject({ status: UploadStatus.Pending, allowEmptyFile: false });

            const { getController } = useUploadControllerStore.getState();
            expect(getController(getQueueItem('gone.txt').uploadId)).toBeUndefined();
            expect(getController(getQueueItem('nested-gone.txt').uploadId)).toBeUndefined();
            expect(getController(getQueueItem('file.txt').uploadId)).toBeDefined();
        });

        it('should fail an unreadable photo', async () => {
            await uploadManager.uploadPhotos([createUnreadableFileWithPath('gone.jpg', 'gone.jpg')]);

            expect(getQueueItem('gone.jpg').status).toBe(UploadStatus.Failed);
            expect(getQueueItem('gone.jpg').error).toBeInstanceOf(FileUnreadableError);
            expect(
                useUploadControllerStore.getState().getController(getQueueItem('gone.jpg').uploadId)
            ).toBeUndefined();
        });

        it('should keep an unreadable file failed on retry', async () => {
            await uploadManager.upload([createUnreadableFileWithPath('gone.txt', 'gone.txt')], 'parent-uid-123');
            const { uploadId, error } = getQueueItem('gone.txt');

            uploadManager.retryUpload(uploadId);

            expect(getQueueItem('gone.txt')).toMatchObject({ status: UploadStatus.Failed, error });
        });

        it('should log once per upload, with counts only', async () => {
            await uploadManager.upload(
                [
                    createUnreadableFileWithPath('gone1.txt', 'gone1.txt'),
                    createUnreadableFileWithPath('gone2.txt', 'gone2.txt'),
                    createEmptyFileWithPath('empty.txt', 'empty.txt'),
                ],
                'parent-uid-123'
            );

            expect(uploadLogError).toHaveBeenCalledTimes(1);
            expect(uploadLogError).toHaveBeenCalledWith(
                'Unreadable 0-byte files',
                new Error('Unreadable 0-byte files'),
                {
                    batchId: expect.any(String),
                    zeroByteFileCount: 3,
                    unreadableFileCount: 2,
                }
            );
        });

        it('should read at most 10 0-byte files at once', async () => {
            let inFlight = 0;
            let maxInFlight = 0;
            const files = Array.from({ length: 25 }, (_, index) => {
                const file = createEmptyFileWithPath(`empty${index}.txt`, `empty${index}.txt`);
                vi.spyOn(file, 'arrayBuffer').mockImplementation(async () => {
                    inFlight += 1;
                    maxInFlight = Math.max(maxInFlight, inFlight);
                    await new Promise((resolve) => setTimeout(resolve, 0));
                    inFlight -= 1;
                    return new ArrayBuffer(0);
                });
                return file;
            });

            await uploadManager.upload(files, 'parent-uid-123');

            expect(maxInFlight).toBe(10);
        });

        it('should not log when every 0-byte file is readable', async () => {
            await uploadManager.upload([createEmptyFileWithPath('empty.txt', 'empty.txt')], 'parent-uid-123');

            expect(uploadLogError).not.toHaveBeenCalled();
        });
    });

    describe('uploadPhotos', () => {
        it('should treat all files as flat even when they have folder structure', async () => {
            const files = [
                createFileWithPath('photo1.jpg', ''),
                createFileWithPath('photo2.jpg', 'MyFolder/photo2.jpg'),
                createFileWithPath('photo3.jpg', 'Vacation/2024/photo3.jpg'),
            ];

            await uploadManager.uploadPhotos(files);

            const queueState = useUploadQueueStore.getState();
            const queueItems = Array.from(queueState.queue.values());

            const folderItems = queueItems.filter((item) => item.type === NodeType.Folder);
            expect(folderItems).toHaveLength(0);

            const fileItems = queueItems.filter((item) => item.type === NodeType.Photo);
            expect(fileItems).toHaveLength(3);

            fileItems.forEach((item) => {
                expect(isPhotosUploadItem(item)).toBe(true);
                const file = item as PhotosUploadItem;
                expect(file.isForPhotos).toBe(true);
                expect(file.parentUploadId).toBeUndefined();
            });
        });

        it('should ignore folder structure and upload photos as flat files', async () => {
            const files = [
                createFileWithPath('img1.png', 'Folder1/Subfolder/img1.png'),
                createFileWithPath('img2.png', 'Folder2/img2.png'),
            ];

            await uploadManager.uploadPhotos(files);

            const queueState = useUploadQueueStore.getState();
            const queueItems = Array.from(queueState.queue.values());

            expect(queueItems).toHaveLength(2);
            expect(queueItems.every((item) => item.type === NodeType.Photo)).toBe(true);
            expect(queueItems.every((item) => isPhotosUploadItem(item))).toBe(true);
        });

        it('should queue a very large selection without overflowing the call stack', async () => {
            const files = Array.from({ length: 200_000 }, (_, index) => new File(['x'], `photo-${index}.jpg`));

            const uploadIds = await uploadManager.uploadPhotos(files);

            expect(uploadIds).toHaveLength(files.length);
        });
    });
});
