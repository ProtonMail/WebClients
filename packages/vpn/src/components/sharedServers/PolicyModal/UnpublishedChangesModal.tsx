import { useCallback } from 'react';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { Form } from '@proton/atoms/Form/Form';
import type { ModalProps } from '@proton/atoms/Modal/Modal';
import { Modal } from '@proton/atoms/Modal/Modal';
import { ModalContent } from '@proton/atoms/Modal/ModalContent';
import { ModalFooter } from '@proton/atoms/Modal/ModalFooter';
import { ModalHeader } from '@proton/atoms/Modal/ModalHeader';

interface UnpublishedChangesModalProps extends ModalProps {
    onDiscard: () => void;
}

const UnpublishedChangesModal = ({ onDiscard, ...rest }: UnpublishedChangesModalProps) => {
    const handleDiscard = useCallback(async () => {
        rest.onClose?.();
        onDiscard();
    }, [onDiscard, rest]);

    return (
        <Modal size="small" as={Form} {...rest}>
            <ModalHeader title={c('Title').t`Warning`} />

            <ModalContent>
                <span>{c('Info').t`The unpublished changes you made will be lost.`}</span>
            </ModalContent>

            <ModalFooter className="flex flex-column">
                <Button color="weak" type="button" onClick={rest.onClose}>
                    {c('Action').t`Keep Editing`}
                </Button>
                <Button color="danger" type="button" onClick={handleDiscard}>
                    {c('Action').t`Discard Changes`}
                </Button>
            </ModalFooter>
        </Modal>
    );
};

export default UnpublishedChangesModal;
