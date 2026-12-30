import type { HTMLAttributes, ReactNode, ThHTMLAttributes } from 'react';

import type { SORT_DIRECTION } from '@proton/shared/lib/constants';

import { TableHeader } from './TableHeader';
import { TableHeaderCell } from './TableHeaderCell';

interface CellUnsortableProps extends Omit<ThHTMLAttributes<HTMLTableCellElement>, 'content'> {
    content: ReactNode;
    key?: undefined | null | never;
    sorting?: undefined | null | false;
}

interface CellSortableProps<T> extends Omit<ThHTMLAttributes<HTMLTableCellElement>, 'content'> {
    content: ReactNode;
    key: keyof T;
    sorting: boolean;
}

export type CellProps<T = any> = CellUnsortableProps | CellSortableProps<T>;

interface SortingTableHeaderProps<T> extends HTMLAttributes<HTMLTableSectionElement> {
    cells: CellProps<T>[];
    config: {
        key: keyof T;
        direction: SORT_DIRECTION;
    };
    onToggleSort: (key: keyof T) => void;
}

const getCellKey = (key: symbol | string | number | null | undefined, index: number) =>
    typeof key === 'string' || typeof key === 'number' ? `key-${key}` : `index-${index}`;

export const SortingTableHeader = <T extends unknown>({
    cells = [],
    config,
    onToggleSort,
    ...rest
}: SortingTableHeaderProps<T>) => {
    return (
        <TableHeader {...rest}>
            <tr>
                {cells.map(({ content, key, sorting, ...cellProps }, index) => (
                    <TableHeaderCell
                        {...cellProps}
                        key={getCellKey(key, index)}
                        sortButtonAppearance="link"
                        onSort={sorting ? () => onToggleSort(key) : undefined}
                        direction={sorting && config && config.key === key ? config.direction : undefined}
                    >
                        {content}
                    </TableHeaderCell>
                ))}
            </tr>
        </TableHeader>
    );
};
