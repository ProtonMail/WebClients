import type { RefObject } from 'react';
import { useEffect, useRef } from 'react';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { Form } from '@proton/atoms/Form/Form';
import type { ModalProps } from '@proton/atoms/Modal/Modal';
import { Modal } from '@proton/atoms/Modal/Modal';
import { ModalContent } from '@proton/atoms/Modal/ModalContent';
import { ModalFooter } from '@proton/atoms/Modal/ModalFooter';
import { ModalHeader } from '@proton/atoms/Modal/ModalHeader';
import type { MessageStateWithData } from '@proton/mail-message/store/messages/messagesTypes';

import { MailboxContainerContextProvider } from '../../../containers/mailbox/MailboxContainerProvider';
import { inboxDesktopHasPrintDialogOption, inboxDesktopPrintDialog } from '../../../desktop/printing/print';
import MessageBody from '../MessageBody';

import './MessagePrint.scss';

interface Props extends ModalProps {
    labelID: string;
    message: MessageStateWithData;
}

const MessagePrintModal = ({ labelID, message, ...rest }: Props) => {
    const iframeRef = useRef<HTMLIFrameElement | null>(undefined);
    const { onClose } = rest;

    const handlePrint = async () => {
        // A remnant of desktop mail clients pre < 1.14.0; Should be kept.
        if (inboxDesktopHasPrintDialogOption()) {
            const iframe = iframeRef.current;
            if (!iframe?.contentDocument) {
                return;
            }

            await inboxDesktopPrintDialog(iframe.contentDocument);
        } else {
            iframeRef.current?.contentWindow?.print();
        }
    };
    useEffect(() => {
        document.body.classList.add('is-printed-version');
    }, []);

    const handleClose = () => {
        document.body.classList.remove('is-printed-version');
        onClose?.();
    };

    const handleIframeReady = (iframe: RefObject<HTMLIFrameElement | null>) => {
        iframeRef.current = iframe.current;
    };

    return (
        <Modal className="print-modal" as={Form} onSubmit={handlePrint} {...rest} onClose={handleClose}>
            <ModalHeader title={c('Info').t`Print email`} />
            <ModalContent>
                <MailboxContainerContextProvider containerRef={null} isResizing={false}>
                    <MessageBody
                        messageLoaded
                        bodyLoaded
                        sourceMode={false}
                        message={message}
                        labelID={labelID}
                        originalMessageMode={false}
                        forceBlockquote
                        isPrint
                        onIframeReady={handleIframeReady}
                    />
                </MailboxContainerContextProvider>
            </ModalContent>
            <ModalFooter>
                <Button onClick={handleClose}>{c('Action').t`Cancel`}</Button>
                <Button color="norm" type="submit">{c('Action').t`Print`}</Button>
            </ModalFooter>
        </Modal>
    );
};

export default MessagePrintModal;
