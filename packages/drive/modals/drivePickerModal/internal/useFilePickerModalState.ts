import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { c } from 'ttag';

import { useConfirmActionModal } from '@proton/components/components/confirmActionModal/ConfirmActionModal';
import type { ModalStateProps } from '@proton/components/components/modalTwo/useModalState';
import { DRIVE_APP_NAME } from '@proton/shared/lib/constants';
import { rtlSanitize } from '@proton/shared/lib/helpers/string';

import { handleSdkError } from '../../../legacy/errorHandling';
import { BusDriverEventName, getBusDriver } from '../../../modules/busDriver';
import { getEllipsedName } from '../../../modules/intl';
import { getNotificationsManager } from '../../../modules/notifications';
import { loadThumbnail } from '../../../modules/thumbnails';
import { validateNodeName } from '../../../modules/validation';
import { NodeType } from '../../../sdk';
import { FolderBlockedReason, getFolderBlockedReason, getFolderPath } from './folderPickerRules';
import { isFileAccepted } from './isFileAccepted';
import { iteratePickerItems } from './iteratePickerItems';
import { getFolderBlockedLabel, getLocationLabel } from './labels';
import { sortPickerItems } from './sortPickerItems';
import type {
    FilePickerItem,
    FilePickerPath,
    FilePickerSort,
    FilePickerSortField,
    PickedFile,
    DrivePickerModalOptions,
} from './types';
import { FILE_PICKER_LOCATIONS, FilePickerLocation } from './types';
import { useFilePickerUpload } from './useFilePickerUpload';

/** Where folder mode opens and what it allows, when the host has to read it from Drive first. */
export type FolderScope = {
    /** Defaults to the root of My files. */
    initial?: FilePickerPath;
    /** Defaults to every location. */
    locations?: FilePickerLocation[];
    /** Return a localized explanation to prevent confirmation in the open folder. */
    getDisabledReason?: (path: FilePickerPath) => string | undefined;
};

/** For `onPick` to reject with when it has already told the user why: the picker stays open, with no error of its own. */
export class ReportedPickError extends Error {}

export type UseFilePickerModalStateProps = ModalStateProps &
    DrivePickerModalOptions & {
        resolveScope?: (rootUid: string, signal: AbortSignal) => Promise<FolderScope>;
        /** Let the user pick a computer's root folder, which can't receive uploads. */
        allowDeviceRoot?: boolean;
    };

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
    onClose,
    open,
    onExit,
    drive,
    resolveScope,
    allowDeviceRoot,
    ...options
}: UseFilePickerModalStateProps) => {
    const folderOptions = options.mode === 'folder' ? options : undefined;
    const fileOptions = options.mode === 'folder' ? undefined : options;
    const maxItems = fileOptions?.maxItems;
    const accept = fileOptions?.accept;
    // Folder mode picks the open folder: no file is ever selected.
    const multiple = fileOptions ? (fileOptions.multiple ?? true) : false;
    const excludedUids = folderOptions?.excludedUids;
    const initialFolderUid = folderOptions?.initialFolderUid;
    const getDisabledReason = folderOptions?.getDisabledReason;
    const isFolderMode = Boolean(folderOptions);

    const [history, setHistory] = useState<History>({
        entries: [rootPath(FilePickerLocation.MyFiles)],
        index: 0,
    });
    const path = history.entries[history.index];

    const [scope, setScope] = useState<FolderScope>();
    const [isStarted, setStarted] = useState(!resolveScope && !initialFolderUid && !getDisabledReason);
    const [myFilesRootUid, setMyFilesRootUid] = useState<string>();
    useEffect(() => {
        if (!resolveScope && !initialFolderUid && !getDisabledReason) {
            return;
        }
        const controller = new AbortController();
        const start = async () => {
            const root = await drive.getMyFilesRootFolder();
            const resolved = await resolveScope?.(root.uid, controller.signal);
            const initial =
                resolved?.initial ??
                (initialFolderUid
                    ? await getFolderPath(drive, initialFolderUid, root.uid, controller.signal)
                    : rootPath(FilePickerLocation.MyFiles));
            if (controller.signal.aborted) {
                return;
            }
            const entries = Array.from({ length: initial.crumbs.length + 1 }, (_, index) => ({
                location: initial.location,
                crumbs: initial.crumbs.slice(0, index),
            }));
            setScope(resolved);
            setMyFilesRootUid(root.uid);
            setHistory({ entries, index: entries.length - 1 });
            setStarted(true);
        };
        void start().catch((error) => {
            if (!controller.signal.aborted) {
                handleSdkError(error, { fallbackMessage: c('Error').t`Failed to open folder` });
                onClose();
            }
        });
        return () => controller.abort();
    }, [drive, initialFolderUid, getDisabledReason, onClose, resolveScope]);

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
        if (!isStarted) {
            return;
        }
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
                for await (const item of iteratePickerItems(drive, path, controller.signal)) {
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
    }, [drive, path, reloadCount, isStarted]);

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

    // Exclusions affect folder browsing only.
    const hiddenUids = useMemo(() => new Set(excludedUids), [excludedUids]);
    const hasHiddenItems = items.status !== 'error' && items.items.some(({ uid }) => hiddenUids.has(uid));

    const baseListing: FilePickerListing = useMemo(() => {
        if (items.status === 'error') {
            return items;
        }
        const listed = isFolderMode
            ? items.items.filter((item) => item.type === NodeType.Folder && !hiddenUids.has(item.uid))
            : items.items;
        // Like the Figma, files `accept` rejects stay listed: the views dim them with "Not supported".
        const rows = sortPickerItems(listed, sort).map((item) => {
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
    }, [items, sort, selection, accept, isLimitReached, isFolderMode, hiddenUids]);

    const selectableRows = baseListing.status === 'error' ? [] : baseListing.rows.filter((row) => row.isSelectable);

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
        drive,
        path,
        onUploaded: addUploaded,
    });

    const folderBlockedReason = folderOptions
        ? getFolderBlockedReason(uploadBlockedReason, allowDeviceRoot)
        : undefined;
    const currentFolder =
        path.crumbs.at(-1) ??
        (myFilesRootUid && path.location === FilePickerLocation.MyFiles
            ? { uid: myFilesRootUid, name: getLocationLabel(FilePickerLocation.MyFiles) }
            : undefined);
    const blockedLabel =
        getFolderBlockedLabel(folderBlockedReason) ??
        scope?.getDisabledReason?.(path) ??
        (currentFolder && getDisabledReason?.(currentFolder));
    const allowCreateFolder = isFolderMode && folderOptions?.allowCreateFolder !== false;
    const canCreateFolder = allowCreateFolder && isStarted && !folderBlockedReason;

    // A folder inside a view-only folder is view only too: only a share root carries the user's role.
    const isOpenFolderViewOnly = folderBlockedReason === FolderBlockedReason.ViewOnly;
    const listing: FilePickerListing = useMemo(() => {
        if (!isOpenFolderViewOnly || baseListing.status === 'error') {
            return baseListing;
        }
        return { ...baseListing, rows: baseListing.rows.map((row) => ({ ...row, isViewOnly: true })) };
    }, [baseListing, isOpenFolderViewOnly]);

    // Open newly created folders so the user can confirm the destination.
    const [isNamingFolder, setNamingFolder] = useState(false);
    const [isCreatingFolder, setCreatingFolder] = useState(false);
    useEffect(() => setNamingFolder(false), [path]);
    const createFolder = async (typedName: string) => {
        const name = typedName.trim();
        if (validateNodeName(name) || isCreatingFolder || !canCreateFolder) {
            return;
        }
        const createdIn = path;
        setCreatingFolder(true);
        try {
            const parentUid = createdIn.crumbs.at(-1)?.uid ?? (await drive.getMyFilesRootFolder()).uid;
            const folder = await drive.createFolder(parentUid, name);
            // Like the create folder modal: the Drive app lists it at once.
            await getBusDriver().emit(
                {
                    type: BusDriverEventName.CREATED_NODES,
                    items: [
                        { uid: folder.uid, parentUid: folder.parentUid, isShared: folder.isShared, isTrashed: false },
                    ],
                },
                drive
            );
            const ellipsedName = getEllipsedName(name);
            getNotificationsManager().createNotification({
                type: 'success',
                text: c('Notification').t`"${ellipsedName}" created successfully`,
            });
            setNamingFolder(false);
            if (isSameFolder(createdIn, pathRef.current)) {
                navigate({
                    location: createdIn.location,
                    crumbs: [...createdIn.crumbs, { uid: folder.uid, name: rtlSanitize(name) }],
                });
            }
        } catch (error) {
            handleSdkError(error, { fallbackMessage: c('Error').t`Failed to create folder` });
        } finally {
            setCreatingFolder(false);
        }
    };

    /** Loads a file's thumbnail through the shared thumbnails module, read back with `useThumbnail(revisionUid)`. */
    const loadRowThumbnail = useCallback(
        (row: FilePickerRow) => {
            if (row.type === NodeType.File && row.revisionUid) {
                loadThumbnail(drive, { nodeUid: row.uid, revisionUid: row.revisionUid });
            }
        },
        [drive]
    );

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

    // Do not confirm until the initial destination and permissions are known.
    const canSubmit = folderOptions
        ? isStarted && !folderBlockedReason && !blockedLabel && !isNamingFolder
        : selection.size > 0;

    const pick = async (signal: AbortSignal) => {
        if (folderOptions) {
            const folder = currentFolder ?? {
                uid: (await drive.getMyFilesRootFolder()).uid,
                name: getLocationLabel(FilePickerLocation.MyFiles),
            };
            if (!signal.aborted) {
                await folderOptions.onPick({ uid: folder.uid, name: folder.name }, { signal });
            }
        } else if (fileOptions) {
            await fileOptions.onPick([...selectionRef.current.values()].map(toPickedFile), { signal });
        }
    };

    const submit = () => {
        if (!canSubmit || isPickingRef.current) {
            return;
        }
        afterStoppingUploads(async () => {
            const controller = new AbortController();
            pickControllerRef.current = controller;
            isPickingRef.current = true;
            setPicking(true);
            try {
                await pick(controller.signal);
            } catch (error) {
                // Closed meanwhile: the user left, so there is nothing to tell. `onClose` is shared with a picker the
                // user may have opened again since, so it must not run either.
                if (controller.signal.aborted) {
                    return;
                }
                // The host's own error is not reported: its message may hold file names (S4), and the host owns it.
                // The picker stays open with the picks, so that the user can try again.
                if (!(error instanceof ReportedPickError)) {
                    getNotificationsManager().createNotification({
                        type: 'error',
                        text: folderOptions
                            ? c('Error').t`Something went wrong, please try again later`
                            : c('Error').t`Failed to add the files. Try again.`,
                    });
                }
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

    const defaultTitle = folderOptions ? c('Title').t`Save to folder` : c('Title').t`Add files from ${DRIVE_APP_NAME}`;

    return {
        title: options.title ?? defaultTitle,
        mode: options.mode,
        locations: resolveScope && !scope ? [] : (scope?.locations ?? FILE_PICKER_LOCATIONS),
        folderSubmitLabel: folderOptions?.submitLabel ?? c('Action').t`Save here`,
        blockedLabel,
        allowCreateFolder,
        canSubmit,
        hasHiddenItems,
        isNamingFolder,
        isCreatingFolder,
        canCreateFolder: canCreateFolder && !isNamingFolder,
        startNewFolder: () => setNamingFolder(true),
        cancelNewFolder: () => setNamingFolder(false),
        createFolder,
        getFolderNameError: (name: string) => validateNodeName(name.trim()),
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
        open,
        onExit,
    };
};

export type FilePickerModalState = ReturnType<typeof useFilePickerModalState>;
