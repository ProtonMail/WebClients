import type { ReactNode, ThHTMLAttributes } from 'react';

import { IcArrowUp } from '@proton/icons/icons/IcArrowUp';
import { IcChevronDown } from '@proton/icons/icons/IcChevronDown';
import { SORT_DIRECTION } from '@proton/shared/lib/constants';

import { CircleLoader } from '../CircleLoader/CircleLoader';

import './TableHeaderCell.scss';

interface Props extends ThHTMLAttributes<HTMLTableCellElement> {
    children?: ReactNode;
    direction?: SORT_DIRECTION;
    isLoading?: boolean;
    onSort?: () => void;
    /** Retains the link and adjacent chevron used by compact sorting headers. */
    sortButtonAppearance?: 'default' | 'link';
}

export const TableHeaderCell = ({
    children,
    direction,
    isLoading,
    onSort,
    sortButtonAppearance = 'default',
    'aria-sort': ariaSort,
    'aria-busy': ariaBusy,
    ...rest
}: Props) => {
    const isAscending = direction === SORT_DIRECTION.ASC;
    const sort = isAscending ? 'ascending' : 'descending';

    let content = children;
    if (onSort) {
        const isLink = sortButtonAppearance === 'link';
        const sortButton = (
            <button
                type="button"
                className={isLink ? 'link mr-2' : 'flex-nowrap inline-flex items-center table-header-cell-hover'}
                onClick={onSort}
            >
                {isLink ? children : <span className="mr-1">{children}</span>}
                {!isLink && direction && (
                    <IcArrowUp
                        size={4}
                        aria-hidden="true"
                        className={`mr-1 shrink-0 ${isAscending ? '' : 'rotateX-180'}`}
                    />
                )}
                {isLoading && <CircleLoader size="small" className="shrink-0" aria-hidden="true" srLabelHidden />}
            </button>
        );

        content = isLink ? (
            <div className="flex-nowrap inline-flex *:self-center">
                {sortButton}
                {direction && (
                    <IcChevronDown aria-hidden="true" className={`shrink-0 ${isAscending ? 'rotateX-180' : ''}`} />
                )}
            </div>
        ) : (
            sortButton
        );
    }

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
