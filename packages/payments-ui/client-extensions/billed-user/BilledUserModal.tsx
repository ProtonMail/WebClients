import { useEffect } from 'react';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import type { ModalProps } from '@proton/atoms/Modal/Modal';
import { Modal } from '@proton/atoms/Modal/Modal';
import { ModalContent } from '@proton/atoms/Modal/ModalContent';
import { ModalFooter } from '@proton/atoms/Modal/ModalFooter';
import { ModalHeader } from '@proton/atoms/Modal/ModalHeader';
import { getBilledUserWarning } from '@proton/payments-hooks/client-extensions/billed-user/billedUserWarning';
import type { User } from '@proton/shared/lib/interfaces/User';
import { isBilledUser } from '@proton/shared/lib/interfaces/User';

interface Props extends ModalProps {
    user: User | undefined;
}

export const BilledUserModal = ({ user, ...rest }: Props) => {
    const shouldClose = !isBilledUser(user);

    useEffect(() => {
        if (shouldClose) {
            rest.onClose?.();
        }
    }, [shouldClose]);

    return (
        <Modal size="xsmall" {...rest}>
            <ModalHeader title={c('Payments').t`Your payment is still being processed`}></ModalHeader>
            <ModalContent>
                <p>{getBilledUserWarning()}</p>
            </ModalContent>
            <ModalFooter>
                <Button className="w-full" color="weak" onClick={rest.onClose} data-testid="BilledUserModal/onClose">
                    {c('Payments').t`Got it`}
                </Button>
            </ModalFooter>
        </Modal>
    );
};
