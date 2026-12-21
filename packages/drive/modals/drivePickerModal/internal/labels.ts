import { c, msgid } from 'ttag';

import humanSize from '@proton/shared/lib/helpers/humanSize';

import { FolderBlockedReason } from './folderPickerRules';
import type { FilePickerSortField } from './types';
import { FilePickerLocation } from './types';

/** The columns the list can be sorted by, in the order the sort menu shows them. */
export const FILE_PICKER_SORT_FIELDS: FilePickerSortField[] = ['name', 'modificationTime', 'size'];

export const getLocationLabel = (location: FilePickerLocation) => {
    switch (location) {
        case FilePickerLocation.MyFiles:
            return c('Label').t`My files`;
        case FilePickerLocation.SharedWithMe:
            return c('Label').t`Shared with me`;
        case FilePickerLocation.Devices:
            return c('Title').t`Computers`;
    }
};

export const getSortLabel = (field: FilePickerSortField) => {
    switch (field) {
        case 'name':
            return c('Label').t`Name`;
        case 'modificationTime':
            return c('Label').t`Modified`;
        case 'size':
            return c('Label').t`Size`;
    }
};

export const formatSize = (bytes: number | undefined) => (bytes === undefined ? '' : humanSize({ bytes }));

// Same variable name as DriveExplorer's "N selected": one string can't use two names in the same context.
export const getSelectedCountLabel = (selectedCount: number) =>
    c('Info').ngettext(msgid`${selectedCount} selected`, `${selectedCount} selected`, selectedCount);

export const getAddButtonLabel = (count: number) =>
    count === 0 ? c('Action').t`Add` : c('Action').ngettext(msgid`Add ${count} file`, `Add ${count} files`, count);

/** "Up to 5 files", while nothing is picked. */
export const getLimitLabel = (maxItems: number) =>
    c('Info').ngettext(msgid`Up to ${maxItems} file`, `Up to ${maxItems} files`, maxItems);

/** The shorter "Up to 5", next to the selection toggle. */
export const getShortLimitLabel = (maxItems: number) => c('Info').t`Up to ${maxItems}`;

/** "Select up to 5 files", on phone while nothing is picked. */
export const getPhoneLimitLabel = (maxItems: number) =>
    c('Info').ngettext(msgid`Select up to ${maxItems} file`, `Select up to ${maxItems} files`, maxItems);

export const getNotSupportedLabel = () => c('Info').t`Not supported`;

/** Folder mode sorts by name or date: folders have no size. */
export const FOLDER_PICKER_SORT_FIELDS: FilePickerSortField[] = ['name', 'modificationTime'];

/** Shown next to the disabled submit button. Nothing while the folder is being checked. */
export const getFolderBlockedLabel = (reason: FolderBlockedReason | undefined) => {
    switch (reason) {
        case FolderBlockedReason.Unavailable:
            return c('Info').t`Could not check folder permissions`;
        case FolderBlockedReason.NotAFolder:
            return c('Info').t`Open a folder first`;
        case FolderBlockedReason.ViewOnly:
            return c('Info').t`This folder is view only`;
        default:
            return undefined;
    }
};

export const getViewOnlyLabel = () => c('Info').t`View only`;

/** "No other folders here" when the items going to the picked folder were the only ones. */
export const getNoFoldersLabel = (hasHiddenItems: boolean) =>
    hasHiddenItems ? c('Info').t`No other folders here` : c('Info').t`No folders here`;

export const getFolderCountLabel = (count: number) =>
    c('Drive picker').ngettext(msgid`${count} folder`, `${count} folders`, count);

export const getDefaultNewFolderName = () => c('Placeholder').t`New folder`;
