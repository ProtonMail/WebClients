import { useCallback, useEffect, useRef, useState } from 'react';

import { ProtonDriveError } from '@protontech/drive-sdk';
import { c } from 'ttag';
import { useShallow } from 'zustand/react/shallow';

import { handleSdkError, sendErrorReport } from '../../../legacy/errorHandling';
import { getNodeEffectiveRole } from '../../../modules/nodes';
import { getNotificationsManager } from '../../../modules/notifications';
import {
    type FileUploadClient,
    UploadStatus,
    isTerminalStatus,
    uploadManager,
    useUploadQueueStore,
} from '../../../modules/upload';
import { MemberRole, type ProtonDriveClient } from '../../../sdk';
import { toPickerItem } from './iteratePickerItems';
import type { FilePickerItem, FilePickerPath } from './types';
import { FilePickerLocation, UploadBlockedReason } from './types';

const DONE_MS = 2000;

// An empty file that Drive accepted has a node: it is uploaded like any other.
const isUploaded = (entry: { status: UploadStatus; nodeUid?: string }) =>
    entry.status === UploadStatus.Finished || (entry.status === UploadStatus.EmptyFile && !!entry.nodeUid);

// Plain notifications, with no Sentry report: these are expected outcomes, not bugs. A failed upload is already
// logged by the upload module.
const notifyError = (text: string) =>
    getNotificationsManager().createNotification({ type: 'error', text, preWrap: true });

type Props = {
    drive: FileUploadClient & Pick<ProtonDriveClient, 'getMyFilesRootFolder'>;
    path: FilePickerPath;
    /** Called with each uploaded file once Drive has it, and the picker path it was uploaded from. */
    onUploaded: (item: FilePickerItem, uploadedFrom: FilePickerPath) => void;
};

/**
 * Uploads files into the open folder through Drive's upload module, like the Drive app: thumbnails, name conflicts
 * (renamed) and, in the Drive app, its transfer manager. The picker follows only its own files in the upload queue.
 */
export const useFilePickerUpload = ({ drive, path, onUploaded }: Props) => {
    // The files of the uploads in progress, and the path each was uploaded from. Emptied once they all end, so the
    // progress of the next upload starts from zero.
    const [batch, setBatch] = useState<ReadonlyMap<File, FilePickerPath>>(() => new Map());
    // The same batch, for code that runs outside a render: cancelling reads it when called, not when it was set up.
    const batchRef = useRef<ReadonlyMap<File, FilePickerPath>>(batch);
    const updateBatch = useCallback((next: ReadonlyMap<File, FilePickerPath>) => {
        batchRef.current = next;
        setBatch(next);
    }, []);
    // The files `cancelUploads` was called for: they are cancelled when they reach the queue, if they are not in it yet.
    // A file of a later upload is not in it, so a new upload never takes back an earlier cancel.
    const cancelledFilesRef = useRef(new Set<File>());
    const cancelledIdsRef = useRef(new Set<string>());
    // Reads the queue when called, not when the component rendered: the caller may hold an old render's version.
    const cancelRunningUploads = useCallback(() => {
        const uploadIds = [...useUploadQueueStore.getState().queue.values()]
            .filter(
                (entry) =>
                    'file' in entry &&
                    cancelledFilesRef.current.has(entry.file) &&
                    !isTerminalStatus(entry.status) &&
                    !cancelledIdsRef.current.has(entry.uploadId)
            )
            .map((entry) => entry.uploadId);
        if (uploadIds.length) {
            uploadIds.forEach((uploadId) => cancelledIdsRef.current.add(uploadId));
            uploadManager.cancel(uploadIds);
        }
    }, []);
    const handledRef = useRef(new Set<string>());
    // Shown for a moment once a batch ends with at least one file uploaded: the new row may land out of view.
    const [isDone, setDone] = useState(false);
    const doneTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
    // Calls to the upload module that haven't returned yet: their files may still be on their way to the queue.
    const [startingCount, setStartingCount] = useState(0);
    // Uploaded files still being read back from Drive before they join the list and the picks. Until then, the
    // upload isn't done for the user: Add would leave them out.
    const [readingCount, setReadingCount] = useState(0);

    useEffect(() => () => clearTimeout(doneTimerRef.current), []);

    const entries = useUploadQueueStore(
        useShallow((state) => [...state.queue.values()].filter((entry) => 'file' in entry && batch.has(entry.file)))
    );
    const uploadingCount = entries.filter((entry) => !isTerminalStatus(entry.status)).length;

    // Bytes over the whole batch: finished files count in full, failed or skipped ones drop out.
    let uploadedBytes = 0;
    let totalBytes = 0;
    for (const entry of entries) {
        if (!('file' in entry) || (isTerminalStatus(entry.status) && !isUploaded(entry))) {
            continue;
        }
        const size = entry.clearTextExpectedSize || entry.file.size;
        totalBytes += size;
        uploadedBytes += isUploaded(entry) ? size : Math.min(entry.uploadedBytes, size);
    }
    const progress = totalBytes > 0 ? Math.round((uploadedBytes / totalBytes) * 100) : 0;

    // Upload needs a folder the user can write to. The roots of "Shared with me" and "Devices" are lists, not
    // folders, a device's root folder takes no upload (the Drive app forbids it too), and a folder shared as viewer is
    // read-only: its role comes from the shared nodes module. Folders in My files are the user's own: no role to check.
    const folderUid = path.crumbs.at(-1)?.uid;
    const isDeviceRoot = path.location === FilePickerLocation.Devices && path.crumbs.length === 1;
    const roleCheckUid = path.location === FilePickerLocation.MyFiles || isDeviceRoot ? undefined : folderUid;
    const [writableFolder, setWritableFolder] = useState<
        { uid: string; isWritable: boolean | undefined } | undefined
    >();
    useEffect(() => {
        // Reopening a share requires a fresh check even if the previous visit allowed writes.
        setWritableFolder(undefined);
        if (!roleCheckUid) {
            return;
        }
        let isCurrent = true;
        drive
            .getNode(roleCheckUid)
            .then((node) => getNodeEffectiveRole(node, drive))
            .then((role) => {
                if (isCurrent) {
                    setWritableFolder({ uid: roleCheckUid, isWritable: role !== MemberRole.Viewer });
                }
            })
            .catch((error) => {
                sendErrorReport(error);
                if (isCurrent) {
                    setWritableFolder({ uid: roleCheckUid, isWritable: undefined });
                }
            });
        return () => {
            isCurrent = false;
        };
    }, [drive, roleCheckUid]);
    let blockedReason: UploadBlockedReason | undefined;
    if (isDeviceRoot) {
        blockedReason = UploadBlockedReason.DeviceRoot;
    } else if (path.location !== FilePickerLocation.MyFiles && !folderUid) {
        blockedReason = UploadBlockedReason.NotAFolder;
    } else if (roleCheckUid) {
        if (writableFolder?.uid !== roleCheckUid) {
            blockedReason = UploadBlockedReason.Checking;
        } else if (writableFolder.isWritable === undefined) {
            blockedReason = UploadBlockedReason.Unavailable;
        } else if (!writableFolder.isWritable) {
            blockedReason = UploadBlockedReason.ReadOnly;
        }
    }
    const canUpload = !blockedReason;

    useEffect(() => {
        // Reads started in this run: `readingCount` only counts them from the next render.
        let startedReads = 0;
        for (const entry of entries) {
            if (handledRef.current.has(entry.uploadId) || !('file' in entry)) {
                continue;
            }
            const uploadedFrom = batch.get(entry.file);
            if (isUploaded(entry) && entry.nodeUid && uploadedFrom) {
                handledRef.current.add(entry.uploadId);
                startedReads += 1;
                setReadingCount((count) => count + 1);
                // Read back from Drive: a name conflict may have renamed the file.
                drive
                    .getNode(entry.nodeUid)
                    .then((node) => {
                        const item = toPickerItem(node);
                        if (item) {
                            onUploaded(item, uploadedFrom);
                        }
                    })
                    .catch((error) => {
                        // The file is in Drive, but the picker can't show it: say so, rather than let it vanish.
                        sendErrorReport(error);
                        const name = entry.name;
                        notifyError(c('Error').t`${name} was uploaded, but couldn't be added to the list`);
                    })
                    .finally(() => setReadingCount((count) => count - 1));
            } else if (entry.status === UploadStatus.Failed) {
                handledRef.current.add(entry.uploadId);
                const name = entry.name;
                // Shown like handleSdkError does, without the report: the upload module logged the failure already.
                notifyError(
                    entry.error instanceof ProtonDriveError
                        ? entry.error.message
                        : c('Error').t`Failed to upload ${name}`
                );
            } else if (entry.status === UploadStatus.EmptyFile) {
                // Drive skipped it: without a node there is nothing to add to the list.
                handledRef.current.add(entry.uploadId);
                const name = entry.name;
                notifyError(c('Error').t`${name} is empty and was not uploaded`);
            }
        }
        // Starts over once every upload call has returned and every file of the batch still in the queue has ended.
        // Files no longer in the queue count as ended: they never reached it, or the host app removed them.
        // Not when a newer upload has just added files to the batch: this render doesn't know them.
        const hasEnded =
            batch.size > 0 && batchRef.current === batch && startingCount === 0 && readingCount + startedReads === 0;
        if (hasEnded && entries.every((entry) => isTerminalStatus(entry.status))) {
            updateBatch(new Map());
            cancelledFilesRef.current.clear();
            if (entries.some(isUploaded)) {
                setDone(true);
                clearTimeout(doneTimerRef.current);
                doneTimerRef.current = setTimeout(() => setDone(false), DONE_MS);
            }
        }
        cancelRunningUploads();
    }, [drive, entries, batch, startingCount, readingCount, onUploaded, updateBatch, cancelRunningUploads]);

    const upload = (fileList: FileList | File[] | null) => {
        const picked = fileList ? [...fileList] : [];
        if (!picked.length || !canUpload) {
            return;
        }
        clearTimeout(doneTimerRef.current);
        setDone(false);
        updateBatch(new Map([...batchRef.current, ...picked.map((file) => [file, path] as const)]));
        setStartingCount((count) => count + 1);
        void (async () => {
            try {
                const parentUid = path.crumbs.at(-1)?.uid ?? (await drive.getMyFilesRootFolder()).uid;
                await uploadManager.upload(picked, parentUid, drive);
                // The picker may have been closed meanwhile, and its effects with it: the files that just reached the
                // queue still have to be cancelled, if `cancelUploads` was called for them.
                cancelRunningUploads();
            } catch (error) {
                handleSdkError(error, { fallbackMessage: c('Error').t`Failed to upload files` });
            } finally {
                setStartingCount((count) => count - 1);
            }
        })();
    };

    /**
     * Stops the picker's own uploads still running, and those still on their way to the queue: the upload module has
     * no other owner to report them.
     */
    const cancelUploads = useCallback(() => {
        batchRef.current.forEach((_, file) => cancelledFilesRef.current.add(file));
        cancelRunningUploads();
    }, [cancelRunningUploads]);

    // A host can unmount the picker without closing it (a route change, Back): its uploads would run on with no one
    // to show them, so they stop, as when the user closes the picker.
    useEffect(() => cancelUploads, [cancelUploads]);

    // A file being read back still counts as uploading: the button keeps its progress until the file is listed.
    const pendingCount = uploadingCount + readingCount;

    /** Uploads running, being started, or being read back: the picker can't close without stopping them. */
    const hasUploadsInProgress = pendingCount > 0 || startingCount > 0;

    return {
        canUpload,
        blockedReason,
        hasUploadsInProgress,
        uploadingCount: pendingCount,
        progress,
        isDone,
        upload,
        cancelUploads,
    };
};
