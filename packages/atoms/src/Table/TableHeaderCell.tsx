import type { ReactNode, ThHTMLAttributes } from 'react';

import { IcArrowUp } from '@proton/icons/icons/IcArrowUp';
import { SORT_DIRECTION } from '@proton/shared/lib/constants';

import { CircleLoader } from '../CircleLoader/CircleLoader';

import './TableHeaderCell.scss';

interface Props extends ThHTMLAttributes<HTMLTableCellElement> {
    children?: ReactNode;
    direction?: SORT_DIRECTION;
    isLoading?: boolean;
    onSort?: () => void;
}

export const TableHeaderCell = ({
    children,
    direction,
    isLoading,
    onSort,
    'aria-sort': ariaSort,
    'aria-busy': ariaBusy,
    ...rest
}: Props) => {
    const isAscending = direction === SORT_DIRECTION.ASC;
    const sort = isAscending ? 'ascending' : 'descending';

    const content = onSort ? (
        <button type="button" className="flex-nowrap inline-flex items-center table-header-cell-hover" onClick={onSort}>
            <span className="mr-1">{children}</span>
            {direction && (
                <IcArrowUp
                    size={4}
                    aria-hidden="true"
                    className={`mr-1 shrink-0 ${isAscending ? '' : 'rotateX-180'}`}
                />
            )}
            {isLoading && <CircleLoader size="small" className="shrink-0" aria-hidden="true" srLabelHidden />}
        </button>
    ) : (
        children
    );

    return (
        <th
            scope="col"
            {...rest}
            aria-sort={onSort && direction ? sort : ariaSort}
            aria-busy={onSort && isLoading ? true : ariaBusy}
        >
            {content}
        </th>
    );
};
