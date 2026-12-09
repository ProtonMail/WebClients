import type { ContactEditProps } from '@proton/contacts/edit/ContactEditModal';
import { useRecipientLabel } from '@proton/mail-message/hooks/contact/useRecipientLabel';
import type { MapStatusIcons } from '@proton/mail-message/models/crypto';
import type { Recipient } from '@proton/shared/lib/interfaces/Address';

import RecipientsList from './RecipientsList';

interface Props {
    list: Recipient[];
    mapStatusIcons?: MapStatusIcons;
    isLoading: boolean;
    showDropdown?: boolean;
    isPrintModal?: boolean;
    onContactDetails: (contactID: string) => void;
    onContactEdit: (props: ContactEditProps) => void;
    messageID?: string;
}

const MailRecipientList = ({
    list,
    mapStatusIcons,
    isLoading,
    showDropdown,
    isPrintModal,
    onContactDetails,
    onContactEdit,
    messageID,
}: Props) => {
    const { getRecipientsOrGroups } = useRecipientLabel();

    /* Recipient "item" can be displayed in several ways
     * - As a contact group: If recipients are included in a contact group (recipient.Group is filled), we display the contact group, and not the recipient
     * - As a real recipient
     *      - When contact has no group set
     *      - In print modal, we want to display recipients, not contact group
     */
    const recipientsOrGroup = getRecipientsOrGroups(list, isPrintModal);

    return (
        <RecipientsList
            mapStatusIcons={mapStatusIcons}
            isLoading={isLoading}
            recipientsOrGroup={recipientsOrGroup}
            showDropdown={showDropdown}
            isPrintModal={isPrintModal}
            onContactDetails={onContactDetails}
            onContactEdit={onContactEdit}
            messageID={messageID}
        />
    );
};

export default MailRecipientList;
