import { SORT_DIRECTION } from '@proton/shared/lib/constants';

import {
    type SortConfig,
    SortField,
    dateComparator,
    nodeTypeComparator,
    numberComparator,
    sortItems,
    stringComparator,
} from '../../../modules/sorting';
import type { FilePickerItem, FilePickerSort, FilePickerSortField } from './types';

// Like the Drive explorer: folders first whatever the direction, ties by name ascending.
const FOLDERS_FIRST = { field: SortField.nodeType, comparator: nodeTypeComparator, direction: SORT_DIRECTION.ASC };
const BY_NAME_ASC = { field: SortField.name, comparator: stringComparator, direction: SORT_DIRECTION.ASC };

export const SORT_FIELDS: Record<FilePickerSortField, SortField> = {
    name: SortField.name,
    modificationTime: SortField.modificationTime,
    size: SortField.size,
};

export const SORT_CONFIGS: Record<FilePickerSortField, SortConfig> = {
    name: [FOLDERS_FIRST, { field: SortField.name, comparator: stringComparator }],
    modificationTime: [FOLDERS_FIRST, { field: SortField.modificationTime, comparator: dateComparator }, BY_NAME_ASC],
    size: [FOLDERS_FIRST, { field: SortField.size, comparator: numberComparator }, BY_NAME_ASC],
};

const getValue = (item: FilePickerItem, field: SortField) => {
    switch (field) {
        case SortField.nodeType:
            return item.type;
        case SortField.name:
            return item.name;
        case SortField.modificationTime:
            return item.modificationTime;
        case SortField.size:
            return item.size ?? 0;
        default:
            return undefined;
    }
};

/** Sorts through the shared sorting module, with the Drive explorer's rules. */
export const sortPickerItems = (items: FilePickerItem[], { field, direction }: FilePickerSort): FilePickerItem[] => {
    const byUid = new Map(items.map((item) => [item.uid, item]));
    const uids = sortItems(
        items,
        SORT_CONFIGS[field],
        direction === 'asc' ? SORT_DIRECTION.ASC : SORT_DIRECTION.DESC,
        getValue,
        (item) => item.uid
    );
    return uids.flatMap((uid) => byUid.get(uid) ?? []);
};
