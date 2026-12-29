import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { Form } from '@proton/atoms/Form/Form';
import type { ModalProps } from '@proton/atoms/Modal/Modal';
import { Modal } from '@proton/atoms/Modal/Modal';
import { ModalContent } from '@proton/atoms/Modal/ModalContent';
import { ModalFooter } from '@proton/atoms/Modal/ModalFooter';
import { ModalHeader } from '@proton/atoms/Modal/ModalHeader';
import type { MessageWithOptionalBody } from '@proton/mail-message/store/messages/messagesTypes';
import downloadFile from '@proton/shared/lib/helpers/downloadFile';

import './MessageHeadersModal.scss';

interface Props extends ModalProps {
    message?: MessageWithOptionalBody;
}

const MessageHeadersModal = ({ message, ...rest }: Props) => {
    const { onClose } = rest;
    const content = `${message?.Header}\n\r${message?.Body}`;

    const handleDownload = () => {
        const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
        downloadFile(blob, 'pgp.txt');
    };

    return (
        <Modal className="message-headers-modal" size="large" as={Form} onSubmit={handleDownload} {...rest}>
            <ModalHeader title={c('Info').t`Message headers`} />
            <ModalContent>
                <pre className="text-break">{content}</pre>
            </ModalContent>
            <ModalFooter>
                <Button onClick={onClose}>{c('Action').t`Cancel`}</Button>
                <Button color="norm" type="submit">{c('Action').t`Download`}</Button>
            </ModalFooter>
        </Modal>
    );
};

export default MessageHeadersModal;
