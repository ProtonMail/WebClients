import { useState } from 'react';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { Form } from '@proton/atoms/Form/Form';
import { Loader } from '@proton/atoms/Loader/Loader';
import type { ModalProps } from '@proton/atoms/Modal/Modal';
import { Modal } from '@proton/atoms/Modal/Modal';
import { ModalContent } from '@proton/atoms/Modal/ModalContent';
import { ModalFooter } from '@proton/atoms/Modal/ModalFooter';
import { ModalHeader } from '@proton/atoms/Modal/ModalHeader';
import { Tabs } from '@proton/atoms/Tabs/Tabs';
import { TextArea } from '@proton/atoms/TextArea/TextArea';
import QRCode from '@proton/components/components/image/QRCode';

interface WireGuardCreationModalProps extends ModalProps {
    text?: string;
    serverName?: string;
    config?: string;
    onDownload?: () => void;
    onClose?: () => void;
}

const WireGuardCreationModal = ({
    open,
    text,
    serverName,
    config,
    onDownload,
    onClose,
}: WireGuardCreationModalProps) => {
    const [tab, setTab] = useState<number>(0);
    const close = () => {
        onClose?.();
    };

    return (
        <Modal
            as={Form}
            open={open}
            size="large"
            className="contacts-modal"
            onSubmit={() => {
                onDownload?.();
            }}
            onClose={close}
        >
            <ModalHeader title={serverName} />
            <ModalContent>
                {config ? (
                    <Tabs
                        fullWidth
                        value={tab}
                        onChange={setTab}
                        tabs={[
                            {
                                title: c('Title').t`Text`,
                                content: (
                                    <div className="text-center">
                                        <p>{text}</p>
                                        <TextArea className="block mt-2" value={config} readOnly rows={14} />
                                    </div>
                                ),
                            },
                            {
                                title: c('Title').t`QR Code`,
                                content: (
                                    <div className="text-center">
                                        <QRCode value={config} />
                                    </div>
                                ),
                            },
                        ]}
                    />
                ) : (
                    <div className="text-center">
                        <p>{
                            // translator: serverName is code name for a logical server such as NL-FREE#1
                            c('Success notification').t`Creating config file for ${serverName}`
                        }</p>
                        <Loader />
                    </div>
                )}
            </ModalContent>
            <ModalFooter>
                <Button onClick={close}>{c('Action').t`Close`}</Button>
                <Button color="norm" type="submit" loading={!config} disabled={!config}>
                    {c('Action').t`Download`}
                </Button>
            </ModalFooter>
        </Modal>
    );
};

export default WireGuardCreationModal;
