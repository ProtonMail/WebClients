import type { MouseEvent } from 'react';
import { useMemo } from 'react';
import { useHistory } from 'react-router-dom';

import type { PublicKeyReference } from '@protontech/crypto';
import { c } from 'ttag';

import { usePopperAnchor } from '@proton/atoms/Popper/usePopperAnchor';
import DropdownMenuButton from '@proton/components/components/dropdown/DropdownMenuButton';
import useModalState from '@proton/components/components/modalTwo/useModalState';
import type { ContactEditProps } from '@proton/contacts/edit/ContactEditModal';
import { IcCircleSlash } from '@proton/icons/icons/IcCircleSlash';
import { IcEnvelopeMagnifyingGlass } from '@proton/icons/icons/IcEnvelopeMagnifyingGlass';
import { IcPenSquare } from '@proton/icons/icons/IcPenSquare';
import { IcUser } from '@proton/icons/icons/IcUser';
import { IcUserPlus } from '@proton/icons/icons/IcUserPlus';
import { useOnCompose } from '@proton/mail-composer/containers/ComposeProvider';
import { ComposeTypes } from '@proton/mail-composer/hooks/composer/useCompose';
import { MESSAGE_ACTIONS } from '@proton/mail-message/constants';
import { getContactEmail } from '@proton/mail-message/helpers/message/messageRecipients';
import { useContactsMap } from '@proton/mail-message/hooks/contact/useContacts';
import { useRecipientLabel } from '@proton/mail-message/hooks/contact/useRecipientLabel';
import type { MapStatusIcons, StatusIcon } from '@proton/mail-message/models/crypto';
import type { MessageState } from '@proton/mail-message/store/messages/messagesTypes';
import { getHumanLabelID } from '@proton/mail/helpers/location';
import { useMailSettings } from '@proton/mail/store/mailSettings/hooks';
import { MAILBOX_LABEL_IDS } from '@proton/shared/lib/constants';
import { createContactPropertyUid } from '@proton/shared/lib/contacts/properties';
import { changeSearchParams } from '@proton/shared/lib/helpers/url';
import type { Recipient } from '@proton/shared/lib/interfaces/Address';
import type { ContactWithBePinnedPublicKey } from '@proton/shared/lib/interfaces/contacts/Contact';
import { ALMOST_ALL_MAIL } from '@proton/shared/lib/mail/mailSettings';

import useBlockSender from '../../../hooks/useBlockSender';
import type { Element } from '../../../models/element';
import TrustPublicKeyModal from '../modals/TrustPublicKeyModal';
import RecipientItemSingle from './RecipientItemSingle';

interface Props {
    message?: MessageState;
    recipient: Recipient;
    mapStatusIcons?: MapStatusIcons;
    globalIcon?: StatusIcon;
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
    messageID?: string;
}

const MailRecipientItemSingle = ({
    message,
    recipient,
    mapStatusIcons,
    globalIcon,
    signingPublicKey,
    attachedPublicKey,
    showDropdown,
    isOutside,
    hideAddress,
    isRecipient,
    isExpanded,
    onContactDetails,
    onContactEdit,
    customDataTestId,
    hasHeading = false,
    messageID,
}: Props) => {
    const { anchorRef, isOpen, toggle, close } = usePopperAnchor<HTMLButtonElement>();
    const history = useHistory();

    const contactsMap = useContactsMap();
    const { getRecipientLabel } = useRecipientLabel();
    const [mailSettings] = useMailSettings();
    const onCompose = useOnCompose();

    const [trustPublicKeyModalProps, setTrustPublicKeyModalOpen, renderTrustPublicKeyModal] = useModalState();

    const { ContactID } = getContactEmail(contactsMap, recipient.Address) || {};
    const label = getRecipientLabel(recipient, true);

    const showTrustPublicKey = !!signingPublicKey || !!attachedPublicKey;

    const { canShowBlockSender, handleClickBlockSender, blockSenderModal } = useBlockSender({
        elements: [message?.data || ({} as Element)],
        onCloseDropdown: close,
    });

    // We can display the block sender option in the dropdown if:
    // 1 - Block sender option can be displayed (FF and incoming are ready, item is not already blocked or self address)
    // 2 - The item is a sender and not a recipient
    const showBlockSenderOption = canShowBlockSender && !isRecipient;

    const contact = useMemo<ContactWithBePinnedPublicKey>(() => {
        return {
            emailAddress: recipient.Address || '',
            name: label,
            contactID: ContactID,
            isInternal: true,
            bePinnedPublicKey: signingPublicKey || (attachedPublicKey as PublicKeyReference),
        };
    }, [recipient, label, ContactID, signingPublicKey, attachedPublicKey]);

    const handleCompose = (event: MouseEvent) => {
        event.stopPropagation();
        void onCompose({
            type: ComposeTypes.newMessage,
            action: MESSAGE_ACTIONS.NEW,
            referenceMessage: { data: { ToList: [recipient] } },
        });
        close();
    };

    const handleClickContact = (event: MouseEvent) => {
        event.stopPropagation();

        close();

        if (ContactID) {
            onContactDetails(ContactID);
            return;
        }

        onContactEdit({
            vCardContact: {
                fn: [
                    {
                        field: 'fn',
                        value: recipient.Name || recipient.Address || '',
                        uid: createContactPropertyUid(),
                    },
                ],
                email: [{ field: 'email', value: recipient.Address || '', uid: createContactPropertyUid() }],
            },
        });
    };

    const handleClickTrust = (event: MouseEvent) => {
        event.stopPropagation();
        setTrustPublicKeyModalOpen(true);
    };

    const handleClickSearch = (event: MouseEvent) => {
        event.stopPropagation();

        if (recipient.Address) {
            const humanLabelID =
                mailSettings.AlmostAllMail === ALMOST_ALL_MAIL.ENABLED
                    ? getHumanLabelID(MAILBOX_LABEL_IDS.ALMOST_ALL_MAIL)
                    : getHumanLabelID(MAILBOX_LABEL_IDS.ALL_MAIL);
            const newPathname = `/${humanLabelID}`;

            history.push(
                changeSearchParams(newPathname, history.location.hash, {
                    keyword: recipient.Address,
                    page: undefined,
                    sort: undefined,
                })
            );
        }

        close();
    };

    const customDropdownActions = (
        <>
            <hr className="my-2" />
            <DropdownMenuButton
                className="text-left flex flex-nowrap items-center"
                onClick={handleCompose}
                data-testid="recipient:new-message"
            >
                <IcPenSquare className="mr-2" />
                <span className="flex-1 my-auto">{c('Action').t`New message`}</span>
            </DropdownMenuButton>
            {ContactID ? (
                <DropdownMenuButton
                    className="text-left flex flex-nowrap items-center"
                    onClick={handleClickContact}
                    data-testid="recipient:view-contact-details"
                >
                    <IcUser className="mr-2" />
                    <span className="flex-1 my-auto">{c('Action').t`View contact details`}</span>
                </DropdownMenuButton>
            ) : (
                <DropdownMenuButton
                    className="text-left flex flex-nowrap items-center"
                    onClick={handleClickContact}
                    data-testid="recipient:create-new-contact"
                >
                    <IcUserPlus className="mr-2" />
                    <span className="flex-1 my-auto">{c('Action').t`Create new contact`}</span>
                </DropdownMenuButton>
            )}
            <DropdownMenuButton
                className="text-left flex flex-nowrap items-center"
                onClick={handleClickSearch}
                data-testid="recipient:search-messages"
            >
                <IcEnvelopeMagnifyingGlass className="mr-2" />
                <span className="flex-1 my-auto">
                    {isRecipient ? c('Action').t`Messages to this recipient` : c('Action').t`Messages from this sender`}
                </span>
            </DropdownMenuButton>
            {showBlockSenderOption && (
                <DropdownMenuButton
                    className="text-left flex flex-nowrap items-center"
                    onClick={handleClickBlockSender}
                    data-testid="block-sender:button"
                >
                    <IcCircleSlash className="mr-2" />
                    <span className="flex-1 my-auto">{c('Action').t`Block messages from this sender`}</span>
                </DropdownMenuButton>
            )}
            {showTrustPublicKey && (
                <DropdownMenuButton
                    className="text-left flex flex-nowrap items-center"
                    onClick={handleClickTrust}
                    data-testid="recipient:show-trust-public-key"
                >
                    <IcUser className="mr-2" />
                    <span className="flex-1 my-auto">{c('Action').t`Trust public key`}</span>
                </DropdownMenuButton>
            )}
        </>
    );

    return (
        <>
            <RecipientItemSingle
                message={message}
                recipient={recipient}
                mapStatusIcons={mapStatusIcons}
                globalIcon={globalIcon}
                showDropdown={showDropdown}
                actualLabel={label}
                customDropdownActions={customDropdownActions}
                anchorRef={anchorRef}
                toggle={toggle}
                close={close}
                isOpen={isOpen}
                isOutside={isOutside}
                hideAddress={hideAddress}
                isRecipient={isRecipient}
                isExpanded={isExpanded}
                customDataTestId={customDataTestId}
                hasHeading={hasHeading}
                messageID={messageID}
            />
            {renderTrustPublicKeyModal && <TrustPublicKeyModal contact={contact} {...trustPublicKeyModalProps} />}
            {blockSenderModal}
        </>
    );
};

export default MailRecipientItemSingle;
