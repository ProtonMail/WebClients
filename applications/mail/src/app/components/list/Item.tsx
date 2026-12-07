import type { ChangeEvent, DragEvent, MouseEvent } from 'react';
import { memo, useMemo, useRef, useState } from 'react';

import ItemCheckbox from '@proton/components/containers/items/ItemCheckbox';
import OneTimeCodeDetector from '@proton/mail-message/helpers/message/otp/OneTimeCodeDetector';
import { getOtpGate } from '@proton/mail-message/helpers/message/otp/shouldRunOtpExtraction';
import { useRecipientLabel } from '@proton/mail-message/hooks/contact/useRecipientLabel';
import { isCustomLabel } from '@proton/mail/helpers/location';
import { DAY, MAILBOX_LABEL_IDS } from '@proton/shared/lib/constants';
import { toValidHtmlId } from '@proton/shared/lib/dom/toValidHtmlId';
import type { Label } from '@proton/shared/lib/interfaces/Label';
import type { UserSettings } from '@proton/shared/lib/interfaces/UserSettings';
import type { Message } from '@proton/shared/lib/interfaces/mail/Message';
import {
    getRecipients as getMessageRecipients,
    getSender,
    isThirdPartyRegistration,
} from '@proton/shared/lib/mail/messages';
import clsx from '@proton/utils/clsx';

import { useEncryptedSearchContext } from '../../containers/EncryptedSearchProvider';
import { filterAttachmentToPreview } from '../../helpers/attachment/attachmentThumbnails';
import { getRecipients as getConversationRecipients, getSenders } from '../../helpers/conversation';
import { getDate, hasLabel, isElementConversation, isElementMessage, isUnread } from '../../helpers/elements';
import { getDisplayRecipients } from '../../helpers/recipients';
import { useCategoryViewConversationPrefetch } from '../../hooks/conversation/useCategoryViewConversationPrefetch';
import type { Element } from '../../models/element';
import { selectLabelID } from '../../store/elements/elementsSelectors';
import { useMailSelector } from '../../store/hooks';
import { selectSnoozeDropdownState, selectSnoozeElement } from '../../store/snooze/snoozeSliceSelectors';
import { useCategoriesOnboarding } from '../categoryView/categoriesOnboarding/CategoriesOnboardingContext';
import { HIGHLIGHTED_ITEM_INDEX } from '../categoryView/categoriesOnboarding/onboardingInterface';
import { OneTimeCodeLocation } from '../onetimecode/oneTimeCodeEvents';
import { useOneTimeCodeDetection } from '../onetimecode/useOneTimeCodeDetection';
import { useReportOneTimeCodeOutcome } from '../onetimecode/useReportOneTimeCodeOutcome';
import ItemColumnLayout from './ItemColumnLayout';
import ItemRowLayout from './ItemRowLayout';
import ItemSenders from './ItemSenders';

import './delight/DelightItem.scss';

const labelsWithIcons = [
    MAILBOX_LABEL_IDS.ALL_MAIL,
    MAILBOX_LABEL_IDS.ALMOST_ALL_MAIL,
    MAILBOX_LABEL_IDS.STARRED,
    MAILBOX_LABEL_IDS.ALL_SENT,
    MAILBOX_LABEL_IDS.ALL_DRAFTS,
] as string[];

interface Props {
    conversationMode: boolean;
    isCompactView: boolean;
    loading: boolean;
    columnLayout: boolean;
    element: Element;
    isSelected: boolean;
    useContentSearch: boolean;
    isSearchResult: boolean;
    getIsFirstSearchResultOpen: () => boolean;
    checked?: boolean;
    onCheck: (event: ChangeEvent, elementID: string) => void;
    onClick: (elementID: string | undefined) => void;
    onContextMenu: (event: React.MouseEvent<HTMLDivElement>, element: Element) => void;
    onDragStart: (event: DragEvent, element: Element) => void;
    onDragEnd: (event: DragEvent) => void;
    onBack: () => void;
    dragged: boolean;
    index: number;
    onFocus: (elementID: string) => void;
    userSettings: UserSettings;
    labels?: Label[];
}

const Item = ({
    conversationMode,
    isCompactView,
    loading,
    element,
    columnLayout,
    isSelected,
    useContentSearch,
    isSearchResult,
    getIsFirstSearchResultOpen,
    checked = false,
    onCheck,
    onClick,
    onContextMenu,
    onDragStart,
    onDragEnd,
    onBack,
    dragged,
    index,
    onFocus,
    userSettings,
    labels,
}: Props) => {
    const labelID = useMailSelector(selectLabelID);
    const { listSpotlightStep, userIsInB2COnboardingFlow } = useCategoriesOnboarding();

    const snoozeDropdownState = useMailSelector(selectSnoozeDropdownState);
    const snoozedElement = useMailSelector(selectSnoozeElement);
    const isOneTimePasscodeEnabled = useOneTimeCodeDetection();
    const { reportResultOpened } = useEncryptedSearchContext();

    const elementRef = useRef<HTMLDivElement>(null);

    const prefetchConversation = useCategoryViewConversationPrefetch();
    const canPrefetchConversation =
        !conversationMode && isElementMessage(element) && !hasLabel(element, MAILBOX_LABEL_IDS.SOFT_DELETED);
    const conversationID = canPrefetchConversation ? element.ConversationID : undefined;

    const displayRecipients = getDisplayRecipients(element, labelID);
    const { getRecipientLabel, getRecipientsOrGroups, getRecipientsOrGroupsLabels } = useRecipientLabel();
    const showIcon = labelsWithIcons.includes(labelID) || isCustomLabel(labelID, labels);
    const senders = conversationMode
        ? getSenders(element)
        : getSender(element as Message)
          ? [getSender(element as Message)]
          : [];
    const recipients = conversationMode ? getConversationRecipients(element) : getMessageRecipients(element as Message);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- autofix-eslint-5EC3C7
    const sendersLabels = useMemo(() => senders.map((sender) => getRecipientLabel(sender, true)), [senders]);
    const recipientsOrGroup = getRecipientsOrGroups(recipients);
    const recipientsLabels = getRecipientsOrGroupsLabels(recipientsOrGroup);

    const [hovered, setHovered] = useState(false);
    // The snooze dropdown is anchored to the hover buttons, they must stay mounted while it is open for this row
    const isSnoozeOpenForThisRow =
        (snoozeDropdownState === 'open' || snoozeDropdownState === 'forceOpen') && snoozedElement?.ID === element.ID;
    const showHoverButtons = hovered || isSnoozeOpenForThisRow;
    const ItemLayout = columnLayout ? ItemColumnLayout : ItemRowLayout;
    const unread = isUnread(element, labelID);
    const firstRecipients = displayRecipients ? recipients : senders;
    // Warning, spreading firstRecipients on Safari preview cause crash
    // See MAILWEB-4079
    const firstRecipient = firstRecipients[0];

    const filteredThumbnails = filterAttachmentToPreview(element.AttachmentsMetadata || []);

    const senderAddress = senders[0]?.Address;

    const oneTimeCode = useMemo(() => {
        if (!isOneTimePasscodeEnabled) {
            return null;
        }

        const subject = element.Subject ?? '';
        // Use `getDate` (same source as the displayed date) so the recency check
        // works for conversations too — their time is a per-label context time,
        // not `element.Time`, which can be unset on freshly-arrived elements.
        const time = getDate(element, labelID).getTime();
        const thirdPartyRegistration = isElementConversation(element)
            ? !!element.IsThirdPartyRegistration
            : isThirdPartyRegistration(element);
        const gateSource = getOtpGate(
            { subject, sender: senderAddress, isThirdPartyRegistration: thirdPartyRegistration },
            time
        );
        if (!gateSource) {
            return null;
        }

        const { code, source } = OneTimeCodeDetector.extractFromTitle({ subject, timestamp: Math.floor(time / 1000) });
        return { code, codeSource: source, gateSource };
    }, [element, labelID, isOneTimePasscodeEnabled, senderAddress]);

    useReportOneTimeCodeOutcome(
        oneTimeCode
            ? {
                  location: OneTimeCodeLocation.LIST,
                  emailID: element.ID,
                  gateSource: oneTimeCode.gateSource,
                  codeSource: oneTimeCode.codeSource,
              }
            : null
    );

    const handleClick = (event: MouseEvent<HTMLDivElement>) => {
        const target = event.target as HTMLElement;

        if (target.closest('.stop-propagation') || snoozeDropdownState === 'open') {
            event.stopPropagation();
            return;
        }
        if (conversationID) {
            prefetchConversation(conversationID);
        }

        if (isSearchResult) {
            reportResultOpened({
                isFirstOpen: getIsFirstSearchResultOpen(),
                resultPosition: index + 1,
                messageAgeDays: Math.floor((Date.now() - getDate(element, labelID).getTime()) / DAY),
            });
        }

        onClick(element.ID);
    };

    const handleDragStart = (event: DragEvent) => {
        onDragStart(event, element);

        if (conversationID) {
            prefetchConversation(conversationID);
        }
    };

    const handleContextMenu = (event: MouseEvent<HTMLDivElement>) => {
        onContextMenu(event, element);

        if (conversationID) {
            prefetchConversation(conversationID);
        }
    };

    const handleCheck = (event: ChangeEvent) => {
        if (conversationID) {
            prefetchConversation(conversationID);
        }
        onCheck(event, element.ID || '');
    };

    const handleFocus = () => {
        onFocus(element.ID);
    };

    const senderItem = (
        <ItemSenders
            element={element}
            conversationMode={conversationMode}
            loading={loading}
            unread={unread}
            displayRecipients={displayRecipients}
            isSelected={isSelected}
        />
    );

    const dimItems = listSpotlightStep !== undefined ? index !== HIGHLIGHTED_ITEM_INDEX : userIsInB2COnboardingFlow;

    return (
        <div
            className="item-container-wrapper relative"
            data-shortcut-target="item-container-wrapper"
            onMouseEnter={() => setHovered(true)}
            // After a reload with the cursor already over the row, no mouseenter fires: the first move mounts the buttons
            onMouseMove={hovered ? undefined : () => setHovered(true)}
            onMouseLeave={() => setHovered(false)}
        >
            {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions, jsx-a11y/prefer-tag-over-role */}
            <div
                onContextMenu={handleContextMenu}
                onClick={handleClick}
                draggable
                onDragStart={handleDragStart}
                onDragEnd={onDragEnd}
                className={clsx([
                    'relative flex-1 flex flex-nowrap cursor-pointer border-bottom border-top border-weak outline-none--at-all',
                    columnLayout ? 'item-container item-container--column' : 'item-container item-container--row',
                    isSelected && 'item-is-selected',
                    !unread && 'read',
                    unread && 'unread',
                    dragged && 'item-dragging',
                    useContentSearch && columnLayout && 'es-three-rows',
                    useContentSearch && !columnLayout && 'es-row-results',
                    dimItems && 'opacity-30',
                ])}
                style={{ '--index': index }}
                ref={elementRef}
                onFocus={handleFocus}
                // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
                tabIndex={0}
                data-element-id={element.ID}
                data-shortcut-target="item-container"
                data-shortcut-target-selected={isSelected}
                data-testid={`message-item:${element.Subject}`}
                data-testorder={element.Order}
                // eslint-disable-next-line jsx-a11y/prefer-tag-over-role
                role="region"
                aria-labelledby={toValidHtmlId(`message-subject-${element.ID}`)}
            >
                <ItemCheckbox
                    ID={element.ID}
                    bimiSelector={firstRecipient?.BimiSelector || undefined}
                    name={displayRecipients ? recipientsLabels[0] : sendersLabels[0]}
                    email={firstRecipient?.Address}
                    displaySenderImage={!!firstRecipient?.DisplaySenderImage}
                    checked={checked}
                    onChange={handleCheck}
                    compactClassName="mr-3 stop-propagation"
                    normalClassName="mr-3"
                    variant="small"
                />
                <ItemLayout
                    isCompactView={isCompactView}
                    loading={loading}
                    labels={labels}
                    element={element}
                    conversationMode={conversationMode}
                    showIcon={showIcon}
                    senders={senderItem}
                    unread={unread}
                    onBack={onBack}
                    isSelected={isSelected}
                    attachmentsMetadata={filteredThumbnails}
                    userSettings={userSettings}
                    oneTimeCode={oneTimeCode}
                    showHoverButtons={showHoverButtons}
                />
            </div>
        </div>
    );
};

export default memo(Item);
