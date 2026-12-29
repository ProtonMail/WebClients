import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import type { ModalProps } from '@proton/atoms/Modal/Modal';
import { Modal } from '@proton/atoms/Modal/Modal';
import { ModalContent } from '@proton/atoms/Modal/ModalContent';
import { ModalFooter } from '@proton/atoms/Modal/ModalFooter';
import { ModalHeader } from '@proton/atoms/Modal/ModalHeader';

import OrganizationLogoTips from './OrganizationLogoTips';

interface Props extends ModalProps {
    onUploadClick: () => void;
}

const OrganizationLogoTipsModal = ({ onClose, onUploadClick, ...rest }: Props) => {
    const handleUploadClick = () => {
        onUploadClick();
        onClose?.();
    };

    return (
        <Modal onClose={onClose} {...rest}>
            <ModalHeader title={c('Title').t`How to choose a good logo`} />
            <ModalContent>
                <OrganizationLogoTips />
            </ModalContent>
            <ModalFooter>
                <Button onClick={handleUploadClick}>{c('Action').t`Upload logo`}</Button>
                <Button onClick={onClose} color="norm">
                    {c('Action').t`Got it`}
                </Button>
            </ModalFooter>
        </Modal>
    );
};

export default OrganizationLogoTipsModal;
