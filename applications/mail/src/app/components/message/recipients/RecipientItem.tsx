import { useRef } from 'react';

import type { PublicKeyReference } from '@protontech/crypto';
import { c } from 'ttag';

import type { ContactEditProps } from '@proton/contacts/edit/ContactEditModal';
import type { RecipientOrGroup } from '@proton/mail-message/models/address';
import type { MapStatusIcons, StatusIcon } from '@proton/mail-message/models/crypto';
import type { MessageState } from '@proton/mail-message/store/messages/messagesTypes';
import type { Recipient } from '@proton/shared/lib/interfaces/Address';

import EORecipientSingle from '../../eo/message/recipients/EORecipientSingle';
import MailRecipientItemSingle from './MailRecipientItemSingle';
import RecipientItemGroup from './RecipientItemGroup';
import RecipientItemLayout from './RecipientItemLayout';

interface Props {
    message?: MessageState;
    recipientOrGroup: RecipientOrGroup;
    mapStatusIcons?: MapStatusIcons;
    globalIcon?: StatusIcon;
    isLoading: boolean;
    signingPublicKey?: PublicKeyReference;
    attachedPublicKey?: PublicKeyReference;
    showDropdown?: boolean;
    isOutside?: boolean;
    hideAddress?: boolean;
    isRecipient?: boolean;
    isExpanded?: boolean;
    onContactDetails: (contactID: string) => void;
    onContactEdit: (props: ContactEditProps) => void;
    customDataTestId?: string;
    hasHeading?: boolean;
    /**
     * ID of the message the recipient belongs to, needed to highlight search matches
     */
    messageID?: string;
}

const RecipientItem = ({
    message,
    recipientOrGroup,
    mapStatusIcons,
    globalIcon,
    isLoading,
    signingPublicKey,
    attachedPublicKey,
    showDropdown,
    isOutside = false,
    hideAddress,
    isRecipient,
    isExpanded,
    onContactDetails,
    onContactEdit,
    customDataTestId,
    hasHeading = false,
    messageID,
}: Props) => {
    const ref = useRef<HTMLButtonElement>(null);

    if (isLoading) {
        return (
            <RecipientItemLayout
                dropdrownAnchorRef={ref}
                isLoading
                showDropdown={showDropdown}
                isOutside={isOutside}
                messageID={messageID}
            />
        );
    }

    if (recipientOrGroup.group) {
        return (
            <RecipientItemGroup
                group={recipientOrGroup.group}
                mapStatusIcons={mapStatusIcons}
                globalIcon={globalIcon}
                showDropdown={showDropdown}
                customDataTestId={customDataTestId}
                hasHeading={hasHeading}
            />
        );
    }

    if (recipientOrGroup.recipient) {
        if (!isOutside) {
            return (
                <MailRecipientItemSingle
                    message={message}
                    recipient={recipientOrGroup.recipient as Recipient}
                    mapStatusIcons={mapStatusIcons}
                    globalIcon={globalIcon}
                    signingPublicKey={signingPublicKey}
                    attachedPublicKey={attachedPublicKey}
                    showDropdown={showDropdown}
                    isOutside={isOutside}
                    hideAddress={hideAddress}
                    isRecipient={isRecipient}
                    isExpanded={isExpanded}
                    onContactDetails={onContactDetails}
                    onContactEdit={onContactEdit}
                    customDataTestId={customDataTestId}
                    hasHeading={hasHeading}
                    messageID={messageID}
                />
            );
        }
        return (
            <EORecipientSingle
                recipient={recipientOrGroup.recipient as Recipient}
                isRecipient={isRecipient}
                isExpanded={isExpanded}
            />
        );
    }

    // Undisclosed Recipient
    return (
        <RecipientItemLayout
            dropdrownAnchorRef={ref}
            label={c('Label').t`Undisclosed Recipients`}
            title={c('Label').t`Undisclosed Recipients`}
            showDropdown={showDropdown}
            isOutside={isOutside}
            hasHeading={hasHeading}
            messageID={messageID}
        />
    );
};

export default RecipientItem;
