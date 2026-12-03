import { c } from 'ttag';

import type { CellDefinitionConfig } from '@proton/drive/components/DriveExplorer/types';
import { dateComparator, stringComparator, SortField } from '@proton/drive/modules/sorting';
import { SORT_DIRECTION } from '@proton/shared/lib/constants';

export const deletedTimeCellConfig: CellDefinitionConfig = {
    id: 'deleted',
    headerText: c('Label').t`Deleted`,
    className: 'w-1/6',
    sortField: SortField.trashedTime,
    sortConfig: [
        { field: SortField.trashedTime, comparator: dateComparator },
        { field: SortField.name, comparator: stringComparator, direction: SORT_DIRECTION.ASC },
    ],
    testId: 'column-deleted',
};
