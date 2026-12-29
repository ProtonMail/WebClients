import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { Form } from '@proton/atoms/Form/Form';
import { Href } from '@proton/atoms/Href/Href';
import { Modal } from '@proton/atoms/Modal/Modal';
import { ModalContent } from '@proton/atoms/Modal/ModalContent';
import { ModalFooter } from '@proton/atoms/Modal/ModalFooter';
import { ModalHeader } from '@proton/atoms/Modal/ModalHeader';
import { getKnowledgeBaseUrl } from '@proton/shared/lib/helpers/url';

interface Props {
    emails: string[];
    onSubmit: () => void;
    onClose: () => void;
}

const SendWithExpirationModal = ({ emails, onSubmit, onClose, ...rest }: Props) => {
    const handleSubmit = () => {
        onSubmit();
        onClose();
    };

    const MAX_RECIPIENTS_DISPLAY = 10;

    const firstRecipients = emails.slice(0, MAX_RECIPIENTS_DISPLAY).join(', ');

    return (
        <Modal as={Form} data-testid="composer:send-anyway" onSubmit={handleSubmit} onClose={onClose} {...rest}>
            <ModalHeader title={c('Title').t`Send without expiration?`} />
            <ModalContent>
                <p>
                    {emails.length <= 1
                        ? c('Info')
                              .t`Due to your recipient's configuration, this message can't be sent with an expiration date.`
                        : c('Info')
                              .t`Due to your recipient's configuration, this message can't be sent with an expiration date to ${firstRecipients}.`}
                    <br />
                    <br />
                    <Href href={getKnowledgeBaseUrl('/expiration')}>{c('Info').t`Learn more`}</Href>
                </p>
            </ModalContent>
            <ModalFooter>
                <Button onClick={onClose}>{c('Action').t`Cancel`}</Button>
                <Button color="danger" type="submit">{c('Action').t`Send`}</Button>
            </ModalFooter>
        </Modal>
    );
};

export default SendWithExpirationModal;
