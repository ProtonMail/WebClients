import { useCallback } from 'react';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { Form } from '@proton/atoms/Form/Form';
import type { ModalProps } from '@proton/atoms/Modal/Modal';
import { Modal } from '@proton/atoms/Modal/Modal';
import { ModalContent } from '@proton/atoms/Modal/ModalContent';
import { ModalFooter } from '@proton/atoms/Modal/ModalFooter';
import { ModalHeader } from '@proton/atoms/Modal/ModalHeader';

import type { VpnLocationFilterPolicy } from '../useSharedServers';

interface DeleteModalProps extends ModalProps {
    onSuccess: (policy: VpnLocationFilterPolicy) => void;
    policy: VpnLocationFilterPolicy;
}

const DeleteModal = ({ policy, onSuccess, ...rest }: DeleteModalProps) => {
    const name = policy.Name;

    const handleDeletion = useCallback(async () => {
        onSuccess(policy);
        rest.onClose?.();
    }, [policy, onSuccess, rest]);

    return (
        <Modal size="small" as={Form} {...rest}>
            <ModalHeader title={c('Title').t`Delete ${name}?`} />

            <ModalContent>
                <span>{c('Info').t`This cannot be undone.`}</span>
            </ModalContent>

            <ModalFooter className="flex flex-column">
                <Button color="danger" type="button" onClick={handleDeletion}>
                    {c('Action').t`Delete policy`}
                </Button>
                <Button color="weak" type="button" onClick={rest.onClose}>
                    {c('Action').t`Cancel`}
                </Button>
            </ModalFooter>
        </Modal>
    );
};

export default DeleteModal;
