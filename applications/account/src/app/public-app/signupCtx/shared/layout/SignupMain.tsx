import type { ReactNode } from 'react';

import clsx from '@proton/utils/clsx';

interface SignupMainProps {
    children: ReactNode;
    /** Maximum width of the column, defaults to the standard signup width */
    maxWidth?: string;
    /** Extra classes from the flow, e.g. a stacking order */
    className?: string;
}

export const SignupMain = ({ children, maxWidth = '29rem', className }: SignupMainProps) => {
    return (
        <main
            className={clsx('flex flex-column justify-center items-center w-full max-w-custom', className)}
            style={{ '--max-w-custom': maxWidth }}
        >
            {children}
        </main>
    );
};
