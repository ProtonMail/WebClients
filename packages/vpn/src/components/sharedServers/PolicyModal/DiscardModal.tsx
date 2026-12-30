import { useCallback } from 'react';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { Form } from '@proton/atoms/Form/Form';
import type { ModalProps } from '@proton/atoms/Modal/Modal';
import { Modal } from '@proton/atoms/Modal/Modal';
import { ModalFooter } from '@proton/atoms/Modal/ModalFooter';
import { ModalHeader } from '@proton/atoms/Modal/ModalHeader';

interface DiscardModalProps extends ModalProps {
    onSuccess: () => void;
}

const DiscardModal = ({ onSuccess, ...rest }: DiscardModalProps) => {
    const handleConfirm = useCallback(async () => {
        onSuccess();
        rest.onClose?.();
    }, [onSuccess, rest]);

    return (
        <Modal size="small" as={Form} {...rest}>
            <ModalHeader title={c('Title').t`Discard changes?`} />

            <ModalFooter className="flex flex-column">
                <Button color="danger" type="button" onClick={handleConfirm}>
                    {c('Action').t`Discard changes`}
                </Button>
                <Button color="weak" type="button" onClick={rest.onClose}>
                    {c('Action').t`Keep editing`}
                </Button>
            </ModalFooter>
        </Modal>
    );
};

export default DiscardModal;
