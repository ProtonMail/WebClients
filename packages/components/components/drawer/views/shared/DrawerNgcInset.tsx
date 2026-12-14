import type { ReactNode } from 'react';

import { useIsNgc } from '../../../../hooks/useIsNgc';

interface Props {
    children: ReactNode;
}

/**
 * Pads the content of a drawer section in the NGC uplift, where the section itself has no horizontal padding.
 * Outside NGC it renders nothing around the children, so the section keeps its flex gap between them.
 */
const DrawerNgcInset = ({ children }: Props) => {
    const isNgc = useIsNgc();

    if (!isNgc) {
        return <>{children}</>;
    }

    return <div className="px-4 max-w-full">{children}</div>;
};

export default DrawerNgcInset;
