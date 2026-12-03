import { c } from 'ttag';

import type { CellDefinitionConfig } from '@proton/drive/components/DriveExplorer/types';
import { SortField, stringComparator } from '@proton/drive/modules/sorting';
import clsx from '@proton/utils/clsx';

export interface LocationCellProps {
    location: string;
    className?: string;
}

export function LocationCell({ location, className }: LocationCellProps) {
    return (
        <div title={location} className={clsx('text-ellipsis', className)}>
            <span className="text-pre">{location}</span>
        </div>
    );
}

export const defaultLocationCellConfig: CellDefinitionConfig = {
    id: 'location',
    headerText: c('Label').t`Location`,
    className: 'w-1/5',
    testId: 'column-location',
    sortField: SortField.location,
    sortConfig: [{ field: SortField.location, comparator: stringComparator }],
};
