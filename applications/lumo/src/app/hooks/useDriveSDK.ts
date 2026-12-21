import { useCallback, useEffect, useState } from 'react';

import { c } from 'ttag';

import { useUser } from '@proton/account/user/hooks';
import { generateThumbnail } from '@proton/drive/public/thumbnails';
import { NodeType, getDrive, useDrive } from '@proton/drive/sdk';
import { isPaid } from '@proton/shared/lib/user/helpers';

import config from '../config';
import { useIsGuest } from '../providers/IsGuestProvider';
import { getNodeEntity } from '../util/driveSdk';

let hasInitialized = false;

export interface DriveNode {
    nodeUid: string;
    name: string;
    type: NodeType;
    size?: number;
    mediaType?: string;
    modifiedTime?: Date;
    revisionUid?: string;
    parentUid?: string;
    treeEventScopeId?: string;
    isSharedWithMe?: boolean;
    sharedBy?: string;
}

export interface DriveSDKState {
    isLoading: boolean;
    error: string | null;
    currentFolder: DriveNode | null;
    folderContents: DriveNode[];
    breadcrumbs: DriveNode[];
    downloadProgress: { [nodeId: string]: number };
    lastRefreshTime: number;
}

export interface DriveEvent {
    eventId: string;
    treeEventScopeId: string;
    type?: string;
    action?: string;
    nodeUid?: string;
    parentNodeUid?: string;
    name?: string;
    nodeType?: string;
    isTrashed?: boolean;
    isShared?: boolean;
}

export interface EventSubscription {
    dispose: () => void;
}

interface DownloadFileOptions {
    /**
     * Stops the download with a `DriveFileTooLargeError` once more bytes than this arrive. The file's claimed size is
     * set by the uploader and can be wrong, so only the downloaded bytes enforce a limit.
     */
    maxBytes?: number;
    /** Aborts the download. The returned promise then rejects, and nothing is reported. */
    signal?: AbortSignal;
}

export class DriveFileTooLargeError extends Error {
    constructor() {
        super('Drive file is larger than the allowed size');
        this.name = 'DriveFileTooLargeError';
    }
}

export interface DriveSDKMethods {
    browseFolderChildren: (folderUid?: string, forceRefresh?: boolean) => Promise<DriveNode[]>;
    getNode: (nodeUid: string) => Promise<DriveNode>;
    downloadFile: (
        nodeUid: string,
        onProgress?: (progress: number) => void,
        options?: DownloadFileOptions
    ) => Promise<ArrayBuffer>;
    uploadFile: (folderUid: string, file: File, onProgress?: (progress: number) => void) => Promise<string>;
    createFolder: (parentFolderUid: string, folderName: string) => Promise<string>;
    navigateToFolder: (folderUid: string) => void;
    navigateUp: () => void;
    getRootFolder: () => Promise<DriveNode>;
    iterateSharedWithMe: (abortSignal?: AbortSignal) => Promise<DriveNode[]>;
    subscribeToDriveEvents: (callback: (event: DriveEvent) => Promise<void>) => Promise<EventSubscription>;
    subscribeToTreeEvents: (
        treeEventScopeId: string,
        callback: (event: DriveEvent) => Promise<void>
    ) => Promise<EventSubscription>;
}

export function useDriveSDK(): DriveSDKState & DriveSDKMethods & { isInitialized: boolean } {
    const {
        drive,
        init: initDrive,
        internal: { clearCache },
    } = useDrive();
    const [user] = useUser();
    const isGuest = useIsGuest();
    const [state, setState] = useState<DriveSDKState>({
        isLoading: false,
        error: null,
        currentFolder: null,
        folderContents: [],
        breadcrumbs: [],
        downloadProgress: {},
        lastRefreshTime: Date.now(),
    });

    // "A volume is already active" means the SDK tried to create a volume but one exists already.
    // Retrying resolves this since the SDK's internal state is correct after the failed attempt.
    const isVolumeAlreadyActiveError = (error: unknown): boolean => {
        if (!error || typeof error !== 'object') {
            return false;
        }
        const message = (error as Error).message || '';
        return message.includes('A volume is already active');
    };

    const getRootFolder = useCallback(async (): Promise<DriveNode> => {
        if (!drive) {
            throw new Error('DRIVE_NOT_INITIALIZED');
        }
        const fetchRootFolder = async () => {
            const rootFolderResponse = await drive.getMyFilesRootFolder();
            const { node: rootFolderNode } = getNodeEntity(rootFolderResponse);
            return {
                nodeUid: rootFolderNode.uid,
                name: c('Title').t`My Files`,
                type: NodeType.Folder,
                parentUid: undefined,
            };
        };
        try {
            return await fetchRootFolder();
        } catch (error) {
            if (isVolumeAlreadyActiveError(error)) {
                // Volume already exists on the server — retry once now that SDK state is updated
                return fetchRootFolder();
            }

            console.error('Failed to get root folder:', error);

            // Check if this is the "Unprocessable Content" error that occurs when Drive hasn't been initialized
            if (error && typeof error === 'object' && 'message' in error) {
                const errorMessage = (error as Error).message || '';
                const errorName = (error as Error).name || '';

                // Check for StatusCodeError with Unprocessable Content (422)
                if (
                    errorName === 'StatusCodeError' ||
                    errorMessage.includes('Unprocessable Content') ||
                    (error as { status?: number }).status === 422
                ) {
                    throw new Error('DRIVE_NOT_INITIALIZED');
                }
            }

            throw error;
        }
    }, [drive]);

    const browseFolderChildren = useCallback(
        async (folderUid?: string, forceRefresh?: boolean): Promise<DriveNode[]> => {
            // Prevent Drive API calls for guest users
            if (isGuest) {
                throw new Error('Drive is not available for guest users');
            }

            if (!drive) {
                throw new Error('DRIVE_NOT_INITIALIZED');
            }

            try {
                setState((prev) => ({ ...prev, isLoading: true, error: null }));

                // Clear cache if force refresh is requested to get fresh data from server
                if (forceRefresh && clearCache) {
                    console.log('[DriveSDK] Force refresh - clearing cache');
                    await clearCache();
                }

                const children: DriveNode[] = [];
                let targetFolderUid = folderUid;

                if (!targetFolderUid) {
                    let maybeRootFolderNode;
                    try {
                        maybeRootFolderNode = await drive.getMyFilesRootFolder();
                    } catch (rootError) {
                        if (isVolumeAlreadyActiveError(rootError)) {
                            maybeRootFolderNode = await drive.getMyFilesRootFolder();
                        } else {
                            throw rootError;
                        }
                    }
                    const { node: rootFolderNode } = getNodeEntity(maybeRootFolderNode);
                    targetFolderUid = rootFolderNode.uid;
                }

                // Create a new AbortController for each request
                const abortController = new AbortController();

                // Use the drive.iterateFolderChildren method
                for await (const maybeNode of drive.iterateFolderChildren(
                    targetFolderUid,
                    undefined,
                    abortController.signal
                )) {
                    const { node } = getNodeEntity(maybeNode);

                    children.push({
                        nodeUid: node.uid,
                        name: node.name,
                        type: node.type,
                        size: node.activeRevision?.storageSize || node.totalStorageSize,
                        mediaType: node.mediaType,
                        modifiedTime: node.activeRevision?.claimedModificationTime || node.creationTime,
                        revisionUid: node.activeRevision?.uid,
                        parentUid: node.parentUid,
                        treeEventScopeId: node.treeEventScopeId,
                    });
                }

                const currentFolder: DriveNode = {
                    nodeUid: targetFolderUid,
                    name: folderUid ? c('Title').t`Folder` : c('Title').t`My Files`,
                    type: NodeType.Folder,
                    parentUid: undefined,
                };

                setState((prev) => ({
                    ...prev,
                    currentFolder,
                    folderContents: children,
                    isLoading: false,
                    lastRefreshTime: forceRefresh ? Date.now() : prev.lastRefreshTime,
                }));

                return children;
            } catch (error) {
                console.error('Failed to browse folder children:', error);

                let errorMessage = 'Failed to browse folder';

                // Check if this is the "Unprocessable Content" error that occurs when Drive hasn't been initialized
                if (error && typeof error === 'object' && 'message' in error) {
                    const errorMsg = (error as Error).message || '';
                    const errorName = (error as Error).name || '';

                    // Check for StatusCodeError with Unprocessable Content (422)
                    if (
                        errorName === 'StatusCodeError' ||
                        errorMsg.includes('Unprocessable Content') ||
                        (error as { status?: number }).status === 422
                    ) {
                        errorMessage = 'DRIVE_NOT_INITIALIZED';
                    }
                }

                setState((prev) => ({
                    ...prev,
                    isLoading: false,
                    error: errorMessage,
                }));
                throw error;
            }
        },
        [drive, isGuest, clearCache]
    );

    const getNode = useCallback(
        async (nodeUid: string): Promise<DriveNode> => {
            if (isGuest) {
                throw new Error('Drive is not available for guest users');
            }

            if (!drive) {
                throw new Error('DRIVE_NOT_INITIALIZED');
            }

            const { node } = getNodeEntity(await drive.getNode(nodeUid));
            return {
                nodeUid: node.uid,
                name: node.name,
                type: node.type,
                size: node.activeRevision?.storageSize || node.totalStorageSize,
                mediaType: node.mediaType,
                modifiedTime: node.activeRevision?.claimedModificationTime || node.creationTime,
                parentUid: node.parentUid,
                treeEventScopeId: node.treeEventScopeId,
            };
        },
        [drive, isGuest]
    );

    const downloadFile = useCallback(
        async (
            nodeUid: string,
            onProgress?: (progress: number) => void,
            { maxBytes, signal }: DownloadFileOptions = {}
        ): Promise<ArrayBuffer> => {
            // Prevent Drive API calls for guest users
            if (isGuest) {
                throw new Error('Drive is not available for guest users');
            }

            // The client another instance of this hook started may be newer than this render's: read it when called.
            const client = drive ?? getDrive();
            if (!client) {
                throw new Error('DRIVE_NOT_INITIALIZED');
            }

            // Aborted by the caller, or by this download itself when the file turns out too large: the SDK then stops
            // all its block downloads instead of failing one write.
            const downloadAbort = new AbortController();
            const abortFromCaller = () => downloadAbort.abort();
            if (signal?.aborted) {
                downloadAbort.abort();
            }
            signal?.addEventListener('abort', abortFromCaller, { once: true });

            try {
                setState((prev) => ({
                    ...prev,
                    downloadProgress: { ...prev.downloadProgress, [nodeUid]: 0 },
                }));

                // Stale nodes (marked by Drive tree events) are reloaded by the SDK before download.
                const downloader = await client.getFileDownloader(nodeUid, downloadAbort.signal);
                const claimedSize = downloader.getClaimedSizeInBytes() || 0;

                // Create a WritableStream to collect the data
                let chunks: Uint8Array<ArrayBuffer>[] = [];
                let downloadedBytes = 0;
                let isTooLarge = false;

                const stream = new WritableStream({
                    write(chunk: Uint8Array<ArrayBuffer>) {
                        downloadedBytes += chunk.length;
                        if (maxBytes !== undefined && downloadedBytes > maxBytes) {
                            isTooLarge = true;
                            chunks = [];
                            downloadAbort.abort();
                            throw new DriveFileTooLargeError();
                        }
                        chunks.push(chunk);

                        if (onProgress && claimedSize > 0) {
                            const progress = (downloadedBytes / claimedSize) * 100;
                            onProgress(progress);
                            setState((prev) => ({
                                ...prev,
                                downloadProgress: { ...prev.downloadProgress, [nodeUid]: progress },
                            }));
                        }
                    },
                });

                // Start the download
                const downloadController = downloader.downloadToStream(stream, (downloadedBytes) => {
                    if (onProgress && claimedSize > 0) {
                        const progress = (downloadedBytes / claimedSize) * 100;
                        onProgress(progress);
                        setState((prev) => ({
                            ...prev,
                            downloadProgress: { ...prev.downloadProgress, [nodeUid]: progress },
                        }));
                    }
                });

                // Wait for completion
                try {
                    await downloadController.completion();
                } catch (error) {
                    // The SDK may wrap the stream's error.
                    throw isTooLarge ? new DriveFileTooLargeError() : error;
                }

                // Combine all chunks into a single ArrayBuffer
                const totalLength = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
                const result = new ArrayBuffer(totalLength);
                const resultView = new Uint8Array(result);
                let offset = 0;

                for (const chunk of chunks) {
                    resultView.set(chunk, offset);
                    offset += chunk.length;
                }

                // Clean up progress tracking
                setState((prev) => {
                    const newProgress = { ...prev.downloadProgress };
                    delete newProgress[nodeUid];
                    return { ...prev, downloadProgress: newProgress };
                });

                return result;
            } catch (error) {
                // Clean up progress tracking on error
                setState((prev) => {
                    const newProgress = { ...prev.downloadProgress };
                    delete newProgress[nodeUid];
                    return { ...prev, downloadProgress: newProgress };
                });

                if (!(error instanceof DriveFileTooLargeError) && !signal?.aborted) {
                    console.error('Failed to download file:', error);
                }
                throw error;
            } finally {
                signal?.removeEventListener('abort', abortFromCaller);
            }
        },
        [drive, isGuest]
    );

    const uploadFile = useCallback(
        async (folderUid: string, file: File, onProgress?: (progress: number) => void): Promise<string> => {
            // Prevent Drive API calls for guest users
            if (isGuest) {
                throw new Error('Drive is not available for guest users');
            }

            if (!drive) {
                throw new Error('DRIVE_NOT_INITIALIZED');
            }

            try {
                console.log(`Starting upload of ${file.name} to folder ${folderUid}`);

                const { mimeTypePromise, thumbnailsPromise } = generateThumbnail(file, file.name, file.size);
                const thumbnailsResult = await thumbnailsPromise;
                const mediaInfo = thumbnailsResult.ok
                    ? {
                          duration: thumbnailsResult.result?.duration,
                          width: thumbnailsResult.result?.width,
                          height: thumbnailsResult.result?.height,
                      }
                    : undefined;
                const metadata = {
                    mediaType: await mimeTypePromise,
                    expectedSize: file.size,
                    additionalMetadata: {
                        media: {
                            width: mediaInfo?.width,
                            height: mediaInfo?.height,
                            duration: mediaInfo?.duration,
                        },
                    },
                    modificationTime: new Date(file.lastModified),
                };

                // Get the file uploader
                const uploader = await drive.getFileUploader(folderUid, file.name, metadata);

                // Create a ReadableStream from the file with progress tracking
                const originalStream = file.stream();
                let totalUploadedBytes = 0;

                // Create a transform stream to track progress
                const progressStream = new TransformStream({
                    transform(chunk, controller) {
                        totalUploadedBytes += chunk.length;
                        if (onProgress && file.size > 0) {
                            const progress = (totalUploadedBytes / file.size) * 100;
                            console.log(`Upload progress: ${totalUploadedBytes}/${file.size} = ${progress}%`);
                            onProgress(progress);
                        }
                        controller.enqueue(chunk);
                    },
                });

                const streamWithProgress = originalStream.pipeThrough(progressStream);
                // Start the upload
                const uploadController = await uploader.uploadFromStream(
                    streamWithProgress,
                    thumbnailsResult.ok && thumbnailsResult.result?.thumbnails
                        ? thumbnailsResult.result?.thumbnails
                        : []
                );

                // Wait for completion and get the node UID
                const { nodeUid } = await uploadController.completion();

                console.log(`Upload completed for ${file.name}, node UID: ${nodeUid}`);
                return nodeUid;
            } catch (error) {
                console.error('Failed to upload file:', error);
                throw error;
            }
        },
        [drive, isGuest]
    );

    const navigateToFolder = useCallback(
        (folderUid: string) => {
            void browseFolderChildren(folderUid);
        },
        [browseFolderChildren]
    );

    const navigateUp = useCallback(() => {
        if (state.currentFolder?.parentUid) {
            void browseFolderChildren(state.currentFolder.parentUid);
        } else {
            void browseFolderChildren(); // Go to root
        }
    }, [state.currentFolder, browseFolderChildren]);

    const subscribeToDriveEvents = useCallback(
        async (callback: (event: DriveEvent) => Promise<void>): Promise<EventSubscription> => {
            if (!drive) {
                throw new Error('Drive not initialized');
            }

            console.log('[DriveSDK] Subscribing to drive events');
            const subscription = await drive.subscribeToDriveEvents(callback);
            console.log('[DriveSDK] Successfully subscribed to drive events');
            return subscription;
        },
        [drive]
    );

    const createFolder = useCallback(
        async (parentFolderUid: string, folderName: string): Promise<string> => {
            // Prevent Drive API calls for guest users
            if (isGuest) {
                throw new Error('Drive is not available for guest users');
            }

            if (!drive) {
                throw new Error('DRIVE_NOT_INITIALIZED');
            }

            try {
                console.log(`Creating folder "${folderName}" in parent ${parentFolderUid}`);
                const result = await drive.createFolder(parentFolderUid, folderName);
                const { node } = getNodeEntity(result);
                console.log(`Folder created successfully, node UID: ${node.uid}`);
                return node.uid;
            } catch (error) {
                console.error('Failed to create folder:', error);
                throw error;
            }
        },
        [drive, isGuest]
    );

    const iterateSharedWithMe = useCallback(
        async (abortSignal?: AbortSignal): Promise<DriveNode[]> => {
            if (isGuest) {
                return [];
            }
            if (!drive) {
                throw new Error('DRIVE_NOT_INITIALIZED');
            }

            const sharedNodes: DriveNode[] = [];
            const seenUids = new Set<string>();

            try {
                for await (const maybeNode of drive.iterateSharedNodesWithMe(abortSignal)) {
                    const { node } = getNodeEntity(maybeNode);
                    if (seenUids.has(node.uid)) {
                        continue;
                    }
                    seenUids.add(node.uid);

                    // Extract the display name of the user who shared the node (best-effort).
                    // `membership.sharedBy` can be a Result<string, { claimedAuthor: string }>; fall back gracefully.
                    let sharedBy: string | undefined;
                    const membership = (node as { membership?: any }).membership;
                    if (membership?.sharedBy) {
                        sharedBy = membership.sharedBy.ok
                            ? membership.sharedBy.value
                            : membership.sharedBy.error?.claimedAuthor;
                    }

                    sharedNodes.push({
                        nodeUid: node.uid,
                        name: node.name,
                        type: node.type,
                        size: node.activeRevision?.storageSize || node.totalStorageSize,
                        mediaType: node.mediaType,
                        modifiedTime: node.activeRevision?.claimedModificationTime || node.creationTime,
                        parentUid: node.parentUid,
                        treeEventScopeId: node.treeEventScopeId,
                        isSharedWithMe: true,
                        sharedBy: sharedBy || undefined,
                    });
                }
            } catch (error) {
                console.error('Failed to iterate shared-with-me nodes:', error);
                throw error;
            }

            return sharedNodes;
        },
        [drive, isGuest]
    );

    const subscribeToTreeEvents = useCallback(
        async (
            treeEventScopeId: string,
            callback: (event: DriveEvent) => Promise<void>
        ): Promise<EventSubscription> => {
            if (!drive) {
                throw new Error('Drive not initialized');
            }

            console.log('[DriveSDK] Subscribing to tree events for scope:', treeEventScopeId);
            const subscription = await drive.subscribeToTreeEvents(treeEventScopeId, callback);
            console.log('[DriveSDK] Successfully subscribed to tree events');
            return subscription;
        },
        [drive]
    );

    useEffect(() => {
        // Skip initialization for guest users
        if (isGuest) {
            return;
        }
        if (!drive && !state.isLoading && !hasInitialized) {
            hasInitialized = true;
            const userPlan = isPaid(user) ? 'paid' : 'free';
            setState((prev) => ({ ...prev, isLoading: true }));
            try {
                initDrive({
                    appName: config.APP_NAME,
                    appVersion: config.APP_VERSION,
                    userPlan,
                });
            } catch {
                // Drive SDK may already be configured (e.g. after HMR) — not fatal
                setState((prev) => ({ ...prev, isLoading: false }));
            }
        }
    }, [initDrive, drive, state.isLoading, isGuest, user]);

    return {
        ...state,
        isInitialized: !!drive,
        browseFolderChildren,
        getNode,
        downloadFile,
        uploadFile,
        createFolder,
        navigateToFolder,
        navigateUp,
        getRootFolder,
        iterateSharedWithMe,
        subscribeToDriveEvents,
        subscribeToTreeEvents,
    };
}
