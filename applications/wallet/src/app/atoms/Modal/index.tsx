import type { JSX, PropsWithChildren, ReactNode } from 'react';

import type { ModalOwnProps } from '@proton/atoms/Modal/Modal';
import { Modal as BaseModal } from '@proton/atoms/Modal/Modal';
import { ModalContent } from '@proton/atoms/Modal/ModalContent';
import { ModalHeader } from '@proton/atoms/Modal/ModalHeader';
import clsx from '@proton/utils/clsx';

import './Modal.scss';

interface Props extends ModalOwnProps {
    title?: string;
    titleClassName?: string;
    header?: ReactNode;
    subline?: string | JSX.Element;
    className?: string;
    key?: React.Key;
    hasClose?: boolean;
}

export const Modal = ({
    header,
    title,
    titleClassName,
    subline,
    children,
    hasClose,
    ...rest
}: PropsWithChildren<Props>) => {
    return (
        <BaseModal {...rest}>
            {header ?? (
                <ModalHeader
                    title={title}
                    titleClassName={clsx('mx-auto text-center', titleClassName)}
                    subline={subline && <p className="text-center">{subline}</p>}
                    closeButtonProps={{ shape: 'solid', className: 'shrink-0 rounded-full bg-norm' }}
                    hasClose={hasClose}
                />
            )}

            <ModalContent className="pb-6">{children}</ModalContent>
        </BaseModal>
    );
};
