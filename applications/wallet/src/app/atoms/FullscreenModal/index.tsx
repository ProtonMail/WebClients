import type { PropsWithChildren, ReactNode } from 'react';

import type { ModalOwnProps } from '@proton/atoms/Modal/Modal';
import { Modal } from '@proton/atoms/Modal/Modal';
import { ModalHeader } from '@proton/atoms/Modal/ModalHeader';
import clsx from '@proton/utils/clsx';

import './Modal.scss';

interface Props extends ModalOwnProps {
    title?: string;
    header?: ReactNode;
    subline?: string;
    className?: string;
    key?: string;
}

export const FullscreenModal = ({
    title,
    header,
    subline,
    children,
    key,
    className,
    ...rest
}: PropsWithChildren<Props>) => {
    return (
        <Modal {...rest} className={clsx(className, 'wallet-fullscreen-modal')} key={key} size="full" fullscreen>
            <>
                {header ?? (
                    <ModalHeader
                        title={title}
                        subline={subline && <p className="text-center mx-12">{subline}</p>}
                        closeButtonProps={{ shape: 'solid', className: 'shrink-0 rounded-full bg-norm' }}
                    />
                )}

                {/* Content */}
                <div className="modal-two-content">{children}</div>
            </>
        </Modal>
    );
};
