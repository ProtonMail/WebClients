import { nodeTypeComparator, stringComparator, type SortConfig, SortField } from '@proton/drive/modules/sorting';
import { SORT_DIRECTION } from '@proton/shared/lib/constants';

import type { SharedByMeItem } from './useSharedByMe.store';

export const defaultSharedByMeSortConfig: SortConfig = [
    { field: SortField.nodeType, comparator: nodeTypeComparator, direction: SORT_DIRECTION.ASC },
    { field: SortField.name, comparator: stringComparator },
];

export function getSharedByMeSortValue(item: SharedByMeItem, field: SortField) {
    switch (field) {
        case SortField.name:
            return item.name;
        case SortField.nodeType:
            return item.type;
        case SortField.creationTime:
            return item.creationTime;
        case SortField.expirationTime:
            return item.publicLink?.expirationTime;
        case SortField.numberOfInitializedDownloads:
            return item.publicLink?.numberOfInitializedDownloads;
        default:
            return undefined;
    }
}
