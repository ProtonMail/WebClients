import { NodeType, type ProtonDriveClient } from '@protontech/drive-sdk';
import type { ProtonDrivePublicLinkClient } from '@protontech/drive-sdk/dist/protonDrivePublicLinkClient';

import generateUID from '@proton/utils/generateUID';

import { UploadDriveClientRegistry } from './UploadDriveClientRegistry';
import { UploadOrchestrator } from './orchestration/UploadOrchestrator';
import { useUploadControllerStore } from './store/uploadController.store';
import { type UploadItemInput, useUploadQueueStore } from './store/uploadQueue.store';
import type { FileUploadClient, FileUploadItem, UploadConflictType, UploadEventSubscriberCallback } from './types';
import { EmptyFileDecision, type UploadConflictStrategy, UploadStatus } from './types';
import { type FolderNode, buildFolderStructure } from './utils/buildFolderStructure';
import { FileUnreadableError, findUnreadableFiles } from './utils/findUnreadableFiles';
import { hasFolderStructure } from './utils/hasFolderStructure';
import { isEmptyFolderPlaceholder } from './utils/isEmptyFolderPlaceholder';
import { isDataTransferList, processDroppedItems } from './utils/processDroppedItems';
import { uploadLogDebug, uploadLogError } from './utils/uploadLogger';

type FileQueueEntry = { uploadId: string; abortController: AbortController };

type RootFolderSummary = { folderCount: number; fileCount: number; maxDepth: number };

type FileItemState = Pick<FileUploadItem, 'status' | 'error' | 'allowEmptyFile'>;

/**
 * Public API - thin wrapper around orchestrator
 * NO business logic here
 */
export class UploadManager {
    private orchestrator = new UploadOrchestrator();
    private activeContexts = new Set<string>();
    private contextUnsubscribers = new Map<string, () => void>();
    // A resolver to capture the user decision about uploading "zero bytes" files:
    // Either skip them (and upload other non-zero files), upload anyway or cancel the whole upload operation.
    private emptyFileResolver: ((fileNames: string[]) => Promise<EmptyFileDecision>) | undefined;

    /**
     *
     * @deprecated: This is temporary solution to be able to initiate custon client on public page
     * TODO: Implement client per upload.
     * The idea will be to keep the registry but storing client with unique id per upload batch
     * That way we will be able to retrieve the right client during the upload.
     */
    setDriveClient(driveClientInstance: ProtonDriveClient | ProtonDrivePublicLinkClient) {
        UploadDriveClientRegistry.setDriveClient(driveClientInstance);
    }

    /**
     * Set the conflict resolver callback. Can only be set once per app.
     */
    setConflictResolver(
        callback: (
            name: string,
            nodeType: NodeType,
            conflictType: UploadConflictType
        ) => Promise<{ strategy: UploadConflictStrategy; applyToAll: boolean }>
    ): void {
        this.orchestrator.setConflictResolver(callback);
    }

    removeConflictResolver(): void {
        this.orchestrator.removeConflictResolver();
    }

    setEmptyFileResolver(callback: (fileNames: string[]) => Promise<EmptyFileDecision>): void {
        this.emptyFileResolver = callback;
    }

    removeEmptyFileResolver(): void {
        this.emptyFileResolver = undefined;
    }

    /**
     * Subscribe to upload events with a specific context.
     * Supports multiple subscriptions from different contexts.
     *
     * @param context - Unique identifier for the subscription context
     * @param callback - Async function called for each upload event
     *
     * @example
     * uploadManager.subscribeToEvents('transfer-manager', async (event) => {
     *   if (event.type === 'file:complete') {
     *     console.log('Upload complete:', event.nodeUid);
     *   }
     * });
     */
    subscribeToEvents(context: string, callback: UploadEventSubscriberCallback): void {
        if (this.activeContexts.has(context)) {
            return;
        }

        const unsubscribe = this.orchestrator.subscribeToEvents(context, callback);
        this.contextUnsubscribers.set(context, unsubscribe);
        this.activeContexts.add(context);
    }

    /**
     * Unsubscribe from upload events for a specific context.
     *
     * @param context - Unique identifier for the subscription context to remove
     *
     * @example
     * uploadManager.unsubscribeFromEvents('transfer-manager');
     */
    unsubscribeFromEvents(context: string): void {
        const unsubscribe = this.contextUnsubscribers.get(context);
        if (unsubscribe) {
            unsubscribe();
            this.contextUnsubscribers.delete(context);
            this.activeContexts.delete(context);
        }
    }

    /**
     * Check if there are any active subscriptions
     */
    hasSubscriptions(): boolean {
        return this.orchestrator.hasSubscriptions();
    }

    /**
     * Upload files or folders to a parent node in Drive.
     * Automatically detects and preserves folder structures from webkitRelativePath.
     *
     * @param files - Files from file input (File[] | FileList) or drag & drop (DataTransfer)
     * @param parentUid - Parent node UID where files will be uploaded
     * @param fallbackFileList - Optional FileList for browser compatibility with drag & drop
     *
     * @example
     * // From file input
     * await uploadManager.upload(fileInput.files, parentNodeUid);
     *
     * @example
     * // From drag & drop
     * const handleDrop = async (e: React.DragEvent) => {
     *   e.preventDefault();
     *   await uploadManager.upload(e.dataTransfer,parentNodeUid );
     * };
     */
    async upload(
        filesOrDataTransfer: File[] | FileList | DataTransfer,
        parentUid: string,
        drive?: FileUploadClient
    ): Promise<void> {
        await this.processUpload(filesOrDataTransfer, parentUid, false, drive);
    }

    /**
     * Upload photos (no parent node required).
     * Photos uploads are always flat - folder structures are ignored.
     *
     * @param files - Files from file input (File[] | FileList) or drag & drop (DataTransferItemList)
     * @param fallbackFileList - Optional FileList for browser compatibility with drag & drop
     *
     * @example
     * // From file input
     * await uploadManager.uploadPhotos(fileInput.files);
     *
     * @example
     * // From drag & drop
     * const handleDrop = async (e: React.DragEvent) => {
     *   e.preventDefault();
     *   await uploadManager.uploadPhotos(e.dataTransfer);
     * };
     */
    // TODO: returning list of uploadIds is a temporary way to follow upload lifecycle in clients
    // We need to think of an optimal way of handling that
    async uploadPhotos(filesOrDataTransfer: File[] | FileList | DataTransfer): Promise<string[]> {
        return this.processUpload(filesOrDataTransfer, undefined, true);
    }

    private async processUpload(
        filesOrDataTransfer: File[] | FileList | DataTransfer,
        parentUid: string | undefined,
        isForPhotos: boolean,
        drive?: FileUploadClient
    ): Promise<string[]> {
        const batchId = generateUID();
        const isDragAndDrop = isDataTransferList(filesOrDataTransfer);

        uploadLogDebug('Upload requested', { batchId, isDragAndDrop, isForPhotos });

        const filesArray = isDragAndDrop
            ? await processDroppedItems(filesOrDataTransfer, { skipEmptyFolders: isForPhotos, batchId })
            : Array.from(filesOrDataTransfer);

        uploadLogDebug('Upload input resolved', { batchId, fileCount: filesArray.length });

        const isZeroByteFile = (f: File) => f.size === 0 && !isEmptyFolderPlaceholder(f);
        const zeroByteFiles = filesArray.filter(isZeroByteFile);
        const unreadableFiles = await findUnreadableFiles(zeroByteFiles);
        if (unreadableFiles.size > 0) {
            // A fixed error, so Sentry groups every drop under one issue (the counts go in the message).
            uploadLogError('Unreadable 0-byte files', new Error('Unreadable 0-byte files'), {
                batchId,
                zeroByteFileCount: zeroByteFiles.length,
                unreadableFileCount: unreadableFiles.size,
            });
        }

        const isEmptyFile = (f: File) => isZeroByteFile(f) && !unreadableFiles.has(f);
        const emptyFiles = filesArray.filter(isEmptyFile);
        const confirmedEmptyFiles = new Set<File>();
        if (emptyFiles.length > 0 && this.emptyFileResolver) {
            const result = await this.emptyFileResolver(emptyFiles.map((f) => f.name));
            uploadLogDebug('Empty file decision', { batchId, emptyFileCount: emptyFiles.length, decision: result });
            if (result === EmptyFileDecision.Cancel) {
                return [];
            }
            if (result === EmptyFileDecision.Allow) {
                emptyFiles.forEach((f) => confirmedEmptyFiles.add(f));
            }
        }
        const filteredFilesArray = filesArray.filter((f) => {
            if (isEmptyFile(f) && this.emptyFileResolver) {
                return confirmedEmptyFiles.has(f);
            }
            return true;
        });
        const getFileItemState = (file: File): FileItemState =>
            unreadableFiles.has(file)
                ? { status: UploadStatus.Failed, error: new FileUnreadableError(), allowEmptyFile: false }
                : { status: UploadStatus.Pending, allowEmptyFile: confirmedEmptyFiles.has(file) };

        const hasStructure = hasFolderStructure(filteredFilesArray);
        let queuedUploadIds: string[] = [];
        const rootFolderSummaries: RootFolderSummary[] = [];
        const ignoredFiles: Record<string, number> = {};
        if (isForPhotos) {
            queuedUploadIds = queuedUploadIds.concat(
                this.queueFiles(
                    filteredFilesArray,
                    (file, uploadId) => ({
                        type: NodeType.Photo,
                        uploadId,
                        file,
                        name: file.name,
                        uploadedBytes: 0,
                        clearTextExpectedSize: file.size,
                        batchId,
                        isForPhotos,
                        ...getFileItemState(file),
                    }),
                    true
                )
            );
        } else {
            if (!parentUid) {
                // Should never happen
                throw new Error('parentUid is mandatory for non-photos upload, you probably called wrong endpoint');
            }

            const makeFileItem = (file: File, uploadId: string): UploadItemInput => ({
                type: NodeType.File,
                drive,
                uploadId,
                file,
                parentUid,
                name: file.name,
                uploadedBytes: 0,
                clearTextExpectedSize: file.size,
                batchId,
                ...getFileItemState(file),
            });

            if (!hasStructure) {
                queuedUploadIds = queuedUploadIds.concat(this.queueFiles(filteredFilesArray, makeFileItem, false));
            } else {
                const { filesWithStructure, standaloneFiles } = this.separateFilesAndFolders(filteredFilesArray);

                queuedUploadIds = queuedUploadIds.concat(this.queueFiles(standaloneFiles, makeFileItem, false));

                const rootFolders = this.groupFilesByRootFolder(filesWithStructure);
                for (const rootFiles of rootFolders.values()) {
                    const structure = buildFolderStructure(rootFiles);
                    for (const [reason, count] of Object.entries(structure.ignoredFiles)) {
                        ignoredFiles[reason] = (ignoredFiles[reason] ?? 0) + count;
                    }
                    rootFolderSummaries.push(
                        this.addFolderStructureToQueue(structure.root, parentUid, batchId, getFileItemState, drive)
                    );
                }
            }
        }

        const folderFileCount = rootFolderSummaries.reduce((count, summary) => count + summary.fileCount, 0);
        uploadLogDebug('Upload queued', {
            batchId,
            hasStructure,
            flatFileCount: queuedUploadIds.length,
            folderFileCount,
            ignoredFiles,
            // Total that came in but never reached the queue. Anything above what ignoredFiles
            // accounts for went missing for a reason we do not report yet.
            unqueuedFileCount: filteredFilesArray.length - queuedUploadIds.length - folderFileCount,
            emptyFileSkippedCount: filesArray.length - filteredFilesArray.length,
            rootFolders: rootFolderSummaries,
        });

        void this.orchestrator.start();
        return queuedUploadIds;
    }

    /**
     * Builds queue items and abort controllers for a flat list of files, then
     * commits them to the queue in a single batched update.
     */
    private queueFiles(
        files: File[],
        makeItem: (file: File, uploadId: string) => UploadItemInput,
        isForPhotos: boolean
    ): string[] {
        const items: UploadItemInput[] = [];
        const fileQueue: FileQueueEntry[] = [];

        for (const file of files) {
            const uploadId = generateUID();
            items.push(makeItem(file, uploadId));
            fileQueue.push({ uploadId, abortController: new AbortController() });
        }

        this.commitFileQueue(items, fileQueue, isForPhotos);
        return fileQueue.map((entry) => entry.uploadId);
    }

    /**
     * Cancel one or many uploads in a single store update.
     */
    cancel(uploadIds: string[]): void {
        this.orchestrator.cancel(uploadIds);
    }

    retryUpload(uploadId: string): void {
        const queueStore = useUploadQueueStore.getState();
        const item = queueStore.getItem(uploadId);

        // The browser keeps failing the same File: only a new drop or the Upload button recovers it.
        if (!item || item.error instanceof FileUnreadableError) {
            return;
        }

        const abortController = new AbortController();
        useUploadControllerStore.getState().setAbortControllers(new Map([[uploadId, abortController]]));
        this.orchestrator.emitFileQueued(uploadId, item.type === NodeType.Photo);

        queueStore.updateQueueItems(uploadId, {
            status: UploadStatus.Pending,
            error: undefined,
            uploadedBytes: item.type === NodeType.File || item.type === NodeType.Photo ? 0 : undefined,
        });

        void this.orchestrator.start();
    }

    async resolveConflict(uploadId: string, strategy: UploadConflictStrategy, applyToAll: boolean = false) {
        const queueStore = useUploadQueueStore.getState();
        const itemOfTheResolution = queueStore.getItem(uploadId);
        if (!itemOfTheResolution) {
            return;
        }
        if (applyToAll) {
            const uploadIds = Array.from(queueStore.queue.values())
                .filter(
                    (queueItem) =>
                        queueItem.status === UploadStatus.ConflictFound &&
                        !queueItem.resolvedStrategy &&
                        queueItem.batchId === itemOfTheResolution.batchId
                )
                .map((queueItem) => queueItem.uploadId);

            await this.orchestrator.chooseConflictStrategy(uploadIds, strategy);
        } else {
            await this.orchestrator.chooseConflictStrategy(uploadId, strategy);
        }
        await this.orchestrator.start();
    }

    clearUploadQueue(): void {
        this.orchestrator.stop();
        this.orchestrator.reset();

        const queueStore = useUploadQueueStore.getState();
        const controllerStore = useUploadControllerStore.getState();

        controllerStore.clearAllControllers();
        queueStore.clearQueue();
    }

    private separateFilesAndFolders(files: File[]): {
        filesWithStructure: File[];
        standaloneFiles: File[];
    } {
        const filesWithStructure: File[] = [];
        const standaloneFiles: File[] = [];

        for (const file of files) {
            const relativePath = file.webkitRelativePath || '';
            const pathSegments = relativePath.split('/').filter((path) => path.length > 0);

            if (pathSegments.length > 1) {
                filesWithStructure.push(file);
            } else {
                standaloneFiles.push(file);
            }
        }

        return { filesWithStructure, standaloneFiles };
    }

    private groupFilesByRootFolder(files: File[]): Map<string, File[]> {
        const rootFolders = new Map<string, File[]>();

        for (const file of files) {
            const relativePath = file.webkitRelativePath || '';
            const rootName = relativePath.split('/')[0];

            if (!rootFolders.has(rootName)) {
                rootFolders.set(rootName, []);
            }
            rootFolders.get(rootName)?.push(file);
        }

        return rootFolders;
    }

    /**
     * Add folder structure to queue
     * Creates root folder and recursively adds subfolders and files
     * Returns the shape of what was queued, for logging purposes
     */
    private addFolderStructureToQueue(
        structure: FolderNode,
        parentUid: string,
        batchId: string,
        getFileItemState: (file: File) => FileItemState,
        drive?: FileUploadClient
    ): RootFolderSummary {
        const folderMap = new Map<string, string>();
        const items: UploadItemInput[] = [];
        const fileQueue: FileQueueEntry[] = [];

        const rootFolderId = generateUID();
        items.push({
            type: NodeType.Folder,
            uploadId: rootFolderId,
            name: structure.name,
            parentUid,
            status: UploadStatus.Pending,
            batchId,
        });

        folderMap.set('', rootFolderId);

        this.flattenFolderStructure(
            structure,
            parentUid,
            rootFolderId,
            '',
            batchId,
            folderMap,
            items,
            fileQueue,
            getFileItemState
        );

        for (const item of items) {
            item.drive = drive;
        }
        this.commitFileQueue(items, fileQueue, false);

        let maxDepth = 0;
        for (const folderPath of folderMap.keys()) {
            maxDepth = Math.max(maxDepth, folderPath ? folderPath.split('/').length + 1 : 1);
        }

        return { folderCount: folderMap.size, fileCount: fileQueue.length, maxDepth };
    }

    /**
     * Inserts queued folders/files into the queue store and registers their abort
     * controllers, each in a single batched update, then emits one file:queued
     * event per file. Batching avoids a full store copy per item when queuing many
     * files at once (e.g. a large folder upload).
     */
    private commitFileQueue(items: UploadItemInput[], fileQueue: FileQueueEntry[], isForPhotos: boolean): void {
        useUploadQueueStore.getState().addItems(items);
        // An item queued as failed never runs, so nothing would ever remove its controller.
        const failedIds = new Set(
            items.filter((item) => item.status === UploadStatus.Failed).map((item) => item.uploadId)
        );
        useUploadControllerStore
            .getState()
            .setAbortControllers(
                new Map(
                    fileQueue
                        .filter(({ uploadId }) => !failedIds.has(uploadId))
                        .map(({ uploadId, abortController }) => [uploadId, abortController])
                )
            );

        for (const { uploadId } of fileQueue) {
            this.orchestrator.emitFileQueued(uploadId, isForPhotos);
        }
    }

    /**
     * Recursively flatten folder tree into queue items
     * Maintains folder path -> uploadId mapping for parent references
     */
    private flattenFolderStructure(
        node: FolderNode,
        parentUid: string,
        parentUploadId: string | undefined,
        currentPath: string,
        batchId: string,
        folderMap: Map<string, string>,
        items: UploadItemInput[],
        fileQueue: FileQueueEntry[],
        getFileItemState: (file: File) => FileItemState
    ): void {
        for (const [folderName, subfolder] of node.subfolders) {
            const folderPath = currentPath ? `${currentPath}/${folderName}` : folderName;
            const uploadId = generateUID();

            items.push({
                type: NodeType.Folder,
                uploadId,
                name: folderName,
                parentUid,
                parentUploadId,
                status: UploadStatus.Pending,
                batchId,
            });

            folderMap.set(folderPath, uploadId);

            this.flattenFolderStructure(
                subfolder,
                parentUid,
                uploadId,
                folderPath,
                batchId,
                folderMap,
                items,
                fileQueue,
                getFileItemState
            );
        }

        for (const file of node.files) {
            const abortController = new AbortController();
            const uploadId = generateUID();
            items.push({
                type: NodeType.File,
                uploadId,
                file,
                parentUid,
                parentUploadId,
                name: file.name,
                uploadedBytes: 0,
                clearTextExpectedSize: file.size,
                batchId,
                ...getFileItemState(file),
            });
            fileQueue.push({ uploadId, abortController });
        }
    }
}
