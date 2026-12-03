import { c } from 'ttag';

import type { CellDefinitionConfig } from '@proton/drive/components/DriveExplorer/types';
import { dateComparator, stringComparator, SortField } from '@proton/drive/modules/sorting';
import { SORT_DIRECTION } from '@proton/shared/lib/constants';

export const defaultModifiedTimeCellConfig: CellDefinitionConfig = {
    id: 'modified',
    headerText: c('Label').t`Modified`,
    className: 'w-1/6',
    sortField: SortField.modificationTime,
    sortConfig: [
        { field: SortField.modificationTime, comparator: dateComparator },
        { field: SortField.name, comparator: stringComparator, direction: SORT_DIRECTION.ASC },
    ],
    testId: 'column-modified',
};
