import { nodeTypeComparator, stringComparator, type SortConfig, SortField } from '@proton/drive/modules/sorting';
import { SORT_DIRECTION } from '@proton/shared/lib/constants';

import type { TrashItem } from './useTrash.store';

export const defaultTrashSortConfig: SortConfig = [
    { field: SortField.nodeType, comparator: nodeTypeComparator, direction: SORT_DIRECTION.ASC },
    { field: SortField.name, comparator: stringComparator },
];

export function getTrashSortValue(item: TrashItem, field: SortField) {
    switch (field) {
        case SortField.name:
            return item.name;
        case SortField.nodeType:
            return item.type;
        case SortField.size:
            return item.size;
        case SortField.trashedTime:
            return item.trashTime;
        case SortField.modificationTime:
            return item.modificationTime;
        case SortField.location:
            return item.location ?? '';
        default:
            return undefined;
    }
}
