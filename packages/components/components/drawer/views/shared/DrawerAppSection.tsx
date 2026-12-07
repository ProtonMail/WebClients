import type { ReactNode } from 'react';

import clsx from '@proton/utils/clsx';

import { useIsNgc } from '../../../../hooks/useIsNgc';

import './DrawerAppSection.scss';

interface Props {
    children: ReactNode;
    className?: string;
}

const DrawerAppSection = ({ children, className }: Props) => {
    const isNgc = useIsNgc();

    return (
        <div
            className={clsx(
                'drawerAppSection w-full flex *:min-size-auto flex-column gap-2 shrink-0 justify-center px-4 py-2 rounded-lg',
                !isNgc && 'shadow-norm',
                className
            )}
        >
            {children}
        </div>
    );
};

export default DrawerAppSection;
