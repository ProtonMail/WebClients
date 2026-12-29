import { c } from 'ttag';

import { Banner } from '@proton/atoms/Banner/Banner';
import { Button } from '@proton/atoms/Button/Button';
import type { ModalProps } from '@proton/atoms/Modal/Modal';
import { Modal as ModalTwo } from '@proton/atoms/Modal/Modal';
import { ModalContent as ModalTwoContent } from '@proton/atoms/Modal/ModalContent';
import { ModalFooter as ModalTwoFooter } from '@proton/atoms/Modal/ModalFooter';
import { ModalHeader as ModalTwoHeader } from '@proton/atoms/Modal/ModalHeader';

interface ContactSignatureErrorProps {
    contactID: string;
}

interface ContactSignatureErrorModalProps {
    onResign: () => void;
}

type Props = ContactSignatureErrorProps & ContactSignatureErrorModalProps & ModalProps;

const ContactSignatureErrorModal = ({ contactID, onResign, ...rest }: Props) => {
    const handleSubmit = () => {
        onResign();
        rest.onClose?.();
    };

    return (
        <ModalTwo size="small" {...rest}>
            <ModalTwoHeader title={c('Title').t`Re-sign all contacts`} />
            <ModalTwoContent>
                <Banner className="mb-4" variant="info">{c('Info')
                    .t`To re-sign your contacts, we need to check every contact against the list of encryption keys available in your account. If no match is found, your contact will be re-signed with the primary encryption key.`}</Banner>
                <Banner className="mb-4" variant="info">{c('Info')
                    .t`Please note that this process may take some time depending on the size of your address book.`}</Banner>
            </ModalTwoContent>
            <ModalTwoFooter>
                <Button onClick={rest.onClose}>{c('Action').t`Close`}</Button>
                <Button color="norm" onClick={handleSubmit}>{c('Action').t`Re-sign`}</Button>
            </ModalTwoFooter>
        </ModalTwo>
    );
};

export default ContactSignatureErrorModal;
