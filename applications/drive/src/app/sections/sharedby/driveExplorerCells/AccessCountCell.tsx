import { c } from 'ttag';

import type { CellDefinitionConfig } from '@proton/drive/components/DriveExplorer/types';
import { nodeTypeComparator, numberComparator, stringComparator, SortField } from '@proton/drive/modules/sorting';
import { SORT_DIRECTION } from '@proton/shared/lib/constants';
import clsx from '@proton/utils/clsx';

import { formatAccessCount } from '../../../utils/formatters';

export interface AccessCountCellProps {
    count?: number;
    className?: string;
}

export function AccessCountCell({ count, className }: AccessCountCellProps) {
    return <span className={clsx('text-pre', className)}>{formatAccessCount(count)}</span>;
}

export const defaultAccessCountCellConfig: CellDefinitionConfig = {
    id: 'accessCount',
    headerText: c('Label').t`# of downloads`,
    className: 'w-1/6',
    sortField: SortField.numberOfInitializedDownloads,
    sortConfig: [
        { field: SortField.numberOfInitializedDownloads, comparator: numberComparator },
        { field: SortField.nodeType, comparator: nodeTypeComparator },
        { field: SortField.name, comparator: stringComparator, direction: SORT_DIRECTION.ASC },
    ],
    testId: 'column-num-accesses',
};
