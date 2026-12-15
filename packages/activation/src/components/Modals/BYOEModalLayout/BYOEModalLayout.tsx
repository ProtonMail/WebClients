import type { ReactNode } from 'react';

import ModalTwo, { type ModalProps } from '@proton/components/components/modalTwo/Modal';
import ModalTwoHeader from '@proton/components/components/modalTwo/ModalHeader';
import clsx from '@proton/utils/clsx';

import './BYOEModalLayout.scss';

interface Props extends Omit<ModalProps, 'children'> {
    /** Main content, on the left on large screens and on top on small ones */
    left: ReactNode;
    /** Aside shown on a gradient panel that bleeds to the edges of the modal */
    right: ReactNode;
    leftClassName?: string;
    rightClassName?: string;
    /** Disables the close button while keeping it visible, so the modal keeps its size */
    closeDisabled?: boolean;
}

/**
 * Shell shared by the BYOE modals: size, header, two columns that stack on small screens, and the gradient aside.
 * The gradient can be changed with `--byoe-modal-gradient` and `--byoe-modal-gradient-opacity`.
 */
const BYOEModalLayout = ({
    left,
    right,
    leftClassName,
    rightClassName,
    closeDisabled = false,
    className,
    ...rest
}: Props) => {
    return (
        <ModalTwo size="large" fullscreenOnMobile {...rest} className={clsx('byoe-modal-layout', className)}>
            <ModalTwoHeader closeButtonProps={{ disabled: closeDisabled }} />
            <div className="m-8 mt-0 flex flex-column *:min-size-auto md:flex-row items-center flex-nowrap gap-7">
                <div className={clsx('flex flex-column flex-nowrap w-full lg:w-auto flex-1 gap-4', leftClassName)}>
                    {left}
                </div>
                <div className={clsx('byoe-modal-layout-aside px-8 md:px-10 relative', rightClassName)}>{right}</div>
            </div>
        </ModalTwo>
    );
};

export default BYOEModalLayout;
