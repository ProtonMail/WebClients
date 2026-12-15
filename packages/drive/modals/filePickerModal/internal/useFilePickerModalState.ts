import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { c } from 'ttag';

import { useConfirmActionModal } from '@proton/components/components/confirmActionModal/ConfirmActionModal';
import type { ModalStateProps } from '@proton/components/components/modalTwo/useModalState';
import { DRIVE_APP_NAME } from '@proton/shared/lib/constants';

import { handleSdkError } from '../../../legacy/errorHandling';
import { getNotificationsManager } from '../../../modules/notifications';
import { loadThumbnail } from '../../../modules/thumbnails';
import { NodeType, getDrive } from '../../../sdk';
import { isFileAccepted } from './isFileAccepted';
import { iteratePickerItems } from './iteratePickerItems';
import { sortPickerItems } from './sortPickerItems';
import type {
    FilePickerItem,
    FilePickerModalOptions,
    FilePickerPath,
    FilePickerSort,
    FilePickerSortField,
    PickedFile,
} from './types';
import { FilePickerLocation } from './types';
import { useFilePickerUpload } from './useFilePickerUpload';

export type UseFilePickerModalStateProps = ModalStateProps & FilePickerModalOptions;

export type FilePickerRow = FilePickerItem & {
    /** A file whose type the caller accepts. Folders are never selectable: they only open. */
    isSelectable: boolean;
    isSelected: boolean;
    /** Selectable, but the selection is already at `maxItems`. */
    isLimitReached: boolean;
};

/**
 * While loading, `rows` already holds what the SDK returned so far: the list shows it like the Drive explorer.
 * `incomplete`: some items failed to load, the others are listed.
 */
type FilePickerListing =
    | { status: 'loading' | 'loaded'; rows: FilePickerRow[]; incomplete?: boolean }
    | { status: 'error' };

type Items = { status: 'loading' | 'loaded'; items: FilePickerItem[]; incomplete?: boolean } | { status: 'error' };

// Nodes come one by one: the first ones show at once, the next ones in batches, so a big folder doesn't render
// on every node.
const BATCH_MS = 100;

type History = { entries: FilePickerPath[]; index: number };

const rootPath = (location: FilePickerLocation): FilePickerPath => ({ location, crumbs: [] });

// Opening the same folder again makes a new path object, so paths are compared by what they point to.
const isSameFolder = (a: FilePickerPath, b: FilePickerPath) =>
    a.location === b.location &&
    a.crumbs.length === b.crumbs.length &&
    a.crumbs.every((crumb, index) => crumb.uid === b.crumbs[index].uid);

// Built field by field so that internal fields, like the revision, never reach the caller.
const toPickedFile = ({
    uid,
    name,
    mediaType,
    size,
    modificationTime,
    hasSignatureIssues,
}: PickedFile): PickedFile => ({
    uid,
    name,
    mediaType,
    size,
    modificationTime,
    hasSignatureIssues,
});

/** A picked file as the picker keeps it: with its revision, so the selected list shows its thumbnail. */
type SelectedFile = PickedFile & { revisionUid?: string };

const toSelectedFile = (item: FilePickerItem): SelectedFile => ({
    ...toPickedFile(item),
    revisionUid: item.revisionUid,
});

/** Adds files to a selection, up to `maxItems`. */
const addPickedUpToLimit = (next: Map<string, SelectedFile>, items: FilePickerItem[], maxItems: number | undefined) => {
    for (const item of items) {
        if (maxItems !== undefined && next.size >= maxItems && !next.has(item.uid)) {
            break;
        }
        next.set(item.uid, toSelectedFile(item));
    }
    return next;
};

export const useFilePickerModalState = ({
    title,
    multiple = true,
    maxItems,
    accept,
    onPick,
    onClose,
    ...modalProps
}: UseFilePickerModalStateProps) => {
    const [history, setHistory] = useState<History>({
        entries: [rootPath(FilePickerLocation.MyFiles)],
        index: 0,
    });
    const path = history.entries[history.index];

    const [items, setItems] = useState<Items>({ status: 'loading', items: [] });
    const [reloadCount, setReloadCount] = useState(0);
    const [sort, setSort] = useState<FilePickerSort>({ field: 'name', direction: 'asc' });
    const [selection, setSelection] = useState<Map<string, SelectedFile>>(() => new Map());
    // The selection as it is when the user confirms: the confirm dialog keeps the callbacks of the render that opened
    // it, and a file may be picked by an upload that ends while the dialog is open.
    const selectionRef = useRef(selection);
    useEffect(() => {
        selectionRef.current = selection;
    }, [selection]);

    useEffect(() => {
        const controller = new AbortController();
        let pending: FilePickerItem[] = [];
        let timer: ReturnType<typeof setTimeout> | undefined;

        const flush = () => {
            timer = undefined;
            const batch = pending;
            pending = [];
            setItems((current) => {
                if (current.status === 'error') {
                    return current;
                }
                // An upload may have added a file of this folder while it still streams.
                const known = new Set(current.items.map(({ uid }) => uid));
                return { ...current, items: [...current.items, ...batch.filter(({ uid }) => !known.has(uid))] };
            });
        };

        setItems({ status: 'loading', items: [] });
        void (async () => {
            try {
                for await (const item of iteratePickerItems(getDrive(), path, controller.signal)) {
                    if (controller.signal.aborted) {
                        return;
                    }
                    pending.push(item);
                    timer ??= setTimeout(flush, BATCH_MS);
                }
                if (controller.signal.aborted) {
                    return;
                }
                clearTimeout(timer);
                flush();
                setItems((current) => (current.status === 'error' ? current : { ...current, status: 'loaded' }));
            } catch (error) {
                clearTimeout(timer);
                if (controller.signal.aborted) {
                    return;
                }
                handleSdkError(error, {
                    fallbackMessage: c('Error').t`Failed to load files`,
                    showNotification: false,
                });
                // The listing goes on after a failed batch and throws at the end: what loaded stays usable, like the
                // Drive app's folders, with a note that some items are missing. Nothing loaded: the folder failed.
                flush();
                setItems((current) =>
                    current.status !== 'error' && current.items.length > 0
                        ? { ...current, status: 'loaded', incomplete: true }
                        : { status: 'error' }
                );
            }
        })();
        return () => {
            controller.abort();
            clearTimeout(timer);
        };
    }, [path, reloadCount]);

    const navigate = useCallback((next: FilePickerPath) => {
        setHistory(({ entries, index }) => ({
            entries: [...entries.slice(0, index + 1), next],
            index: index + 1,
        }));
    }, []);

    const openFolder = (item: FilePickerItem) => {
        if (item.type !== NodeType.Folder) {
            return;
        }
        navigate({ location: path.location, crumbs: [...path.crumbs, { uid: item.uid, name: item.name }] });
    };

    /** Goes to a crumb of the current path: -1 for the location root. */
    const goToCrumb = (crumbIndex: number) => {
        if (crumbIndex === path.crumbs.length - 1) {
            return;
        }
        navigate({ location: path.location, crumbs: path.crumbs.slice(0, crumbIndex + 1) });
    };

    const changeLocation = (location: FilePickerLocation) => {
        if (location === path.location && path.crumbs.length === 0) {
            return;
        }
        navigate(rootPath(location));
    };

    const canGoBack = history.index > 0;
    const canGoForward = history.index < history.entries.length - 1;
    const goBack = () => setHistory((h) => ({ ...h, index: Math.max(0, h.index - 1) }));
    const goForward = () => setHistory((h) => ({ ...h, index: Math.min(h.entries.length - 1, h.index + 1) }));

    const changeSort = (field: FilePickerSortField) => {
        setSort((current) =>
            current.field === field
                ? { field, direction: current.direction === 'asc' ? 'desc' : 'asc' }
                : { field, direction: 'asc' }
        );
    };

    const isLimitReached = multiple && maxItems !== undefined && selection.size >= maxItems;

    const listing: FilePickerListing = useMemo(() => {
        if (items.status === 'error') {
            return items;
        }
        // Like the Figma, files `accept` rejects stay listed: the views dim them with "Not supported".
        const rows = sortPickerItems(items.items, sort).map((item) => {
            const isSelectable = item.type === NodeType.File && isFileAccepted(item, accept);
            const isSelected = selection.has(item.uid);
            return {
                ...item,
                isSelectable,
                isSelected,
                isLimitReached: isSelectable && !isSelected && isLimitReached,
            };
        });
        return { status: items.status, rows, incomplete: items.incomplete };
    }, [items, sort, selection, accept, isLimitReached]);

    const selectableRows = listing.status === 'error' ? [] : listing.rows.filter((row) => row.isSelectable);

    // Where a Shift range starts: the last file picked by a plain or Ctrl/Cmd click, like the Drive explorer.
    const rangeAnchorRef = useRef<string | undefined>(undefined);

    const addUpToLimit = (next: Map<string, SelectedFile>, items: FilePickerItem[]) =>
        addPickedUpToLimit(next, items, maxItems);

    /** Adds or removes one file: the checkbox, Space, and Ctrl/Cmd + click. */
    const toggleItem = (row: FilePickerRow) => {
        if (!row.isSelectable) {
            return;
        }
        rangeAnchorRef.current = row.uid;
        setSelection((current) => {
            if (current.has(row.uid)) {
                const next = new Map(current);
                next.delete(row.uid);
                return next;
            }
            if (!multiple) {
                return new Map([[row.uid, toSelectedFile(row)]]);
            }
            return addUpToLimit(new Map(current), [row]);
        });
    };

    /**
     * A plain click: picks only this file of the open folder, like the Drive explorer. Files picked in other
     * folders stay picked, since the picker keeps the selection while browsing.
     */
    const selectItem = (row: FilePickerRow) => {
        if (!row.isSelectable) {
            return;
        }
        rangeAnchorRef.current = row.uid;
        setSelection((current) => {
            if (!multiple) {
                return new Map([[row.uid, toSelectedFile(row)]]);
            }
            const next = new Map(current);
            selectableRows.forEach((other) => next.delete(other.uid));
            return addUpToLimit(next, [row]);
        });
    };

    /** Shift + click: picks the files of the open folder from the last clicked one to this one. */
    const selectRange = (row: FilePickerRow) => {
        const anchorIndex = selectableRows.findIndex((other) => other.uid === rangeAnchorRef.current);
        const index = selectableRows.findIndex((other) => other.uid === row.uid);
        if (!multiple || anchorIndex < 0 || index < 0) {
            selectItem(row);
            return;
        }
        const [start, end] = anchorIndex < index ? [anchorIndex, index] : [index, anchorIndex];
        // The range is counted from its anchor, so a limit keeps the files closest to the anchor.
        const range = selectableRows.slice(start, end + 1);
        const ordered = anchorIndex < index ? range : range.reverse();
        setSelection((current) => {
            const next = new Map(current);
            selectableRows.forEach((other) => next.delete(other.uid));
            return addUpToLimit(next, ordered);
        });
    };

    // The open path, read by upload callbacks that end after the user moved on.
    const pathRef = useRef(path);
    useEffect(() => {
        pathRef.current = path;
    }, [path]);

    /**
     * An uploaded file joins the list in place, without reloading the folder, if the user is still in it. It is
     * picked right away, like Lumo's Drive browser did, if `accept` and the limit allow it.
     */
    const addUploaded = useCallback(
        (item: FilePickerItem, uploadedFrom: FilePickerPath) => {
            if (isSameFolder(uploadedFrom, pathRef.current)) {
                setItems((current) =>
                    current.status === 'error'
                        ? current
                        : { ...current, items: [...current.items.filter(({ uid }) => uid !== item.uid), item] }
                );
            }
            if (item.type !== NodeType.File || !isFileAccepted(item, accept)) {
                return;
            }
            setSelection((current) =>
                multiple
                    ? addPickedUpToLimit(new Map(current), [item], maxItems)
                    : new Map([[item.uid, toSelectedFile(item)]])
            );
        },
        [accept, multiple, maxItems]
    );
    const {
        blockedReason: uploadBlockedReason,
        hasUploadsInProgress,
        uploadingCount,
        progress: uploadProgress,
        isDone: isUploadDone,
        upload,
        cancelUploads,
    } = useFilePickerUpload({
        path,
        onUploaded: addUploaded,
    });

    /** Loads a file's thumbnail through the shared thumbnails module, read back with `useThumbnail(revisionUid)`. */
    const loadRowThumbnail = useCallback((row: FilePickerRow) => {
        if (row.type === NodeType.File && row.revisionUid) {
            loadThumbnail(getDrive(), { nodeUid: row.uid, revisionUid: row.revisionUid });
        }
    }, []);

    /** Adds every selectable file of the open folder, up to the limit. Clearing is `clearFolderSelection`. */
    const selectAllInFolder = () => {
        setSelection((current) => addUpToLimit(new Map(current), selectableRows));
    };

    const removeSelected = (uid: string) => {
        setSelection((current) => {
            const next = new Map(current);
            next.delete(uid);
            return next;
        });
    };

    const clearSelection = () => setSelection(new Map());

    /**
     * Clears the files picked in the open folder only: a click on the list's empty space. Escape doesn't: the modal
     * handles it first and closes the picker.
     */
    const clearFolderSelection = () => {
        setSelection((current) => {
            const next = new Map(current);
            selectableRows.forEach((row) => next.delete(row.uid));
            return next;
        });
    };

    const [confirmModal, showConfirmModal] = useConfirmActionModal();

    // Uploads still running, or still being started, when the picker goes away would end unseen (no row, no error):
    // the user decides.
    const afterStoppingUploads = (action: () => void) => {
        if (!hasUploadsInProgress) {
            action();
            return;
        }
        void showConfirmModal({
            title: c('Title').t`Stop uploading?`,
            message: c('Info').t`Files still uploading will be cancelled.`,
            submitText: c('Action').t`Stop uploading`,
            cancelText: c('Action').t`Keep uploading`,
            onSubmit: async () => {
                cancelUploads();
                action();
            },
        });
    };

    // While the host's `onPick` runs: Add shows a loader, and a second click doesn't call it again.
    const [isPicking, setPicking] = useState(false);
    const isPickingRef = useRef(false);
    // Aborted when the picker is closed while `onPick` runs, so the host stops its work and the late result is ignored.
    const pickControllerRef = useRef<AbortController>(undefined);
    useEffect(() => () => pickControllerRef.current?.abort(), []);

    const submit = () => {
        if (!selection.size || isPickingRef.current) {
            return;
        }
        afterStoppingUploads(async () => {
            const controller = new AbortController();
            pickControllerRef.current = controller;
            isPickingRef.current = true;
            setPicking(true);
            try {
                await onPick([...selectionRef.current.values()].map(toPickedFile), { signal: controller.signal });
            } catch {
                // Closed meanwhile: the user left, so there is nothing to tell. `onClose` is shared with a picker the
                // user may have opened again since, so it must not run either.
                if (controller.signal.aborted) {
                    return;
                }
                // The host's own error is not reported: its message may hold file names (S4), and the host owns it.
                // The picker stays open with the picks, so that the user can try again.
                getNotificationsManager().createNotification({
                    type: 'error',
                    text: c('Error').t`Failed to add the files. Try again.`,
                });
                isPickingRef.current = false;
                setPicking(false);
                return;
            } finally {
                // Done: closing or unmounting from here on must not abort what the host started after it resolved.
                if (pickControllerRef.current === controller) {
                    pickControllerRef.current = undefined;
                }
            }
            if (!controller.signal.aborted) {
                // The modal can stay mounted if it is opened again during its exit animation: start clean.
                isPickingRef.current = false;
                setPicking(false);
                onClose();
            }
        });
    };

    const close = () =>
        afterStoppingUploads(() => {
            pickControllerRef.current?.abort();
            // The modal can stay mounted if it is opened again during its exit animation: start clean. The aborted
            // pick does not reset this itself, as a newer pick may be running by then.
            isPickingRef.current = false;
            setPicking(false);
            onClose();
        });

    return {
        title: title ?? c('Title').t`Add files from ${DRIVE_APP_NAME}`,
        multiple,
        maxItems: multiple ? maxItems : undefined,
        path,
        listing,
        sort,
        selectedFiles: [...selection.values()],
        canGoBack,
        canGoForward,
        goBack,
        goForward,
        openFolder,
        goToCrumb,
        changeLocation,
        changeSort,
        toggleItem,
        selectItem,
        selectRange,
        loadRowThumbnail,
        selectAllInFolder,
        removeSelected,
        clearSelection,
        clearFolderSelection,
        retry: () => setReloadCount((count) => count + 1),
        accept,
        uploadBlockedReason,
        uploadingCount,
        uploadProgress,
        isUploadDone,
        upload,
        submit,
        isPicking,
        onClose: close,
        // Rendered by FilePickerModal, next to the views.
        confirmModal,
        ...modalProps,
    };
};

export type FilePickerModalState = ReturnType<typeof useFilePickerModalState>;
