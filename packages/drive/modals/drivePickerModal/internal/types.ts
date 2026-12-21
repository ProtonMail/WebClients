import type { DrivePickerClient } from '../../../internal/DrivePickerClient';
import type { NodeType } from '../../../sdk';

export enum FilePickerLocation {
    MyFiles = 'my-files',
    SharedWithMe = 'shared-with-me',
    Devices = 'devices',
}

// TODO: add a "Recent" location once the Drive SDK can list recently accessed nodes.
export const FILE_PICKER_LOCATIONS = [
    FilePickerLocation.MyFiles,
    FilePickerLocation.SharedWithMe,
    FilePickerLocation.Devices,
];

/** Why files can't be uploaded into the open folder. */
export enum UploadBlockedReason {
    /** A location root ("Shared with me", "Devices"): a list, not a folder. */
    NotAFolder = 'not-a-folder',
    /** A device's root folder: the Drive app doesn't allow uploads into it either. */
    DeviceRoot = 'device-root',
    Unavailable = 'unavailable',
    /** A folder shared as viewer. */
    ReadOnly = 'read-only',
    /** The role of the folder is still being read. */
    Checking = 'checking',
}

/**
 * A file or folder listed in the picker.
 *
 * `mediaType`, `size` and `modificationTime` of a file are what the uploader claimed: Drive's server does not check
 * them. Never use `size` as a limit; apply limits to the bytes you download.
 */
export type FilePickerItem = {
    uid: string;
    name: string;
    type: NodeType.File | NodeType.Folder;
    /** As claimed by the uploader. */
    mediaType?: string;
    /** Size in bytes, for files only, as claimed by the uploader. */
    size?: number;
    /** As claimed by the uploader, for files. */
    modificationTime: Date;
    /** The active revision of a file, to load its thumbnail. Not returned to the caller. */
    revisionUid?: string;
    /**
     * The key, name or content signature didn't verify, as the Drive explorer flags it with its lock icon. The picker
     * shows the same icon; a host may warn before using the file.
     */
    hasSignatureIssues: boolean;
    /** Shared with the user as viewer: nothing can be added into it. Not returned to the caller. */
    isViewOnly?: boolean;
};

/**
 * A file the user picked, as returned to the caller. Its `mediaType`, `size` and `modificationTime` are what the
 * uploader claimed, not checked by Drive's server: callers must not use `size` as a limit.
 */
export type PickedFile = Omit<FilePickerItem, 'type' | 'revisionUid' | 'isViewOnly'>;

type FilePickerCrumb = {
    uid: string;
    name: string;
};

/** Where the picker is: a location root, then the folders opened from it. */
export type FilePickerPath = {
    location: FilePickerLocation;
    crumbs: FilePickerCrumb[];
};

export type FilePickerSortField = 'name' | 'modificationTime' | 'size';

export type FilePickerSort = {
    field: FilePickerSortField;
    direction: 'asc' | 'desc';
};

export type FilePickerModalOptions = {
    /** Defaults to "Add files from Proton Drive". */
    title?: string;
    /** Allow picking several files. Defaults to `true`. */
    multiple?: boolean;
    /** The most files the user can pick, when `multiple` is on. */
    maxItems?: number;
    /**
     * The files the user can pick, like the `accept` attribute of a file input: extensions (`.pdf`), exact mime
     * types (`application/pdf`) or wildcards (`image/*`). Other files stay listed, dimmed, with "Not supported".
     * All files are accepted when empty.
     */
    accept?: string[];
    /**
     * Called with the picked files when the user confirms. While a returned promise runs, Add shows a loader; the
     * picker closes once it resolves. If it throws or rejects, the picker stays open with the picks and shows a
     * generic error. The picker doesn't report the error: it may hold file names, so the host reports its own.
     *
     * `signal` is aborted when the user closes the picker (Cancel, close, Escape) while the promise runs. Stop the
     * work then: once aborted, the picker ignores the result and the error.
     */
    onPick: (files: PickedFile[], options: { signal: AbortSignal }) => void | Promise<void>;
};

/** The picker in folder mode: browse folders only, and pick the one that is open. */
export type PickedFolder = { uid: string; name: string };

export type FolderPickerModalOptions = {
    title?: string;
    submitLabel?: string;
    /** Defaults to true. */
    allowCreateFolder?: boolean;
    /** Defaults to the root of My files. */
    initialFolderUid?: string;
    /** Hide these nodes from the list. */
    excludedUids?: readonly string[];
    /** Return a localized explanation to prevent confirmation in the open folder. */
    getDisabledReason?: (folder: PickedFolder) => string | undefined;
    /**
     * Called with the open folder when the user confirms, like `onPick` of the file picker: a loader while its promise
     * runs, the picker closes once it resolves, stays open with a generic error if it rejects, and `signal` is aborted
     * if the user closes the picker meanwhile.
     */
    onPick: (folder: PickedFolder, options: { signal: AbortSignal }) => void | Promise<void>;
};

export type DrivePickerModalOptions = { drive: DrivePickerClient } & (
    | (FilePickerModalOptions & { mode: 'file' })
    | (FolderPickerModalOptions & { mode: 'folder' })
);
