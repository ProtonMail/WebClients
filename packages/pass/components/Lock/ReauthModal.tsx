import type { FC } from 'react';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { Form } from '@proton/atoms/Form/Form';
import { Modal } from '@proton/atoms/Modal/Modal';
import { ModalContent } from '@proton/atoms/Modal/ModalContent';
import { ModalFooter } from '@proton/atoms/Modal/ModalFooter';
import { ModalHeader } from '@proton/atoms/Modal/ModalHeader';

import { useOnline } from '../Core/ConnectivityProvider';
import { Card } from '../Layout/Card/Card';
import type { PasswordModalProps } from './PasswordModal';

export const ReauthModal: FC<PasswordModalProps> = ({ loading, open, reauth, onClose, onReauth }) => {
    const online = useOnline();

    if (!reauth) return null;
    const { fork, ...payload } = reauth;

    return (
        <Modal
            as={Form}
            onClose={onClose}
            onReset={onClose}
            onSubmit={() => (reauth ? onReauth?.(payload, fork) : onClose?.())}
            open={open}
            size="small"
        >
            <ModalHeader title={c('Title').t`Confirm identity`} closeButtonProps={{ pill: true }} />
            <ModalContent>
                <Card className="mb-4 text-sm" type="primary">
                    {c('Info').t`For security reasons, this action requires identity verification.`}
                </Card>
            </ModalContent>
            <ModalFooter>
                <Button color="danger" shape="outline" onClick={onClose}>
                    {c('Action').t`Cancel`}
                </Button>
                <Button type="submit" color="norm" loading={loading} disabled={!online}>
                    {c('Action').t`Continue`}
                </Button>
            </ModalFooter>
        </Modal>
    );
};
