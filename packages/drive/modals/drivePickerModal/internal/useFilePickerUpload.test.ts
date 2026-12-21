import { act, renderHook, waitFor } from '@testing-library/react';

import { handleSdkError, sendErrorReport } from '../../../legacy/errorHandling';
import { setNotificationsManager } from '../../../modules/notifications';
import { createMockNodeEntity } from '../../../modules/testing';
import { UploadStatus, uploadManager, useUploadQueueStore } from '../../../modules/upload';
import { MemberRole, NodeType, getDrive } from '../../../sdk';
import { FilePickerLocation, UploadBlockedReason } from './types';
import type { FilePickerPath } from './types';
import { useFilePickerUpload } from './useFilePickerUpload';

vi.mock('../../../legacy/errorHandling', () => ({ handleSdkError: vi.fn(), sendErrorReport: vi.fn() }));
vi.mock('../../../modules/upload', async () => ({
    ...(await vi.importActual('../../../modules/upload')),
    uploadManager: { upload: vi.fn(), cancel: vi.fn() },
}));
vi.mock('../../../sdk', async () => ({
    ...(await vi.importActual('../../../sdk')),
    getDrive: vi.fn(),
}));

const createNotification = vi.fn();

const myFilesRoot: FilePickerPath = { location: FilePickerLocation.MyFiles, crumbs: [] };
const docs: FilePickerPath = { location: FilePickerLocation.SharedWithMe, crumbs: [{ uid: 'docs', name: 'Docs' }] };

const drive = {
    getMyFilesRootFolder: vi.fn(async () => createMockNodeEntity({ uid: 'root', type: NodeType.Folder })),
    getNode: vi.fn(async (uid: string) => {
        if (uid === 'docs' || uid === 'read-only') {
            return createMockNodeEntity({
                uid,
                type: NodeType.Folder,
                directRole: uid === 'docs' ? MemberRole.Editor : MemberRole.Viewer,
            });
        }
        return createMockNodeEntity({ uid, type: NodeType.File, name: { ok: true, value: 'report (1).pdf' } });
    }),
};

/** Puts one of the picker's files in the upload queue, as the upload module does once it starts. */
const setQueued = (
    file: File,
    status: UploadStatus,
    extra: Record<string, unknown> = {},
    uploadId = `queued-${file.name}`
) =>
    act(() =>
        useUploadQueueStore.setState((state) => ({
            queue: new Map(state.queue).set(uploadId, {
                uploadId,
                name: file.name,
                status,
                file,
                type: NodeType.File,
                uploadedBytes: 0,
                clearTextExpectedSize: file.size,
                ...extra,
            } as never),
        }))
    );

const render = (path: FilePickerPath) => {
    const onUploaded = vi.fn();
    const hook = renderHook(({ path }) => useFilePickerUpload({ path, onUploaded }), {
        initialProps: { path },
    });
    return { ...hook, onUploaded };
};

describe('useFilePickerUpload', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        setNotificationsManager({ createNotification } as never);
        vi.mocked(getDrive).mockReturnValue(drive as never);
        useUploadQueueStore.setState({ queue: new Map() });
        // Like the upload module, queue the files before resolving.
        vi.mocked(uploadManager.upload).mockImplementation(async (files) => {
            for (const file of files as File[]) {
                setQueued(file, UploadStatus.Pending);
            }
        });
    });

    it('uploads only into a folder the user can write to', async () => {
        expect(render(myFilesRoot).result.current.canUpload).toBe(true);
        const editable = render(docs);
        await waitFor(() => expect(editable.result.current.canUpload).toBe(true));
        const readOnly = render({
            location: FilePickerLocation.SharedWithMe,
            crumbs: [{ uid: 'read-only', name: 'Read only' }],
        });
        await waitFor(() => expect(drive.getNode).toHaveBeenCalledWith('read-only'));
        expect(readOnly.result.current.canUpload).toBe(false);
        expect(render({ location: FilePickerLocation.SharedWithMe, crumbs: [] }).result.current.canUpload).toBe(false);
        expect(render({ location: FilePickerLocation.Devices, crumbs: [] }).result.current.canUpload).toBe(false);
    });

    it('uploads into the My files root, then hands over the file as Drive named it', async () => {
        const file = new File(['x'], 'report.pdf', { type: 'application/pdf' });
        const { result, onUploaded } = render(myFilesRoot);

        await waitFor(() => expect(result.current.canUpload).toBe(true));

        act(() => result.current.upload([file]));
        await waitFor(() => expect(uploadManager.upload).toHaveBeenCalledWith([file], 'root'));

        setQueued(file, UploadStatus.InProgress);
        expect(result.current.uploadingCount).toBe(1);

        setQueued(file, UploadStatus.Finished, { nodeUid: 'new-file' });
        // Still uploading for the user while Drive's copy is read back: Add would leave the file out.
        expect(result.current.uploadingCount).toBe(1);
        expect(result.current.hasUploadsInProgress).toBe(true);
        expect(result.current.isDone).toBe(false);
        await waitFor(() =>
            expect(onUploaded).toHaveBeenCalledWith(
                expect.objectContaining({ uid: 'new-file', name: 'report (1).pdf' }),
                myFilesRoot
            )
        );
        await waitFor(() => expect(result.current.uploadingCount).toBe(0));
        expect(result.current.hasUploadsInProgress).toBe(false);
        expect(result.current.isDone).toBe(true);
    });

    it('reports the progress over all the files being uploaded, then starts over', async () => {
        const small = new File(['x'.repeat(100)], 'small.txt');
        const big = new File(['x'.repeat(300)], 'big.txt');
        const { result } = render(docs);

        await waitFor(() => expect(result.current.canUpload).toBe(true));

        act(() => result.current.upload([small, big]));
        setQueued(small, UploadStatus.Finished, { nodeUid: 'small' });
        setQueued(big, UploadStatus.InProgress, { uploadedBytes: 100 });
        expect(result.current.progress).toBe(50);

        setQueued(big, UploadStatus.Finished, { nodeUid: 'big' });
        await waitFor(() => expect(result.current.progress).toBe(0));
        expect(result.current.uploadingCount).toBe(0);
    });

    it('uploads into the opened folder and ignores uploads it did not start', async () => {
        const file = new File(['x'], 'a.txt');
        const { result, onUploaded } = render(docs);

        await waitFor(() => expect(result.current.canUpload).toBe(true));

        act(() => result.current.upload([file]));
        await waitFor(() => expect(uploadManager.upload).toHaveBeenCalledWith([file], 'docs'));

        setQueued(new File(['y'], 'other.txt'), UploadStatus.Finished, { nodeUid: 'other' });
        // Only a.txt, still pending, counts.
        expect(result.current.uploadingCount).toBe(1);
        expect(onUploaded).not.toHaveBeenCalled();
    });

    it('hands over the path the file was uploaded from, even after the user moved on', async () => {
        const file = new File(['x'], 'a.txt');
        const { result, rerender, onUploaded } = render(docs);

        await waitFor(() => expect(result.current.canUpload).toBe(true));

        act(() => result.current.upload([file]));
        setQueued(file, UploadStatus.InProgress);
        rerender({ path: myFilesRoot });
        setQueued(file, UploadStatus.Finished, { nodeUid: 'new-file' });

        await waitFor(() =>
            expect(onUploaded).toHaveBeenCalledWith(expect.objectContaining({ uid: 'new-file' }), docs)
        );
    });

    it('shows "uploaded" for 2 seconds once a batch ends with a file uploaded', async () => {
        vi.useFakeTimers({ shouldAdvanceTime: true });
        try {
            const file = new File(['x'], 'a.txt');
            const { result } = render(docs);

            await waitFor(() => expect(result.current.canUpload).toBe(true));

            act(() => result.current.upload([file]));
            setQueued(file, UploadStatus.InProgress);
            expect(result.current.isDone).toBe(false);

            setQueued(file, UploadStatus.Finished, { nodeUid: 'new-file' });
            // The batch ends once the upload call has returned too.
            await waitFor(() => expect(result.current.isDone).toBe(true));

            act(() => vi.advanceTimersByTime(2000));
            expect(result.current.isDone).toBe(false);
        } finally {
            vi.useRealTimers();
        }
    });

    it('does not show "uploaded" when every file failed', async () => {
        const file = new File(['x'], 'a.txt');
        const { result } = render(docs);

        await waitFor(() => expect(result.current.canUpload).toBe(true));

        act(() => result.current.upload([file]));
        setQueued(file, UploadStatus.Failed, { error: new Error('quota') });
        // Let the upload call return, so the batch has ended.
        await act(async () => {});

        expect(result.current.progress).toBe(0);
        expect(result.current.uploadingCount).toBe(0);
        expect(result.current.isDone).toBe(false);
    });

    it('tells the user about a failed upload once, without reporting it: the upload module logged it', async () => {
        const file = new File(['x'], 'a.txt');
        const { result, rerender } = render(docs);

        await waitFor(() => expect(result.current.canUpload).toBe(true));

        act(() => result.current.upload([file]));
        setQueued(file, UploadStatus.Failed, { error: new Error('quota') });
        rerender({ path: docs });

        expect(createNotification).toHaveBeenCalledTimes(1);
        expect(createNotification).toHaveBeenCalledWith(
            expect.objectContaining({ type: 'error', text: 'Failed to upload a.txt' })
        );
        expect(handleSdkError).not.toHaveBeenCalled();
        expect(sendErrorReport).not.toHaveBeenCalled();
    });

    it('adds an empty file Drive accepted, like a finished one', async () => {
        const file = new File([''], 'empty.txt');
        const { result, onUploaded } = render(docs);

        await waitFor(() => expect(result.current.canUpload).toBe(true));

        act(() => result.current.upload([file]));
        setQueued(file, UploadStatus.EmptyFile, { nodeUid: 'new-file' });

        await waitFor(() =>
            expect(onUploaded).toHaveBeenCalledWith(expect.objectContaining({ uid: 'new-file' }), docs)
        );
        expect(handleSdkError).not.toHaveBeenCalled();
        expect(result.current.isDone).toBe(true);
    });

    it('tells the user when an empty file was not uploaded', async () => {
        const file = new File([''], 'empty.txt');
        const { result, rerender, onUploaded } = render(docs);

        await waitFor(() => expect(result.current.canUpload).toBe(true));

        act(() => result.current.upload([file]));
        setQueued(file, UploadStatus.EmptyFile);
        rerender({ path: docs });
        // Let the upload call return, so the batch has ended.
        await act(async () => {});

        expect(onUploaded).not.toHaveBeenCalled();
        // Expected, not a bug: the user is told, Sentry is not.
        expect(createNotification).toHaveBeenCalledTimes(1);
        expect(createNotification).toHaveBeenCalledWith(
            expect.objectContaining({ type: 'error', text: 'empty.txt is empty and was not uploaded' })
        );
        expect(handleSdkError).not.toHaveBeenCalled();
        expect(sendErrorReport).not.toHaveBeenCalled();
        expect(result.current.isDone).toBe(false);
    });

    it('reports a start failure and does not leave the batch stuck', async () => {
        vi.mocked(uploadManager.upload).mockRejectedValueOnce(new Error('offline'));
        const lost = new File(['x'], 'lost.txt');
        const next = new File(['y'], 'next.txt');
        const { result } = render(docs);

        await waitFor(() => expect(result.current.canUpload).toBe(true));

        act(() => result.current.upload([lost]));
        await waitFor(() =>
            expect(handleSdkError).toHaveBeenCalledWith(expect.any(Error), {
                fallbackMessage: 'Failed to upload files',
            })
        );

        // The next batch ends on its own: the lost file is not waited for.
        act(() => result.current.upload([next]));
        setQueued(next, UploadStatus.Finished, { nodeUid: 'next' });
        await waitFor(() => expect(result.current.isDone).toBe(true));
    });

    it('does not wait for files the upload module left out of the queue', async () => {
        const skipped = new File([''], 'skipped.txt');
        const kept = new File(['x'], 'kept.txt');
        const { result } = render(docs);

        await waitFor(() => expect(result.current.canUpload).toBe(true));

        // The module queues only `kept`, as when the user skips an empty file.
        vi.mocked(uploadManager.upload).mockImplementationOnce(async () => {
            setQueued(kept, UploadStatus.Finished, { nodeUid: 'kept' });
        });
        act(() => result.current.upload([skipped, kept]));

        await waitFor(() => expect(result.current.isDone).toBe(true));
    });

    it('ends the batch when the host app removes a file from the queue', async () => {
        const removed = new File(['x'.repeat(100)], 'removed.txt');
        const kept = new File(['y'.repeat(100)], 'kept.txt');
        const { result } = render(docs);

        await waitFor(() => expect(result.current.canUpload).toBe(true));

        act(() => result.current.upload([removed, kept]));
        setQueued(removed, UploadStatus.InProgress);
        setQueued(kept, UploadStatus.InProgress, { uploadedBytes: 50 });
        await act(async () => {});
        expect(result.current.uploadingCount).toBe(2);

        act(() =>
            useUploadQueueStore.setState((state) => {
                const queue = new Map(state.queue);
                queue.delete('queued-removed.txt');
                return { queue };
            })
        );
        expect(result.current.uploadingCount).toBe(1);
        expect(result.current.progress).toBe(50);

        setQueued(kept, UploadStatus.Finished, { nodeUid: 'kept' });

        await waitFor(() => expect(result.current.isDone).toBe(true));
        expect(result.current.uploadingCount).toBe(0);
        // The next batch starts from zero.
        expect(result.current.progress).toBe(0);
    });

    it('does not look up the role of folders in My files', () => {
        const { result } = render({
            location: FilePickerLocation.MyFiles,
            crumbs: [{ uid: 'sub', name: 'sub' }],
        });

        expect(result.current.canUpload).toBe(true);
        expect(drive.getNode).not.toHaveBeenCalled();
    });

    it('does not upload into a folder the user cannot write to', async () => {
        const { result } = render({
            location: FilePickerLocation.SharedWithMe,
            crumbs: [{ uid: 'read-only', name: 'Read only' }],
        });
        await waitFor(() => expect(drive.getNode).toHaveBeenCalledWith('read-only'));
        expect(result.current.canUpload).toBe(false);

        act(() => result.current.upload([new File(['x'], 'a.txt')]));

        expect(uploadManager.upload).not.toHaveBeenCalled();
    });

    it('checks permissions again before allowing writes to a revisited share', async () => {
        const { result, rerender } = render(docs);
        await waitFor(() => expect(result.current.canUpload).toBe(true));
        rerender({ path: myFilesRoot });
        drive.getNode.mockRejectedValueOnce(new Error('offline'));
        rerender({ path: docs });
        expect(result.current.blockedReason).toBe(UploadBlockedReason.Checking);
        await waitFor(() => expect(result.current.blockedReason).toBe(UploadBlockedReason.Unavailable));
    });

    it('keeps Upload off and reports the error when the folder role cannot be read', async () => {
        const error = new Error('offline');
        drive.getNode.mockRejectedValueOnce(error);
        const { result } = render(docs);

        await waitFor(() => expect(result.current.blockedReason).toBe(UploadBlockedReason.Unavailable));
        expect(result.current.canUpload).toBe(false);
        expect(sendErrorReport).toHaveBeenCalledWith(error);
    });

    it('cancels only its own uploads that are still running', async () => {
        const running = new File(['x'], 'running.txt');
        const done = new File(['y'], 'done.txt');
        const { result } = render(docs);

        await waitFor(() => expect(result.current.canUpload).toBe(true));

        act(() => result.current.upload([running, done]));
        setQueued(running, UploadStatus.InProgress);
        setQueued(done, UploadStatus.Finished, { nodeUid: 'done' });
        setQueued(new File(['z'], 'other.txt'), UploadStatus.InProgress);

        act(() => result.current.cancelUploads());

        expect(uploadManager.cancel).toHaveBeenCalledWith(['queued-running.txt']);
    });

    it('stops its uploads when the host unmounts the picker without closing it', async () => {
        const running = new File(['x'], 'running.txt');
        const { result, unmount } = render(docs);

        await waitFor(() => expect(result.current.canUpload).toBe(true));

        act(() => result.current.upload([running]));
        setQueued(running, UploadStatus.InProgress);

        unmount();

        expect(uploadManager.cancel).toHaveBeenCalledWith(['queued-running.txt']);
    });

    it('does not upload into the root folder of a device, but into the folders inside it', async () => {
        const deviceRoot = render({
            location: FilePickerLocation.Devices,
            crumbs: [{ uid: 'device-root', name: 'Mac' }],
        });

        expect(deviceRoot.result.current.canUpload).toBe(false);
        expect(deviceRoot.result.current.blockedReason).toBe(UploadBlockedReason.DeviceRoot);
        act(() => deviceRoot.result.current.upload([new File(['x'], 'a.txt')]));
        expect(uploadManager.upload).not.toHaveBeenCalled();

        const inside = render({
            location: FilePickerLocation.Devices,
            crumbs: [
                { uid: 'device-root', name: 'Mac' },
                { uid: 'docs', name: 'Docs' },
            ],
        });
        await waitFor(() => expect(inside.result.current.canUpload).toBe(true));
    });

    it('says why the open folder takes no upload', async () => {
        expect(render(myFilesRoot).result.current.blockedReason).toBeUndefined();
        expect(render({ location: FilePickerLocation.SharedWithMe, crumbs: [] }).result.current.blockedReason).toBe(
            UploadBlockedReason.NotAFolder
        );
        expect(render({ location: FilePickerLocation.Devices, crumbs: [] }).result.current.blockedReason).toBe(
            UploadBlockedReason.NotAFolder
        );

        const readOnly = render({
            location: FilePickerLocation.SharedWithMe,
            crumbs: [{ uid: 'read-only', name: 'Read only' }],
        });
        // While the role is read, the reason is not "read-only" yet.
        expect(readOnly.result.current.blockedReason).toBe(UploadBlockedReason.Checking);
        await waitFor(() => expect(readOnly.result.current.blockedReason).toBe(UploadBlockedReason.ReadOnly));
    });

    it('tells the user when an uploaded file cannot be read back to join the list', async () => {
        drive.getNode.mockRejectedValueOnce(new Error('offline'));
        const file = new File(['x'], 'a.txt');
        const { result, onUploaded } = render(myFilesRoot);

        act(() => result.current.upload([file]));
        setQueued(file, UploadStatus.Finished, { nodeUid: 'new-file' });

        await waitFor(() =>
            expect(createNotification).toHaveBeenCalledWith(
                expect.objectContaining({
                    type: 'error',
                    text: "a.txt was uploaded, but couldn't be added to the list",
                })
            )
        );
        expect(onUploaded).not.toHaveBeenCalled();
    });

    describe('stopping uploads', () => {
        // upload() of the module that returns once the test says so, like a call that is still starting its files.
        const holdUpload = () => {
            let release = () => {};
            vi.mocked(uploadManager.upload).mockImplementationOnce(async (files) => {
                await new Promise<void>((resolve) => {
                    release = resolve;
                });
                for (const file of files as File[]) {
                    setQueued(file, UploadStatus.Pending);
                }
            });
            return async () => {
                // The module is called once the root folder is known: let that happen, then let the call return.
                await act(async () => {});
                await act(async () => release());
            };
        };

        it('counts an upload still being started as in progress, before any file is queued', async () => {
            const release = holdUpload();
            const { result } = render(myFilesRoot);

            expect(result.current.hasUploadsInProgress).toBe(false);
            act(() => result.current.upload([new File(['x'], 'a.txt')]));

            expect(result.current.uploadingCount).toBe(0);
            expect(result.current.hasUploadsInProgress).toBe(true);

            await release();
            expect(result.current.hasUploadsInProgress).toBe(true);
        });

        it('cancels a file that reaches the queue after the cancel was requested', async () => {
            const release = holdUpload();
            const file = new File(['x'], 'late.txt');
            const { result } = render(myFilesRoot);

            act(() => result.current.upload([file]));
            act(() => result.current.cancelUploads());
            expect(uploadManager.cancel).not.toHaveBeenCalled();

            await release();

            expect(uploadManager.cancel).toHaveBeenCalledWith(['queued-late.txt']);
        });

        it('does not take back the cancel of an upload still starting when the user uploads again', async () => {
            const release = holdUpload();
            const { result } = render(myFilesRoot);
            const earlier = new File(['x'], 'earlier.txt');
            const later = new File(['y'], 'later.txt');

            act(() => result.current.upload([earlier]));
            act(() => result.current.cancelUploads());
            // The picker stayed open (onPick failed), and the user uploads again.
            act(() => result.current.upload([later]));
            await release();

            expect(uploadManager.cancel).toHaveBeenCalledTimes(1);
            expect(uploadManager.cancel).toHaveBeenCalledWith(['queued-earlier.txt']);
        });

        it('cancels a file queued after the picker, and its effects, are gone', async () => {
            const release = holdUpload();
            const file = new File(['x'], 'late.txt');
            const { result, unmount } = render(myFilesRoot);

            act(() => result.current.upload([file]));
            act(() => result.current.cancelUploads());
            unmount();
            await release();

            expect(uploadManager.cancel).toHaveBeenCalledWith(['queued-late.txt']);
        });

        it('cancels the files in the queue when called, whatever render it comes from', async () => {
            const file = new File(['x'], 'a.txt');
            const { result } = render(myFilesRoot);

            act(() => result.current.upload([file]));
            // The function of this render, as a dialog opened now would keep it.
            const { cancelUploads } = result.current;
            setQueued(file, UploadStatus.InProgress);

            cancelUploads();

            expect(uploadManager.cancel).toHaveBeenCalledWith(['queued-a.txt']);
        });

        it('does not cancel the uploads of a later batch once it started again', async () => {
            const first = new File(['x'], 'first.txt');
            const { result } = render(myFilesRoot);
            act(() => result.current.upload([first]));
            act(() => result.current.cancelUploads());
            setQueued(first, UploadStatus.Cancelled);
            await act(async () => {});

            const next = new File(['y'], 'next.txt');
            act(() => result.current.upload([next]));
            setQueued(next, UploadStatus.InProgress);
            await act(async () => {});

            expect(uploadManager.cancel).toHaveBeenCalledTimes(1);
            expect(uploadManager.cancel).toHaveBeenCalledWith(['queued-first.txt']);
        });
    });
});
