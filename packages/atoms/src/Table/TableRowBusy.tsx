import type { ComponentPropsWithoutRef } from 'react';

import { CircleLoader } from '../CircleLoader/CircleLoader';

interface Props extends ComponentPropsWithoutRef<'tr'> {
    colSpan?: number;
}

export const TableRowBusy = ({ colSpan, ...rest }: Props) => (
    <tr aria-busy="true" {...rest}>
        <td colSpan={colSpan}>
            <div className="w-full text-center">
                <CircleLoader />
            </div>
        </td>
    </tr>
);
