import { type SortConfig, SortField, sortItems, stringComparator } from '@proton/drive/modules/sorting';
import type { SORT_DIRECTION } from '@proton/shared/lib/constants';

import type { StoreDevice } from './useDevices.store';

export const DEVICES_SORT_CONFIG: SortConfig = [{ field: SortField.name, comparator: stringComparator }];

function getDeviceSortValue(item: StoreDevice, field: SortField) {
    if (field === SortField.name) {
        return item.name;
    }
    return undefined;
}

export function sortDeviceItems(items: StoreDevice[], sortConfig: SortConfig, direction: SORT_DIRECTION): string[] {
    return sortItems(items, sortConfig, direction, getDeviceSortValue, (item) => item.uid);
}
