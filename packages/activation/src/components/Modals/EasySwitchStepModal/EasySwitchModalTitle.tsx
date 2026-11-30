import { type ReactNode, useContext } from 'react';

import { ModalContext } from '@proton/components/components/modalTwo/Modal';
import clsx from '@proton/utils/clsx';

interface Props {
    children: ReactNode;
    /** Sets the size of the title, e.g. `text-5xl lh120` */
    className?: string;
}

/**
 * Title of an Easy Switch modal. The dialog is named by the element with the modal's id (aria-labelledby), so screen
 * readers announce it. Render it outside ModalContent, the dialog's description, so it is not read twice.
 */
export const EasySwitchModalTitle = ({ children, className }: Props) => {
    const { id } = useContext(ModalContext);
    return (
        <h2 id={id} className={clsx('text-bold mb-2', className)}>
            {children}
        </h2>
    );
};
