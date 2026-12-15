import type { ReactNode } from 'react';

import clsx from '@proton/utils/clsx';

import './SideBarTitle.scss';

interface SideBarTitleProps {
    children: ReactNode;
    className?: string;
}

export const SideBarTitle = ({ children, className }: SideBarTitleProps) => {
    return (
        <h2
            className={clsx('side-bar-title rounded-sm text-xl text-semibold', className)}
            tabIndex={-1}
            data-focus-trap-fallback="0"
        >
            {children}
        </h2>
    );
};
