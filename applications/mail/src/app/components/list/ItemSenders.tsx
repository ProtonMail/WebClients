import { useMemo } from 'react';

import { c } from 'ttag';

import ProtonBadgeType from '@proton/components/components/protonBadge/ProtonBadgeType';
import { useRecipientLabel } from '@proton/mail-message/hooks/contact/useRecipientLabel';

import { useEncryptedSearchContext } from '../../containers/EncryptedSearchProvider';
import { getUniqueElementSenders } from '../../helpers/recipients';
import type { Element } from '../../models/element';

interface Props {
    element: Element;
    conversationMode: boolean;
    loading: boolean;
    unread: boolean;
    displayRecipients: boolean;
    isSelected: boolean;
}

const ItemSenders = ({ element, conversationMode, loading, unread, displayRecipients, isSelected }: Props) => {
    const { shouldHighlight, highlightMetadata, esStatus } = useEncryptedSearchContext();
    const highlightData = shouldHighlight();
    const { getRecipientsOrGroups, getRecipientOrGroupLabel } = useRecipientLabel();

    const senders = useMemo(
        () => getUniqueElementSenders(element, conversationMode, displayRecipients),
        [element, conversationMode, displayRecipients]
    );

    const sendersAsRecipientOrGroup = useMemo(() => {
        return getRecipientsOrGroups(senders);
        // eslint-disable-next-line react-hooks/exhaustive-deps -- autofix-eslint-C8EA9B
    }, [senders]);

    const recipientsAddresses = useMemo(() => {
        return sendersAsRecipientOrGroup
            .map(({ recipient, group }) =>
                recipient ? recipient.Address : group?.recipients.map((recipient) => recipient.Address)
            )
            .flat()
            .join(', ');
    }, [sendersAsRecipientOrGroup]);

    if (!loading && displayRecipients && senders.length === 0) {
        return <>{c('Info').t`(No Recipient)`}</>;
    }

    return (
        <span
            className="inline-block max-w-full text-ellipsis"
            title={recipientsAddresses}
            data-testid="message-column:sender-address"
        >
            {sendersAsRecipientOrGroup.map((sender, index) => {
                const isLastItem = index === sendersAsRecipientOrGroup.length - 1;
                const recipientLabel = getRecipientOrGroupLabel(sender);
                // We do not want to highlight sender field in normal search, unless the field is the email address
                const recipientAddress = sender.recipient && sender.recipient.Address;
                const isLabelRecipientAddress = recipientLabel === recipientAddress;

                // this fix works when there is 1 official recipient only (not with multiple), to be sure the official badge is shown
                if (isLastItem && index === 0 && !!sender.recipient?.IsProton) {
                    return (
                        <span
                            className="inline-flex items-center flex-nowrap max-w-full"
                            key={`${recipientLabel}-${index}`}
                        >
                            <span className="flex-1 text-ellipsis">
                                {highlightData && (esStatus.esEnabled || isLabelRecipientAddress) // Do not highlight sender field in normal search
                                    ? highlightMetadata(
                                          { id: element.ID, field: 'address' },
                                          recipientLabel,
                                          unread,
                                          true
                                      ).resultJSX
                                    : recipientLabel}{' '}
                            </span>
                            {sender.recipient && <ProtonBadgeType recipient={sender.recipient} selected={isSelected} />}
                        </span>
                    );
                }
                return (
                    <span key={`${recipientLabel}-${index}`}>
                        {highlightData && (esStatus.esEnabled || isLabelRecipientAddress) // Do not highlight sender field in normal search
                            ? highlightMetadata({ id: element.ID, field: 'address' }, recipientLabel, unread, true)
                                  .resultJSX
                            : recipientLabel}
                        {sender.recipient && <ProtonBadgeType recipient={sender.recipient} selected={isSelected} />}
                        {!isLastItem && <span className="mr-1">,</span>}
                    </span>
                );
            })}
        </span>
    );
};

export default ItemSenders;
