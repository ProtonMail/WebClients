import { c } from 'ttag';

import TimeIntl from '@proton/components/components/time/TimeIntl';
import type { CellDefinitionConfig } from '@proton/drive/components/DriveExplorer/types';
import { dateComparator, nodeTypeComparator, stringComparator, SortField } from '@proton/drive/modules/sorting';
import { SORT_DIRECTION } from '@proton/shared/lib/constants';
import { readableTime } from '@proton/shared/lib/helpers/time';
import { dateLocale } from '@proton/shared/lib/i18n';
import clsx from '@proton/utils/clsx';

import { dateToLegacyTimestamp } from '../../../utils/sdk/legacyTime';

export interface CreatedCellProps {
    time: Date;
    className?: string;
}

export function CreatedCell({ time, className }: CreatedCellProps) {
    return (
        <span
            className={clsx('text-pre', className)}
            title={readableTime(dateToLegacyTimestamp(time), {
                locale: dateLocale,
                format: 'PP',
            })}
        >
            <TimeIntl
                options={{
                    year: 'numeric',
                    day: 'numeric',
                    month: 'short',
                    hour: 'numeric',
                    minute: 'numeric',
                }}
            >
                {dateToLegacyTimestamp(time)}
            </TimeIntl>
        </span>
    );
}

export const defaultCreatedCellConfig: CellDefinitionConfig = {
    id: 'created',
    headerText: c('Label').t`Created`,
    className: 'w-1/6',
    sortField: SortField.creationTime,
    sortConfig: [
        { field: SortField.creationTime, comparator: dateComparator },
        { field: SortField.nodeType, comparator: nodeTypeComparator },
        { field: SortField.name, comparator: stringComparator, direction: SORT_DIRECTION.ASC },
    ],
    testId: 'column-share-created',
};
