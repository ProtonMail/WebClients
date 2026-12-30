import { useState } from 'react';

import { c } from 'ttag';

import { useUserSettings } from '@proton/account/userSettings/hooks';
import { useApi } from '@proton/app-context/useApi';
import { useNotifications } from '@proton/app-context/useNotifications';
import { Button } from '@proton/atoms/Button/Button';
import { Form } from '@proton/atoms/Form/Form';
import { InputField } from '@proton/atoms/InputField/InputField';
import type { ModalProps } from '@proton/atoms/Modal/Modal';
import { Modal } from '@proton/atoms/Modal/Modal';
import { ModalContent } from '@proton/atoms/Modal/ModalContent';
import { ModalFooter } from '@proton/atoms/Modal/ModalFooter';
import { ModalHeader } from '@proton/atoms/Modal/ModalHeader';
import { TextArea } from '@proton/atoms/TextArea/TextArea';
import useEventManager from '@proton/components/hooks/useEventManager';
import useLoading from '@proton/hooks/useLoading';
import { updateInvoiceText } from '@proton/shared/lib/api/settings';

const InvoiceTextModal = (props: ModalProps) => {
    const [{ InvoiceText }] = useUserSettings();

    const { createNotification } = useNotifications();
    const { call } = useEventManager();
    const [invoiceText, setInvoiceText] = useState(InvoiceText);
    const api = useApi();
    const [loading, withLoading] = useLoading();

    const handleSubmit = async () => {
        await api(updateInvoiceText(invoiceText));
        await call();
        props.onClose?.();
        createNotification({ text: c('Success').t`Invoice customized` });
    };

    return (
        <Modal as={Form} onSubmit={handleSubmit} {...props}>
            <ModalHeader title={c('Title').t`Edit invoice note`} />
            <ModalContent>
                <div className="mb-4">
                    {c('Info message for custom invoice modal')
                        .t`Enter a note for the invoices. These details will be added to both personal and organizational invoices. They will appear only on invoices issued in the future.`}
                </div>
                <InputField
                    as={TextArea}
                    rows={3}
                    autoFocus
                    value={invoiceText}
                    onValue={setInvoiceText}
                    label={c('Label').t`Note`}
                />
            </ModalContent>

            <ModalFooter>
                <Button onClick={props.onClose}>{c('Action').t`Cancel`}</Button>
                <Button
                    color="norm"
                    onClick={() => {
                        void withLoading(handleSubmit());
                    }}
                    loading={loading}
                >{c('Action').t`Save`}</Button>
            </ModalFooter>
        </Modal>
    );
};

export default InvoiceTextModal;
