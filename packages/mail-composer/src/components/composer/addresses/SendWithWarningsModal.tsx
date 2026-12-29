import { c, msgid } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { Form } from '@proton/atoms/Form/Form';
import { Modal } from '@proton/atoms/Modal/Modal';
import { ModalContent } from '@proton/atoms/Modal/ModalContent';
import { ModalFooter } from '@proton/atoms/Modal/ModalFooter';
import { ModalHeader } from '@proton/atoms/Modal/ModalHeader';
import clsx from '@proton/utils/clsx';

interface Props {
    mapWarnings: { [key: string]: string[] };
    onSubmit: () => void;
    onClose: () => void;
}

const SendWithWarningsModal = ({ mapWarnings, onSubmit, onClose, ...rest }: Props) => {
    const emails = Object.keys(mapWarnings);
    const handleSubmit = () => {
        onSubmit();
        onClose();
    };
    return (
        <Modal size="large" as={Form} onSubmit={handleSubmit} onClose={onClose} {...rest}>
            <ModalHeader title={c('Title').t`Confirm recipient address?`} />
            <ModalContent>
                <span>
                    {c('Send email with warnings').ngettext(
                        msgid`We have detected some warnings. The following email address may not receive emails:`,
                        `We have detected some warnings. The following email addresses may not receive emails:`,
                        emails.length
                    )}
                </span>
                <ul>
                    {emails.map((email, index) => (
                        <li key={index} className={clsx([index !== emails.length && 'mb-2'])}>
                            <span className="block max-w-full">{`${mapWarnings[email].join(', ')} <${email}>`}</span>
                        </li>
                    ))}
                </ul>
                <span>{c('Send email with warnings').t`Do you want to send the email anyway?`}</span>
            </ModalContent>
            <ModalFooter>
                <Button onClick={onClose}>{c('Action').t`Cancel`}</Button>
                <Button type="submit" color="norm">{c('Action').t`Send anyway`}</Button>
            </ModalFooter>
        </Modal>
    );
};

export default SendWithWarningsModal;
