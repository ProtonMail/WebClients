import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { Form } from '@proton/atoms/Form/Form';
import { Modal } from '@proton/atoms/Modal/Modal';
import { ModalContent } from '@proton/atoms/Modal/ModalContent';
import { ModalFooter } from '@proton/atoms/Modal/ModalFooter';
import { ModalHeader } from '@proton/atoms/Modal/ModalHeader';
import type { ModalStateProps } from '@proton/atoms/Modal/useModalState';

interface Props extends ModalStateProps {
    onSubmitDone: () => void;
}

export const RemoveServerConfirmationModal = ({ onSubmitDone, ...rest }: Props) => {
    const handleSubmit = () => {
        onSubmitDone();
        rest.onClose?.();
    };

    return (
        <Modal as={Form} size="small" onSubmit={handleSubmit} {...rest}>
            <ModalHeader title={c('Title').t`Remove server?`} />
            <ModalContent>
                <ul>
                    <li>{c('Info').t`You’ll be able to add these servers to another Gateway immediately.`}</li>
                    <li>{c('Info').t`You won’t be able to reassign these servers to another country for 10 days.`}</li>
                </ul>
            </ModalContent>
            <ModalFooter>
                <Button color="danger" type="submit">
                    {c('Feature').t`Remove`}
                </Button>
                <Button color="weak" onClick={rest.onClose}>
                    {c('Action').t`Cancel`}
                </Button>
            </ModalFooter>
        </Modal>
    );
};
