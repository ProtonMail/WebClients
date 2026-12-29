import { useState } from 'react';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { Checkbox } from '@proton/atoms/Checkbox/Checkbox';
import { Label } from '@proton/atoms/Label/Label';
import { Modal as ModalTwo } from '@proton/atoms/Modal/Modal';
import { ModalContent as ModalTwoContent } from '@proton/atoms/Modal/ModalContent';
import { ModalFooter as ModalTwoFooter } from '@proton/atoms/Modal/ModalFooter';
import { ModalHeader as ModalTwoHeader } from '@proton/atoms/Modal/ModalHeader';
import type { ModalStateProps } from '@proton/atoms/Modal/useModalState';
import type { GroupWithContacts } from '@proton/components/containers/contacts/ContactEmailsProvider';
import type { RecipientGroup } from '@proton/mail-message/models/address';
import type { MapStatusIcons, StatusIcon } from '@proton/mail-message/models/crypto';
import type { ContactEmail } from '@proton/shared/lib/interfaces/contacts/Contact';
import { contactToInput } from '@proton/shared/lib/mail/recipient';
import generateUID from '@proton/utils/generateUID';

import EncryptionStatusIcon from '../EncryptionStatusIcon';

interface Props extends ModalStateProps {
    recipientGroup: RecipientGroup;
    group: GroupWithContacts | undefined;
    globalIcon?: StatusIcon;
    mapStatusIcons?: MapStatusIcons;
}

const GroupModal = ({ recipientGroup, group, globalIcon, mapStatusIcons, onClose, ...rest }: Props) => {
    const [uid] = useState<string>(generateUID('header-group-modal'));

    const contacts = group?.contacts || [];

    const isChecked = (contact: ContactEmail) =>
        !!recipientGroup.recipients?.find((recipient) => contact.Email === recipient.Address);

    const members = c('Info').t`Members`;
    const title = `${recipientGroup?.group?.Name} (${contacts.length} ${members})`;

    return (
        <ModalTwo onClose={onClose} {...rest}>
            <ModalTwoHeader title={title} />
            <ModalTwoContent>
                <ul className="unstyled">
                    {contacts.map((contact) => {
                        const id = `${uid}-${contact.ID}`;
                        const icon = globalIcon || (mapStatusIcons ? mapStatusIcons[contact.Email] : undefined);
                        return (
                            <li key={contact.ID} className="mb-2">
                                <Checkbox id={id} checked={isChecked(contact)} disabled />
                                <span
                                    className="min-w-custom inline-flex align-middle"
                                    style={{ '--min-w-custom': '1.4em' }}
                                >
                                    {icon && <EncryptionStatusIcon {...icon} />}
                                </span>
                                <Label htmlFor={id} className="pt-0 pl-1">
                                    {contactToInput(contact)}
                                </Label>
                            </li>
                        );
                    })}
                </ul>
            </ModalTwoContent>
            <ModalTwoFooter>
                <Button onClick={onClose}>{c('Action').t`Close`}</Button>
            </ModalTwoFooter>
        </ModalTwo>
    );
};

export default GroupModal;
