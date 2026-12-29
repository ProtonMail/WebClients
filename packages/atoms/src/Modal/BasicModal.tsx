import type { ElementType, ReactNode } from 'react';

import type { PolymorphicPropsWithoutRef } from '@proton/react-polymorphic-types';

import type { ModalOwnProps as MainModalOwnProps } from '../Modal/Modal';
import { Modal } from '../Modal/Modal';
import { ModalContent } from '../Modal/ModalContent';
import { ModalFooter } from '../Modal/ModalFooter';
import { ModalHeader } from '../Modal/ModalHeader';
import { useModalState } from '../Modal/useModalState';

export interface BasicModalProps extends MainModalOwnProps {
    title?: string;
    children: ReactNode;
    footer: ReactNode;
    isOpen: boolean;
    hasClose?: boolean;
    subline?: string;
    titleClassName?: string;
}

export const BasicModal = <E extends ElementType>({
    title,
    children,
    footer,
    isOpen,
    onClose,
    onExit,
    hasClose,
    subline,
    titleClassName,
    ...rest
}: PolymorphicPropsWithoutRef<BasicModalProps, E>) => {
    const [modalProps] = useModalState({ open: isOpen, onClose, onExit });

    return (
        <Modal {...rest} {...modalProps}>
            <ModalHeader titleClassName={titleClassName} title={title} subline={subline} hasClose={hasClose} />
            <ModalContent>{children}</ModalContent>
            {footer && <ModalFooter>{footer}</ModalFooter>}
        </Modal>
    );
};
