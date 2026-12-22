import type { ReactNode } from 'react';

import clsx from '@proton/utils/clsx';

interface SignupLayoutProps {
    children: ReactNode;
    /** Product classes (e.g. the background) from the flow's own stylesheet */
    className?: string;
}

export const SignupLayout = ({ children, className }: SignupLayoutProps) => {
    return (
        <div
            className={clsx(
                'flex *:min-size-auto flex-nowrap flex-column h-full overflow-auto relative scroll-smooth',
                className
            )}
        >
            <div>{children}</div>
        </div>
    );
};
