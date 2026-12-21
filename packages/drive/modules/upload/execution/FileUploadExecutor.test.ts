import { NodeType, NodeWithSameNameExistsValidationError } from '@protontech/drive-sdk';
import type { Mock, MockedFunction } from 'vitest';

import { traceError } from '@proton/shared/lib/helpers/sentry';

import { generateExtendedAttributes } from '../../extendedAttributes/extendedAttributesGenerator';
import { FakeDriveClient } from '../../testing';
import { generateThumbnail } from '../../thumbnails';
import { UploadDriveClientRegistry } from '../UploadDriveClientRegistry';
import { useUploadControllerStore } from '../store/uploadController.store';
import type { EventCallback, FileUploadTask } from '../types';
import { FileUploadExecutor } from './FileUploadExecutor';

vi.mock('../UploadDriveClientRegistry');
vi.mock('../../thumbnails');
vi.mock('../../extendedAttributes/extendedAttributesGenerator');
vi.mock('../store/uploadController.store');
vi.mock('@proton/shared/lib/helpers/sentry', () => ({
    traceError: vi.fn(),
    addSentryBreadcrumb: vi.fn(),
}));
vi.mock('../utils/createFileStream', () => ({
    createFileStream: vi.fn(() => {
        return new ReadableStream({
            start(controller) {
                controller.enqueue(new Uint8Array([1, 2, 3]));
                controller.close();
            },
        });
    }),
}));

describe('FileUploadExecutor', () => {
    let executor: FileUploadExecutor;
    let mockEventCallback: MockedFunction<EventCallback>;
    let mockUploadFromStream: Mock;
    let mockCompletion: Mock;
    let mockGetFileUploader: Mock;
    let mockGetFileRevisionUploader: Mock;
    let mockGetController: Mock;

    beforeEach(() => {
        vi.clearAllMocks();

        mockEventCallback = vi.fn();
        mockUploadFromStream = vi.fn();
        mockCompletion = vi.fn();
        mockGetFileUploader = vi.fn();
        mockGetFileRevisionUploader = vi.fn();
        mockGetController = vi.fn();

        mockGetController.mockReturnValue({
            abortController: new AbortController(),
            uploadController: null,
        });

        vi.mocked(useUploadControllerStore.getState).mockReturnValue({
            getController: mockGetController,
        } as any);

        vi.mocked(generateThumbnail).mockReturnValue({
            thumbnailsPromise: Promise.resolve({
                ok: true,
                result: {
                    thumbnails: [],
                    width: 1920,
                    height: 1080,
                },
            }),
            mimeTypePromise: Promise.resolve('image/jpeg'),
        });

        vi.mocked(generateExtendedAttributes).mockResolvedValue({
            metadata: {
                Media: {
                    Width: 1920,
                    Height: 1080,
                },
            },
        });

        mockUploadFromStream.mockResolvedValue({
            completion: mockCompletion,
        });

        mockCompletion.mockResolvedValue({
            nodeUid: 'uploaded-node-123',
        });

        mockGetFileUploader.mockResolvedValue({
            uploadFromStream: mockUploadFromStream,
        });

        mockGetFileRevisionUploader.mockResolvedValue({
            uploadFromStream: mockUploadFromStream,
        });

        vi.mocked(UploadDriveClientRegistry.getDriveClient).mockReturnValue({
            getFileUploader: mockGetFileUploader,
            getFileRevisionUploader: mockGetFileRevisionUploader,
        } as any);

        executor = new FileUploadExecutor();
        executor.setEventCallback(mockEventCallback);
    });

    const createFileTask = (overrides?: Partial<FileUploadTask>): FileUploadTask => {
        return {
            uploadId: 'task123',
            type: NodeType.File,
            name: 'test.jpg',
            parentUid: 'parent123',
            batchId: 'batch1',
            file: new File(['content'], 'test.jpg', { type: 'image/jpeg' }),
            sizeEstimate: 1000,
            ...overrides,
        };
    };

    describe('setEventCallback', () => {
        it('should set event callback', () => {
            const newExecutor = new FileUploadExecutor();
            const callback = vi.fn();

            newExecutor.setEventCallback(callback);

            expect(callback).toBeDefined();
        });
    });

    describe('execute', () => {
        it('should upload file successfully', async () => {
            const task = createFileTask();

            await executor.execute(task);

            expect(mockEventCallback).toHaveBeenCalledWith(
                expect.objectContaining({
                    type: 'file:started',
                    uploadId: 'task123',
                    isForPhotos: false,
                })
            );

            expect(mockEventCallback).toHaveBeenCalledWith(
                expect.objectContaining({
                    type: 'file:complete',
                    uploadId: 'task123',
                    nodeUid: 'uploaded-node-123',
                    isForPhotos: false,
                })
            );
        });

        it('should generate thumbnails before upload', async () => {
            const file = new File(['content'], 'test.jpg', { type: 'image/jpeg' });
            const task = createFileTask({ file });

            await executor.execute(task);

            expect(generateThumbnail).toHaveBeenCalledWith(file, 'test.jpg', file.size, { debug: false });
        });

        it('should emit progress events during upload', async () => {
            const task = createFileTask();
            let progressCallback: (uploadedBytes: number) => void = () => {};

            mockUploadFromStream.mockImplementation((_stream, _thumbnails, onProgress) => {
                progressCallback = onProgress;
                return Promise.resolve({
                    completion: mockCompletion,
                });
            });

            await executor.execute(task);

            progressCallback(500);

            expect(mockEventCallback).toHaveBeenCalledWith({
                type: 'file:progress',
                uploadId: 'task123',
                uploadedBytes: 500,
                isForPhotos: false,
            });
        });

        it('uses the queued client even if the registry has another session', async () => {
            const drive = new FakeDriveClient();
            const getUploader = vi.fn().mockResolvedValue({ uploadFromStream: mockUploadFromStream });
            drive.getFileUploader = getUploader;
            await executor.execute({ ...createFileTask(), drive });
            expect(getUploader).toHaveBeenCalledOnce();
            expect(mockGetFileUploader).not.toHaveBeenCalled();
        });

        it('should use getFileUploader for new file upload', async () => {
            const task = createFileTask();

            await executor.execute(task);

            const calls = mockGetFileUploader.mock.calls[0];
            expect(calls[0]).toBe('parent123');
            expect(calls[1]).toBe('test.jpg');
            expect(calls[2]).toMatchObject({
                mediaType: 'image/jpeg',
                expectedSize: task.file.size,
            });
            expect(calls[3]).toBeInstanceOf(AbortSignal);
        });

        it('should use getFileRevisionUploader for existing file', async () => {
            const task = createFileTask({ existingNodeUid: 'existing-node-123' });

            await executor.execute(task);

            const calls = mockGetFileRevisionUploader.mock.calls[0];
            expect(calls[0]).toBe('existing-node-123');
            expect(calls[1]).toMatchObject({
                mediaType: 'image/jpeg',
                expectedSize: task.file.size,
            });
            expect(calls[2]).toBeInstanceOf(AbortSignal);
        });

        it('should use getFileUploader for unfinished upload', async () => {
            const task = createFileTask({ existingNodeUid: 'existing-node-123', isUnfinishedUpload: true });

            await executor.execute(task);

            const calls = mockGetFileUploader.mock.calls[0];
            expect(calls[0]).toBe('parent123');
            expect(calls[1]).toBe('test.jpg');
            expect(calls[2]).toMatchObject({
                mediaType: 'image/jpeg',
                expectedSize: task.file.size,
                overrideExistingDraftByOtherClient: true,
            });
            expect(calls[3]).toBeInstanceOf(AbortSignal);
        });

        it('should include media metadata when available', async () => {
            vi.mocked(generateThumbnail).mockReturnValue({
                thumbnailsPromise: Promise.resolve({
                    ok: true,
                    result: {
                        thumbnails: [],
                        width: 1920,
                        height: 1080,
                        duration: 120,
                    },
                }),
                mimeTypePromise: Promise.resolve('video/mp4'),
            });

            vi.mocked(generateExtendedAttributes).mockResolvedValue({
                metadata: {
                    Media: {
                        Width: 1920,
                        Height: 1080,
                        Duration: 120,
                    },
                },
            });

            const task = createFileTask();

            await executor.execute(task);

            expect(generateExtendedAttributes).toHaveBeenCalledWith(task.file, 'video/mp4', {
                width: 1920,
                height: 1080,
                duration: 120,
            });

            const metadataArg = mockGetFileUploader.mock.calls[0][2];
            expect(metadataArg.additionalMetadata).toEqual({
                Media: {
                    Width: 1920,
                    Height: 1080,
                    Duration: 120,
                },
            });
        });

        it('should extract EXIF info and pass to metadata helper', async () => {
            vi.mocked(generateExtendedAttributes).mockResolvedValue({
                metadata: {
                    Media: {
                        Width: 1920,
                        Height: 1080,
                    },
                    Location: {
                        Latitude: 48.8566,
                        Longitude: 2.3522,
                    },
                    Camera: {
                        Device: 'iPhone 12',
                    },
                },
            });

            const file = new File(['content'], 'test.jpg', { type: 'image/jpeg' });
            const task = createFileTask({ file });

            await executor.execute(task);

            expect(generateExtendedAttributes).toHaveBeenCalledWith(file, 'image/jpeg', {
                width: 1920,
                height: 1080,
            });

            const metadataArg = mockGetFileUploader.mock.calls[0][2];
            expect(metadataArg.additionalMetadata.Location).toEqual({
                Latitude: 48.8566,
                Longitude: 2.3522,
            });
            expect(metadataArg.additionalMetadata.Camera).toEqual({
                Device: 'iPhone 12',
            });
        });

        it('should trace error and continue upload with undefined additionalMetadata when generateExtendedAttributes throws', async () => {
            const exifError = new Error('EXIF parsing failed');
            vi.mocked(generateExtendedAttributes).mockRejectedValue(exifError);

            const task = createFileTask();

            await executor.execute(task);

            expect(traceError).toHaveBeenCalledWith(exifError, {
                level: 'debug',
                tags: { component: 'generateExtendedAttributes' },
            });
            const metadataArg = mockGetFileUploader.mock.calls[0][2];
            expect(metadataArg.additionalMetadata).toBeUndefined();
            expect(metadataArg.mediaType).toBe('image/jpeg');
            expect(metadataArg.expectedSize).toBe(task.file.size);
            expect(mockEventCallback).toHaveBeenCalledWith(
                expect.objectContaining({
                    type: 'file:complete',
                    uploadId: 'task123',
                })
            );
        });

        it('should handle thumbnail generation failure gracefully', async () => {
            vi.mocked(generateThumbnail).mockReturnValue({
                thumbnailsPromise: Promise.resolve({
                    ok: false,
                    error: new Error(),
                }),
                mimeTypePromise: Promise.resolve('image/jpeg'),
            });

            const task = createFileTask();

            await executor.execute(task);

            const uploadArgs = mockUploadFromStream.mock.calls[0];
            expect(uploadArgs[0]).toBeInstanceOf(ReadableStream);
            expect(uploadArgs[1]).toEqual([]);
            expect(typeof uploadArgs[2]).toBe('function');
        });

        it('should emit conflict event when conflict occurs', async () => {
            const task = createFileTask();
            const conflictError = Object.create(NodeWithSameNameExistsValidationError.prototype);
            conflictError.existingNodeUid = 'node123';
            conflictError.isUnfinishedUpload = false;

            mockUploadFromStream.mockRejectedValue(conflictError);

            await executor.execute(task);

            expect(mockEventCallback).toHaveBeenCalledWith({
                type: 'file:conflict',
                uploadId: 'task123',
                error: conflictError,
                isForPhotos: false,
            });
        });

        it('should emit file:empty event for a 0-byte file without attempting upload', async () => {
            const task = createFileTask({ file: new File([], 'empty.txt', { type: 'text/plain' }) });

            await executor.execute(task);

            expect(mockEventCallback).toHaveBeenCalledWith({
                type: 'file:empty',
                uploadId: 'task123',
                isForPhotos: false,
            });
            expect(generateThumbnail).not.toHaveBeenCalled();
            expect(mockUploadFromStream).not.toHaveBeenCalled();
        });

        it('should emit file:complete with isEmpty:true for a 0-byte file when allowEmptyFile is true', async () => {
            const task = createFileTask({
                file: new File([], 'empty.txt', { type: 'text/plain' }),
                allowEmptyFile: true,
            });

            await executor.execute(task);

            expect(mockUploadFromStream).toHaveBeenCalled();
            expect(mockEventCallback).toHaveBeenCalledWith(
                expect.objectContaining({
                    type: 'file:complete',
                    uploadId: 'task123',
                    isEmpty: true,
                })
            );
        });

        it('should emit error event when upload fails', async () => {
            const task = createFileTask();
            const uploadError = new Error('Upload failed');

            mockUploadFromStream.mockRejectedValue(uploadError);

            await executor.execute(task);

            expect(mockEventCallback).toHaveBeenCalledWith({
                type: 'file:error',
                uploadId: 'task123',
                error: uploadError,
                isForPhotos: false,
            });
        });

        it('should emit error event with default message for non-Error exceptions', async () => {
            const task = createFileTask();

            mockUploadFromStream.mockRejectedValue('string error');

            await executor.execute(task);

            expect(mockEventCallback).toHaveBeenCalledWith(
                expect.objectContaining({
                    type: 'file:error',
                    uploadId: 'task123',
                    error: expect.any(Error),
                    isForPhotos: false,
                })
            );
        });

        it('should use file modification time for metadata', async () => {
            const file = new File(['content'], 'test.jpg', { type: 'image/jpeg', lastModified: 1234567890 });
            const task = createFileTask({ file });

            await executor.execute(task);

            const metadataArg = mockGetFileUploader.mock.calls[0][2];
            expect(metadataArg.modificationTime).toEqual(new Date(1234567890));
        });

        it('should pass thumbnails to upload', async () => {
            const mockThumbnails = [{ type: 1, thumbnail: new Uint8Array() }];
            vi.mocked(generateThumbnail).mockReturnValue({
                thumbnailsPromise: Promise.resolve({
                    ok: true,
                    result: {
                        thumbnails: mockThumbnails,
                    },
                }),
                mimeTypePromise: Promise.resolve('image/jpeg'),
            });

            const task = createFileTask();

            await executor.execute(task);

            const uploadArgs = mockUploadFromStream.mock.calls[0];
            expect(uploadArgs[0]).toBeInstanceOf(ReadableStream);
            expect(uploadArgs[1]).toEqual(mockThumbnails);
            expect(typeof uploadArgs[2]).toBe('function');
        });
    });
});
