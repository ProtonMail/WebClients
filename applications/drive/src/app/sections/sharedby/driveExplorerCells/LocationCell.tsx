import { c } from 'ttag';

import type { CellDefinitionConfig } from '@proton/drive/components/DriveExplorer/types';
import { IcTrash } from '@proton/icons/icons/IcTrash';
import clsx from '@proton/utils/clsx';

export interface LocationCellProps {
    location: string;
    isTrashed?: boolean;
    className?: string;
}

export function LocationCell({ location, isTrashed = false, className }: LocationCellProps) {
    return (
        <div title={location} className={clsx('text-ellipsis', className)}>
            <span className="text-pre">
                {isTrashed && <IcTrash className="mr-1" />}
                {location}
            </span>
        </div>
    );
}

export const defaultLocationCellConfig: CellDefinitionConfig = {
    id: 'location',
    headerText: c('Label').t`Location`,
    className: 'w-1/5',
    testId: 'column-location',
};
