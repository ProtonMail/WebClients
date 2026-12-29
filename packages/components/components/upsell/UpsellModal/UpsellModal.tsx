import type { ReactNode } from 'react';

import { Loader } from '@proton/atoms/Loader/Loader';
import { Modal as ModalTwo } from '@proton/atoms/Modal/Modal';
import { ModalContent as ModalTwoContent } from '@proton/atoms/Modal/ModalContent';
import { ModalHeaderCloseButton } from '@proton/atoms/Modal/ModalHeader';
import type { ModalStateProps } from '@proton/atoms/Modal/useModalState';
import clsx from '@proton/utils/clsx';

import UpsellModalDescription from './components/UpsellModalDescription';
import UpsellModalUpgradeButton from './components/UpsellModalUpgradeButton';
import useUpsellModalConfig from './hooks/useUpsellModalConfig';

interface UpsellModalProps {
    title: ReactNode;
    /** Image displayed above the title */
    illustration: string;
    modalProps: ModalStateProps;
    upsellRef?: string;
    /** Text displayed before the CTA */
    description?: ReactNode;
    /** Text displayed below the description */
    customDescription?: ReactNode;
    customDescriptionClassname?: string;
    /** On CTA click, redirect to account page instead of opening payment modal */
    preventInAppPayment?: boolean;
    onClose?: () => void;
    /** Called when user subscription is completed */
    onSubscribed?: () => void;
    hideUpgradeButton?: boolean;
    ['data-testid']?: string;
}

const UpsellModal = ({
    'data-testid': dataTestid,
    modalProps,
    title,
    description,
    customDescription,
    customDescriptionClassname,
    illustration,
    onClose,
    upsellRef,
    preventInAppPayment,
    onSubscribed,
    hideUpgradeButton,
}: UpsellModalProps) => {
    const config = useUpsellModalConfig({
        upsellRef,
        preventInAppPayment,
        onSubscribed,
    });

    const handleUpgrade = () => {
        config?.onUpgrade?.();
        modalProps.onClose();
    };

    const handleClose = () => {
        onClose?.();
        modalProps.onClose();
    };

    return (
        <ModalTwo {...modalProps} size="xsmall" data-testid={dataTestid} onClose={handleClose}>
            <ModalTwoContent unstyled>
                <div
                    className="relative flex justify-center items-center h-custom bg-lowered"
                    style={{ '--h-custom': '11rem' }}
                >
                    <ModalHeaderCloseButton buttonProps={{ className: 'absolute right-0 top-0 mt-3 mr-3' }} />
                    <img src={illustration} alt="" />
                </div>
                <div className="m-8 text-center">
                    <h1 className="text-lg text-bold">{title}</h1>
                    <UpsellModalDescription description={description} />
                    {!hideUpgradeButton &&
                        (config ? (
                            <UpsellModalUpgradeButton
                                closeModal={handleClose}
                                onClick={handleUpgrade}
                                path={config.upgradePath}
                                submitText={config.submitText}
                            />
                        ) : (
                            <Loader size="medium" className="color-primary" />
                        ))}
                    {!!customDescription && (
                        <div className={clsx(customDescriptionClassname || 'my-6')}>{customDescription}</div>
                    )}
                    {!hideUpgradeButton && !!config?.footerText && (
                        <p className="mt-2 m-0 text-sm color-weak">{config.footerText}</p>
                    )}
                </div>
            </ModalTwoContent>
        </ModalTwo>
    );
};

export default UpsellModal;
