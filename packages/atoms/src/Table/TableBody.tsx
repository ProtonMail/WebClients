import { type CSSProperties, type ReactNode, type RefObject, forwardRef } from 'react';

import { TableRowBusy } from './TableRowBusy';

interface Props {
    children: ReactNode;
    colSpan?: number;
    loading?: boolean;
    style?: CSSProperties;
    ref?: RefObject<HTMLTableSectionElement | null>;
}

export const TableBody = forwardRef<HTMLTableSectionElement, Props>(
    ({ children, loading = false, colSpan, ...rest }, ref) => {
        return (
            <tbody ref={ref} {...rest}>
                {loading ? <TableRowBusy colSpan={colSpan} /> : children}
            </tbody>
        );
    }
);

TableBody.displayName = 'TableBody';
