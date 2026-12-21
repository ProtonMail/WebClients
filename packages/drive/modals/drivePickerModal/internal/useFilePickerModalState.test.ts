import { act, renderHook, waitFor } from '@testing-library/react';

import { sendErrorReport } from '../../../legacy/errorHandling';
import { setNotificationsManager } from '../../../modules/notifications';
import { FakeDriveClient, createMockNodeEntity } from '../../../modules/testing';
import { NodeType } from '../../../sdk';
import { iteratePickerItems } from './iteratePickerItems';
import { FilePickerLocation } from './types';
import type { FilePickerItem, FilePickerModalOptions } from './types';
import { useFilePickerModalState } from './useFilePickerModalState';

vi.mock('./iteratePickerItems', () => ({ iteratePickerItems: vi.fn() }));
type OnUploaded = (item: unknown, uploadedFrom: unknown) => void;
const uploadHook = vi.hoisted(() => ({
    onUploaded: (() => {}) as OnUploaded,
    hasUploadsInProgress: false,
    cancelUploads: vi.fn(),
}));
const createNotification = vi.fn();
const confirmModal = vi.hoisted(() => ({ show: vi.fn() }));
vi.mock('@proton/components/components/confirmActionModal/ConfirmActionModal', () => ({
    useConfirmActionModal: () => [null, confirmModal.show],
}));
vi.mock('./useFilePickerUpload', () => ({
    useFilePickerUpload: ({ onUploaded }: { onUploaded: OnUploaded }) => {
        uploadHook.onUploaded = onUploaded;
        return {
            blockedReason: undefined,
            hasUploadsInProgress: uploadHook.hasUploadsInProgress,
            uploadingCount: 0,
            progress: 0,
            upload: vi.fn(),
            cancelUploads: uploadHook.cancelUploads,
        };
    },
}));
vi.mock('../../../legacy/errorHandling', () => ({ handleSdkError: vi.fn(), sendErrorReport: vi.fn() }));
const drive = new FakeDriveClient();
const mockIterate = vi.mocked(iteratePickerItems);
const items = async function* (values: FilePickerItem[]) {
    yield* values;
};
const failing = async function* (): AsyncGenerator<FilePickerItem> {
    throw new Error('offline');
};
// Lists these items for every folder opened, or only for the next one with `once`.
const mockLoad = {
    mockResolvedValue: (values: FilePickerItem[]) => mockIterate.mockImplementation(() => items(values)),
    mockResolvedValueOnce: (values: FilePickerItem[]) => mockIterate.mockImplementationOnce(() => items(values)),
    mockRejectedValueOnce: () => mockIterate.mockImplementationOnce(() => failing()),
};

const file = (uid: string, mediaType = 'application/pdf'): FilePickerItem => ({
    uid,
    name: `${uid}.pdf`,
    type: NodeType.File,
    mediaType,
    size: 10,
    modificationTime: new Date(2026, 10, 1),
    hasSignatureIssues: false,
});
const folder = (uid: string): FilePickerItem => ({
    uid,
    name: uid,
    type: NodeType.Folder,
    modificationTime: new Date(2026, 10, 1),
    hasSignatureIssues: false,
});

const onPick = vi.fn();
const onClose = vi.fn();

const renderState = (props: Partial<FilePickerModalOptions> = {}) =>
    renderHook(() =>
        useFilePickerModalState({ drive, open: true, mode: 'file', onClose, onExit: vi.fn(), onPick, ...props })
    );

const loadedRows = (result: { current: ReturnType<typeof useFilePickerModalState> }) => {
    const { listing } = result.current;
    if (listing.status !== 'loaded') {
        throw new Error(`Listing is ${listing.status}`);
    }
    return listing.rows;
};

const rowOf = (result: { current: ReturnType<typeof useFilePickerModalState> }, uid: string) => {
    const { listing } = result.current;
    const row = listing.status === 'error' ? undefined : listing.rows.find((r) => r.uid === uid);
    if (!row) {
        throw new Error(`No row ${uid}`);
    }
    return row;
};

describe('useFilePickerModalState', () => {
    it('does not start saving after closing during root lookup', async () => {
        mockLoad.mockResolvedValue([]);
        const getMyFilesRootFolder = vi
            .spyOn(drive, 'getMyFilesRootFolder')
            .mockResolvedValue(createMockNodeEntity({ uid: 'root', type: NodeType.Folder }));
        const { result } = renderHook(() =>
            useFilePickerModalState({ drive, open: true, mode: 'folder', onClose, onExit: vi.fn(), onPick })
        );
        await act(async () => {
            result.current.submit();
            result.current.onClose();
        });
        expect(getMyFilesRootFolder).toHaveBeenCalled();
        expect(onPick).not.toHaveBeenCalled();
    });

    beforeEach(() => {
        vi.clearAllMocks();
        setNotificationsManager({ createNotification } as never);
        uploadHook.hasUploadsInProgress = false;
        mockLoad.mockResolvedValue([
            folder('Documents'),
            file('a'),
            file('b'),
            file('c'),
            file('zip', 'application/zip'),
        ]);
    });

    it('opens on the My files root', async () => {
        const { result } = renderState();
        expect(result.current.listing.status).toBe('loading');
        await waitFor(() => expect(result.current.listing.status).toBe('loaded'));
        expect(mockIterate).toHaveBeenCalledWith(
            drive,
            { location: FilePickerLocation.MyFiles, crumbs: [] },
            expect.anything()
        );
    });

    it('never makes folders or filtered files selectable', async () => {
        const { result } = renderState({ accept: ['application/pdf'] });
        await waitFor(() => expect(result.current.listing.status).toBe('loaded'));

        expect(rowOf(result, 'Documents').isSelectable).toBe(false);
        expect(rowOf(result, 'zip').isSelectable).toBe(false);
        expect(rowOf(result, 'a').isSelectable).toBe(true);
    });

    it('lists Proton Docs and Sheets as not supported, and does not pick them when uploaded', async () => {
        mockLoad.mockResolvedValue([
            file('a'),
            file('doc', 'application/vnd.proton.doc'),
            file('sheet', 'application/vnd.proton.sheet'),
        ]);
        const { result } = renderState({ accept: ['*/*'] });
        await waitFor(() => expect(result.current.listing.status).toBe('loaded'));

        expect(rowOf(result, 'a').isSelectable).toBe(true);
        expect(rowOf(result, 'doc').isSelectable).toBe(false);
        expect(rowOf(result, 'sheet').isSelectable).toBe(false);

        act(() => uploadHook.onUploaded(file('doc-new', 'application/vnd.proton.doc'), result.current.path));
        expect(result.current.selectedFiles).toHaveLength(0);
    });

    it('drops the files of a folder left before it finished streaming', async () => {
        let release = () => {};
        const gate = new Promise<void>((resolve) => {
            release = resolve;
        });
        mockIterate.mockImplementationOnce(async function* () {
            yield folder('Documents');
            await gate;
            yield file('late');
        });
        const { result } = renderState();
        await waitFor(() =>
            expect(result.current.listing).toMatchObject({ status: 'loading', rows: [{ uid: 'Documents' }] })
        );

        mockLoad.mockResolvedValueOnce([file('d')]);
        act(() => result.current.openFolder(rowOf(result, 'Documents')));
        await waitFor(() => expect(result.current.listing.status).toBe('loaded'));
        release();
        await act(async () => {});

        expect(loadedRows(result).map(({ uid }) => uid)).toEqual(['d']);
    });

    it('shows the first items while the rest of the folder is still loading', async () => {
        let finish = () => {};
        const rest = new Promise<void>((resolve) => {
            finish = resolve;
        });
        mockIterate.mockImplementationOnce(async function* () {
            yield file('a');
            await rest;
            yield file('b');
        });
        const { result } = renderState();

        await waitFor(() => expect(result.current.listing).toMatchObject({ status: 'loading', rows: [{ uid: 'a' }] }));

        finish();
        await waitFor(() => expect(result.current.listing.status).toBe('loaded'));
        expect(loadedRows(result).map(({ uid }) => uid)).toEqual(['a', 'b']);
    });

    it('picks only the clicked file of the folder, keeping files picked elsewhere', async () => {
        const { result } = renderState();
        await waitFor(() => expect(result.current.listing.status).toBe('loaded'));

        act(() => result.current.toggleItem(rowOf(result, 'a')));
        mockLoad.mockResolvedValueOnce([file('d'), file('e')]);
        act(() => result.current.openFolder(rowOf(result, 'Documents')));
        await waitFor(() => expect(result.current.listing.status).toBe('loaded'));

        act(() => result.current.toggleItem(rowOf(result, 'd')));
        act(() => result.current.selectItem(rowOf(result, 'e')));

        expect(result.current.selectedFiles.map(({ uid }) => uid)).toEqual(['a', 'e']);
    });

    it('picks a range from the last clicked file with Shift, up to the limit from the anchor', async () => {
        const { result } = renderState({ maxItems: 2 });
        await waitFor(() => expect(result.current.listing.status).toBe('loaded'));

        act(() => result.current.selectItem(rowOf(result, 'c')));
        act(() => result.current.selectRange(rowOf(result, 'a')));

        expect(result.current.selectedFiles.map(({ uid }) => uid)).toEqual(['c', 'b']);
    });

    it('picks a range in both directions', async () => {
        const { result } = renderState();
        await waitFor(() => expect(result.current.listing.status).toBe('loaded'));

        act(() => result.current.selectItem(rowOf(result, 'a')));
        act(() => result.current.selectRange(rowOf(result, 'c')));
        expect(result.current.selectedFiles.map(({ uid }) => uid).sort()).toEqual(['a', 'b', 'c']);

        act(() => result.current.selectRange(rowOf(result, 'b')));
        expect(result.current.selectedFiles.map(({ uid }) => uid).sort()).toEqual(['a', 'b']);
    });

    it('picks an uploaded file if accept and the limit allow it', async () => {
        const { result } = renderState({ accept: ['application/pdf'], maxItems: 2 });
        await waitFor(() => expect(result.current.listing.status).toBe('loaded'));
        const here = result.current.path;

        act(() => uploadHook.onUploaded(file('new'), here));
        act(() => uploadHook.onUploaded(file('zip-new', 'application/zip'), here));
        act(() => uploadHook.onUploaded(file('second'), here));
        act(() => uploadHook.onUploaded(file('third'), here));

        expect(result.current.selectedFiles.map(({ uid }) => uid)).toEqual(['new', 'second']);
    });

    it('adds an uploaded file to the list in place, without loading the folder again', async () => {
        const { result } = renderState();
        await waitFor(() => expect(result.current.listing.status).toBe('loaded'));

        act(() => uploadHook.onUploaded(file('aa'), result.current.path));

        expect(result.current.listing.status).toBe('loaded');
        expect(loadedRows(result).map(({ uid }) => uid)).toEqual(['Documents', 'a', 'aa', 'b', 'c', 'zip']);
        expect(mockIterate).toHaveBeenCalledTimes(1);
    });

    it('does not add an uploaded file to another folder than the one it went to', async () => {
        const { result } = renderState();
        await waitFor(() => expect(result.current.listing.status).toBe('loaded'));
        const uploadedFrom = result.current.path;

        mockLoad.mockResolvedValueOnce([file('d')]);
        act(() => result.current.openFolder(rowOf(result, 'Documents')));
        await waitFor(() => expect(result.current.listing.status).toBe('loaded'));
        act(() => uploadHook.onUploaded(file('aa'), uploadedFrom));

        expect(loadedRows(result).map(({ uid }) => uid)).toEqual(['d']);
    });

    it('never returns the internal revision to the caller', async () => {
        mockLoad.mockResolvedValueOnce([{ ...file('a'), revisionUid: 'rev' }]);
        const { result } = renderState();
        await waitFor(() => expect(result.current.listing.status).toBe('loaded'));

        act(() => result.current.selectItem(rowOf(result, 'a')));
        act(() => result.current.submit());
        expect(onPick.mock.calls[0][0][0]).not.toHaveProperty('revisionUid');
    });

    it('keeps the selection while browsing, and returns it on submit', async () => {
        const { result } = renderState();
        await waitFor(() => expect(result.current.listing.status).toBe('loaded'));

        act(() => result.current.toggleItem(rowOf(result, 'a')));
        mockLoad.mockResolvedValueOnce([file('d')]);
        act(() => result.current.openFolder(rowOf(result, 'Documents')));
        await waitFor(() => expect(result.current.listing.status).toBe('loaded'));
        act(() => result.current.toggleItem(rowOf(result, 'd')));

        expect(result.current.path.crumbs).toEqual([{ uid: 'Documents', name: 'Documents' }]);
        expect(result.current.selectedFiles.map(({ uid }) => uid)).toEqual(['a', 'd']);

        act(() => result.current.submit());
        expect(onPick).toHaveBeenCalledWith(
            [
                expect.objectContaining({ uid: 'a', name: 'a.pdf' }),
                expect.objectContaining({ uid: 'd', name: 'd.pdf' }),
            ],
            { signal: expect.any(AbortSignal) }
        );
        await waitFor(() => expect(onClose).toHaveBeenCalled());
    });

    it('replaces the selection in single mode', async () => {
        const { result } = renderState({ multiple: false });
        await waitFor(() => expect(result.current.listing.status).toBe('loaded'));

        act(() => result.current.toggleItem(rowOf(result, 'a')));
        act(() => result.current.toggleItem(rowOf(result, 'b')));

        expect(result.current.selectedFiles.map(({ uid }) => uid)).toEqual(['b']);
    });

    it('stops at maxItems and marks the other files', async () => {
        const { result } = renderState({ maxItems: 2 });
        await waitFor(() => expect(result.current.listing.status).toBe('loaded'));

        act(() => result.current.toggleItem(rowOf(result, 'a')));
        act(() => result.current.toggleItem(rowOf(result, 'b')));
        act(() => result.current.toggleItem(rowOf(result, 'c')));

        expect(result.current.selectedFiles).toHaveLength(2);
        expect(rowOf(result, 'c').isLimitReached).toBe(true);
        expect(rowOf(result, 'a').isLimitReached).toBe(false);
    });

    it('selects all files of the folder up to the limit', async () => {
        const { result } = renderState({ maxItems: 3 });
        await waitFor(() => expect(result.current.listing.status).toBe('loaded'));

        act(() => result.current.selectAllInFolder());
        expect(result.current.selectedFiles.map(({ uid }) => uid)).toEqual(['a', 'b', 'c']);
    });

    it('removes and clears selected files', async () => {
        const { result } = renderState();
        await waitFor(() => expect(result.current.listing.status).toBe('loaded'));

        act(() => result.current.toggleItem(rowOf(result, 'a')));
        act(() => result.current.toggleItem(rowOf(result, 'b')));
        act(() => result.current.removeSelected('a'));
        expect(result.current.selectedFiles.map(({ uid }) => uid)).toEqual(['b']);

        act(() => result.current.clearSelection());
        expect(result.current.selectedFiles).toHaveLength(0);
    });

    it('goes back and forward through visited folders and locations', async () => {
        const { result } = renderState();
        await waitFor(() => expect(result.current.listing.status).toBe('loaded'));
        expect(result.current.canGoBack).toBe(false);

        act(() => result.current.openFolder(rowOf(result, 'Documents')));
        act(() => result.current.changeLocation(FilePickerLocation.Devices));
        expect(result.current.path).toEqual({ location: FilePickerLocation.Devices, crumbs: [] });

        act(() => result.current.goBack());
        expect(result.current.path.crumbs).toEqual([{ uid: 'Documents', name: 'Documents' }]);
        expect(result.current.canGoForward).toBe(true);

        act(() => result.current.goToCrumb(-1));
        expect(result.current.path).toEqual({ location: FilePickerLocation.MyFiles, crumbs: [] });
        expect(result.current.canGoForward).toBe(false);
    });

    it('toggles the sort direction on the same field', async () => {
        const { result } = renderState();
        act(() => result.current.changeSort('name'));
        expect(result.current.sort).toEqual({ field: 'name', direction: 'desc' });
        act(() => result.current.changeSort('size'));
        expect(result.current.sort).toEqual({ field: 'size', direction: 'asc' });
    });

    it('shows an error and loads again on retry', async () => {
        mockLoad.mockRejectedValueOnce();
        const { result } = renderState();
        await waitFor(() => expect(result.current.listing.status).toBe('error'));

        act(() => result.current.retry());
        await waitFor(() => expect(result.current.listing.status).toBe('loaded'));
        expect(mockIterate).toHaveBeenCalledTimes(2);
    });

    it('keeps the items that loaded when a later batch fails, and says some are missing', async () => {
        // Like iterateNodesFromUidsGenerator: it goes on after a failed batch and throws at the end.
        mockIterate.mockImplementationOnce(async function* () {
            yield file('a');
            throw new Error('Some items could not be loaded');
        });
        const { result } = renderState();

        await waitFor(() => expect(result.current.listing.status).toBe('loaded'));
        const { listing } = result.current;
        expect(listing.status !== 'error' && listing.incomplete).toBe(true);
        expect(loadedRows(result).map(({ uid }) => uid)).toEqual(['a']);
        // Still usable: the file can be picked.
        act(() => result.current.selectItem(rowOf(result, 'a')));
        expect(result.current.selectedFiles.map(({ uid }) => uid)).toEqual(['a']);
    });

    it('does not submit an empty selection', async () => {
        const { result } = renderState();
        act(() => result.current.submit());
        expect(onPick).not.toHaveBeenCalled();
        expect(onClose).not.toHaveBeenCalled();
    });

    it('shows an uploaded file once when it lands while the folder still streams', async () => {
        let finish = () => {};
        const rest = new Promise<void>((resolve) => {
            finish = resolve;
        });
        mockIterate.mockImplementationOnce(async function* () {
            yield file('a');
            await rest;
            yield file('b');
        });
        const { result } = renderState();
        await waitFor(() => expect(result.current.listing).toMatchObject({ rows: [{ uid: 'a' }] }));

        act(() => uploadHook.onUploaded(file('b'), result.current.path));
        finish();
        await waitFor(() => expect(result.current.listing.status).toBe('loaded'));

        expect(loadedRows(result).map(({ uid }) => uid)).toEqual(['a', 'b']);
    });

    it('adds an uploaded file when the same folder was opened again through a new path', async () => {
        const { result } = renderState();
        await waitFor(() => expect(result.current.listing.status).toBe('loaded'));
        act(() => result.current.openFolder(rowOf(result, 'Documents')));
        await waitFor(() => expect(result.current.listing.status).toBe('loaded'));
        const uploadedFrom = result.current.path;

        // Same folder, new path object.
        act(() => result.current.goToCrumb(-1));
        await waitFor(() => expect(result.current.listing.status).toBe('loaded'));
        act(() => result.current.openFolder(rowOf(result, 'Documents')));
        await waitFor(() => expect(result.current.listing.status).toBe('loaded'));
        expect(result.current.path).not.toBe(uploadedFrom);
        act(() => uploadHook.onUploaded(file('new'), uploadedFrom));

        expect(loadedRows(result).map(({ uid }) => uid)).toContain('new');
    });

    it('keeps files picked in other folders when clearing the open folder', async () => {
        const { result } = renderState();
        await waitFor(() => expect(result.current.listing.status).toBe('loaded'));
        act(() => result.current.toggleItem(rowOf(result, 'a')));
        mockLoad.mockResolvedValueOnce([file('d'), file('e')]);
        act(() => result.current.openFolder(rowOf(result, 'Documents')));
        await waitFor(() => expect(result.current.listing.status).toBe('loaded'));
        act(() => result.current.toggleItem(rowOf(result, 'd')));

        act(() => result.current.clearFolderSelection());

        expect(result.current.selectedFiles.map(({ uid }) => uid)).toEqual(['a']);
    });

    it('ignores folders and filtered files when toggling or selecting', async () => {
        const { result } = renderState({ accept: ['application/pdf'] });
        await waitFor(() => expect(result.current.listing.status).toBe('loaded'));

        act(() => result.current.toggleItem(rowOf(result, 'Documents')));
        act(() => result.current.toggleItem(rowOf(result, 'zip')));
        act(() => result.current.selectItem(rowOf(result, 'Documents')));
        act(() => result.current.selectItem(rowOf(result, 'zip')));

        expect(result.current.selectedFiles).toHaveLength(0);
    });

    it('keeps the picker open with its picks and tells the user when onPick throws, without reporting the host error', async () => {
        // The host's message may hold a file name: it must not reach Sentry.
        onPick.mockImplementationOnce(() => {
            throw new Error('a.pdf is too large');
        });
        const { result } = renderState();
        await waitFor(() => expect(result.current.listing.status).toBe('loaded'));
        act(() => result.current.selectItem(rowOf(result, 'a')));

        act(() => result.current.submit());

        await waitFor(() =>
            expect(createNotification).toHaveBeenCalledWith({
                type: 'error',
                text: 'Failed to add the files. Try again.',
            })
        );
        expect(sendErrorReport).not.toHaveBeenCalled();
        expect(onClose).not.toHaveBeenCalled();
        expect(result.current.isPicking).toBe(false);
        expect(result.current.selectedFiles.map(({ uid }) => uid)).toEqual(['a']);

        // The user can try again.
        act(() => result.current.submit());
        expect(onPick).toHaveBeenCalledTimes(2);
        await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    });

    it('waits for an async onPick, shows it is busy, and calls it once on a double click', async () => {
        let resolve = () => {};
        onPick.mockImplementationOnce(() => new Promise<void>((done) => (resolve = done)));
        const { result } = renderState();
        await waitFor(() => expect(result.current.listing.status).toBe('loaded'));
        act(() => result.current.selectItem(rowOf(result, 'a')));

        act(() => result.current.submit());
        act(() => result.current.submit());

        await waitFor(() => expect(result.current.isPicking).toBe(true));
        expect(onPick).toHaveBeenCalledTimes(1);
        expect(onClose).not.toHaveBeenCalled();

        await act(async () => resolve());
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('stays open and tells the user when an async onPick rejects', async () => {
        onPick.mockImplementationOnce(() => Promise.reject(new Error('download failed')));
        const { result } = renderState();
        await waitFor(() => expect(result.current.listing.status).toBe('loaded'));
        act(() => result.current.selectItem(rowOf(result, 'a')));

        act(() => result.current.submit());

        await waitFor(() =>
            expect(createNotification).toHaveBeenCalledWith({
                type: 'error',
                text: 'Failed to add the files. Try again.',
            })
        );
        expect(onClose).not.toHaveBeenCalled();
        expect(result.current.isPicking).toBe(false);
    });

    it('aborts the signal of a running onPick when the picker is closed, and ignores the late result', async () => {
        let resolve = () => {};
        onPick.mockImplementationOnce(() => new Promise<void>((done) => (resolve = done)));
        const { result } = renderState();
        await waitFor(() => expect(result.current.listing.status).toBe('loaded'));
        act(() => result.current.selectItem(rowOf(result, 'a')));
        act(() => result.current.submit());
        await waitFor(() => expect(result.current.isPicking).toBe(true));
        const { signal } = onPick.mock.calls[0][1];
        expect(signal.aborted).toBe(false);

        act(() => result.current.onClose());
        expect(signal.aborted).toBe(true);
        expect(onClose).toHaveBeenCalledTimes(1);

        // The first batch ends after the user closed the picker, maybe opened it again: it must not close it.
        await act(async () => resolve());
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('is not busy after closing during onPick, so a reopened picker can add again', async () => {
        onPick.mockImplementationOnce(() => new Promise<void>(() => {}));
        const { result } = renderState();
        await waitFor(() => expect(result.current.listing.status).toBe('loaded'));
        act(() => result.current.selectItem(rowOf(result, 'a')));
        act(() => result.current.submit());
        await waitFor(() => expect(result.current.isPicking).toBe(true));

        act(() => result.current.onClose());

        expect(result.current.isPicking).toBe(false);
        act(() => result.current.submit());
        expect(onPick).toHaveBeenCalledTimes(2);
    });

    it('is not busy after onPick succeeded, so a picker kept mounted can add again', async () => {
        const { result } = renderState();
        await waitFor(() => expect(result.current.listing.status).toBe('loaded'));
        act(() => result.current.selectItem(rowOf(result, 'a')));
        act(() => result.current.submit());
        await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));

        expect(result.current.isPicking).toBe(false);
        act(() => result.current.submit());
        expect(onPick).toHaveBeenCalledTimes(2);
    });

    it('does not abort the signal once onPick resolved, when the closing picker then unmounts', async () => {
        const { result, unmount } = renderState();
        await waitFor(() => expect(result.current.listing.status).toBe('loaded'));
        act(() => result.current.selectItem(rowOf(result, 'a')));
        act(() => result.current.submit());
        await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));

        unmount();

        expect(onPick.mock.calls[0][1].signal.aborted).toBe(false);
    });

    it('aborts the signal of a running onPick when the picker unmounts', async () => {
        onPick.mockImplementationOnce(() => new Promise<void>(() => {}));
        const { result, unmount } = renderState();
        await waitFor(() => expect(result.current.listing.status).toBe('loaded'));
        act(() => result.current.selectItem(rowOf(result, 'a')));
        act(() => result.current.submit());
        await waitFor(() => expect(result.current.isPicking).toBe(true));

        unmount();

        expect(onPick.mock.calls[0][1].signal.aborted).toBe(true);
    });

    it('shows no error when onPick rejects after the picker was closed', async () => {
        let reject = (_error: Error) => {};
        onPick.mockImplementationOnce(() => new Promise<void>((_, fail) => (reject = fail)));
        const { result } = renderState();
        await waitFor(() => expect(result.current.listing.status).toBe('loaded'));
        act(() => result.current.selectItem(rowOf(result, 'a')));
        act(() => result.current.submit());
        await waitFor(() => expect(result.current.isPicking).toBe(true));
        createNotification.mockClear();

        act(() => result.current.onClose());
        await act(async () => reject(new Error('aborted')));

        expect(createNotification).not.toHaveBeenCalled();
    });

    describe('while files are uploading', () => {
        beforeEach(() => {
            uploadHook.hasUploadsInProgress = true;
        });

        it('asks before closing, and keeps the modal open and the uploads running if the user keeps uploading', async () => {
            const { result } = renderState();
            await waitFor(() => expect(result.current.listing.status).toBe('loaded'));

            act(() => result.current.onClose());

            expect(confirmModal.show).toHaveBeenCalledTimes(1);
            expect(onClose).not.toHaveBeenCalled();
            expect(uploadHook.cancelUploads).not.toHaveBeenCalled();
        });

        it('cancels the uploads, then closes, once the user confirms', async () => {
            const { result } = renderState();
            await waitFor(() => expect(result.current.listing.status).toBe('loaded'));

            act(() => result.current.onClose());
            await act(() => confirmModal.show.mock.calls[0][0].onSubmit());

            expect(uploadHook.cancelUploads).toHaveBeenCalledTimes(1);
            expect(onClose).toHaveBeenCalledTimes(1);
        });

        it('asks before submitting, then picks and closes once the user confirms', async () => {
            const { result } = renderState();
            await waitFor(() => expect(result.current.listing.status).toBe('loaded'));
            act(() => result.current.selectItem(rowOf(result, 'a')));

            act(() => result.current.submit());
            expect(onPick).not.toHaveBeenCalled();
            expect(onClose).not.toHaveBeenCalled();

            await act(() => confirmModal.show.mock.calls[0][0].onSubmit());
            expect(uploadHook.cancelUploads).toHaveBeenCalledTimes(1);
            expect(onPick).toHaveBeenCalledWith([expect.objectContaining({ uid: 'a' })], {
                signal: expect.any(AbortSignal),
            });
            expect(onClose).toHaveBeenCalledTimes(1);
        });

        it('does not let a stray Enter or Space confirm the stop: the dialog is not one that confirms on a key', async () => {
            const { result } = renderState();

            act(() => result.current.onClose());

            // ConfirmActionModal confirms on Enter and Space when `canUndo` is set.
            expect(confirmModal.show.mock.calls[0][0].canUndo).not.toBe(true);
        });

        it('picks the files picked while the dialog is open, not those of the render that opened it', async () => {
            const { result } = renderState();
            await waitFor(() => expect(result.current.listing.status).toBe('loaded'));
            act(() => result.current.selectItem(rowOf(result, 'a')));

            act(() => result.current.submit());
            // An upload ends, and its file is picked, while the dialog is open.
            act(() => uploadHook.onUploaded(file('new'), result.current.path));
            await act(() => confirmModal.show.mock.calls[0][0].onSubmit());

            expect(onPick).toHaveBeenCalledWith(
                [expect.objectContaining({ uid: 'a' }), expect.objectContaining({ uid: 'new' })],
                { signal: expect.any(AbortSignal) }
            );
        });

        it('closes at once when nothing is uploading', async () => {
            uploadHook.hasUploadsInProgress = false;
            const { result } = renderState();

            act(() => result.current.onClose());

            expect(confirmModal.show).not.toHaveBeenCalled();
            expect(onClose).toHaveBeenCalledTimes(1);
        });
    });
});
