import { memo, useEffect, useRef } from 'react';

import { Scroll } from '@proton/atoms/Scroll/Scroll';
import type { RefObjectReact18Compat } from '@proton/atoms/helpers/RefObjectReact18Compat';
import useToggle from '@proton/hooks/useToggle';
import { selectComposersCount } from '@proton/mail-composer/store/composers/composerSelectors';
import { findMessageToExpand } from '@proton/mail-message/helpers/message/messageExpandable';
import { useLabels } from '@proton/mail/store/labels/hooks';
import { isEditing } from '@proton/shared/lib/busy/busy';
import { MAILBOX_LABEL_IDS } from '@proton/shared/lib/constants';
import type { MailSettings } from '@proton/shared/lib/interfaces/MailSettings';
import type { Message } from '@proton/shared/lib/interfaces/mail/Message';
import { MARK_AS_STATUS } from '@proton/shared/lib/mail/constants';
import { isDraft } from '@proton/shared/lib/mail/messages';
import clsx from '@proton/utils/clsx';

import { useEncryptedSearchContext } from '../../containers/EncryptedSearchProvider';
import { hasLabel } from '../../helpers/elements';
import { isElementReminded } from '../../helpers/snooze';
import { useMarkAs } from '../../hooks/actions/markAs/useMarkAs';
import { useConversation } from '../../hooks/conversation/useConversation';
import { useConversationFocus } from '../../hooks/conversation/useConversationFocus';
import { useConversationHotkeys } from '../../hooks/conversation/useConversationHotkeys';
import { usePlaceholders } from '../../hooks/usePlaceholders';
import useUnreadNotifications from '../../hooks/useUnreadNotifications';
import { selectLabelID } from '../../store/elements/elementsSelectors';
import { useMailSelector } from '../../store/hooks';
import { SOURCE_ACTION } from '../list/list-telemetry/useListTelemetry';
import type { MessageViewRef } from '../message/MessageView';
import MessageView from '../message/MessageView';
import ConversationErrorBanner from './ConversationErrorBanner';
import ConversationHeader from './ConversationHeader';
import TrashWarning from './TrashWarning';
import UnreadMessages from './UnreadMessages';

interface Props {
    hidden: boolean;
    conversationID: string;
    messageID?: string;
    mailSettings: MailSettings;
    onBack: () => void;
    onMessageReady: () => void;
    columnLayout: boolean;
    isComposerOpened: boolean;
    containerRef: RefObjectReact18Compat<HTMLElement>;
}

const DEFAULT_FILTER_VALUE = true;

const ConversationView = ({
    hidden,
    conversationID: inputConversationID,
    messageID,
    mailSettings,
    onBack,
    onMessageReady,
    columnLayout,
    isComposerOpened,
    containerRef,
}: Props) => {
    const labelID = useMailSelector(selectLabelID);
    const { isSearchResult } = useEncryptedSearchContext();
    const [labels = []] = useLabels();
    const {
        conversationID,
        conversation: conversationState,
        loadingConversation,
        loadingMessages,
        handleRetry,
    } = useConversation(inputConversationID, messageID);
    const { state: filter, toggle: toggleFilter, set: setFilter } = useToggle(DEFAULT_FILTER_VALUE);
    const messageViewsRefs = useRef({} as { [messageID: string]: MessageViewRef | undefined });
    const composersCount = useMailSelector(selectComposersCount);

    const wrapperRef = useRef<HTMLDivElement>(null);

    const { Conversation: conversation, Messages: inputMessages = [] } = conversationState || {};
    const messages = usePlaceholders({
        inputElements: inputMessages,
        loading: loadingMessages,
        expectedLength: conversation?.NumMessages || 1,
    }) as Message[];

    const inTrash = labelID === MAILBOX_LABEL_IDS.TRASH;
    const inAllMail = labelID === MAILBOX_LABEL_IDS.ALL_MAIL;
    const filteredMessages = messages.filter(
        (message) => inAllMail || inTrash === hasLabel(message, MAILBOX_LABEL_IDS.TRASH) || isSearchResult(message.ID)
    );

    const messagesToShow = !loadingMessages && filter ? filteredMessages : messages;

    const sortedMessages = [...messagesToShow].sort((a, b) => a.Time - b.Time);

    // "messagesWithoutQuickReplies" contains filtered messages to display or not in the conversation view.
    // We can use this variable to get unread notifications since trashed or inbox messages (depending on the current location) will be filtered or not.
    const { unreadMessageAfterTimeMarkerIds, handleReadMessage } = useUnreadNotifications(
        sortedMessages,
        conversationID
    );

    const showTrashWarning = !loadingMessages && filteredMessages.length !== messages.length;
    const messageInUrl = conversationState?.Messages?.find((message) => message.ID === messageID);
    const loading = loadingConversation || loadingMessages;
    const showConversationError = !loading && conversationState?.Conversation?.Subject === undefined;
    const showMessagesError = !loading && !showConversationError && !conversationState?.Messages;
    const { markAs } = useMarkAs();

    const { focusIndex, handleFocus, handleBlur, getFocusedId } = useConversationFocus(sortedMessages);

    const expandMessage = (messageID: string | undefined, scrollTo = false) => {
        messageViewsRefs.current[messageID || '']?.expand();
        const index = messagesToShow.findIndex((message) => message.ID === messageID);
        // isEditing is used to prevent the focus to be set on the message when the user is editing, otherwise it triggers shortcuts
        // Also, when a composer is opened, we don't want to focus the message when we expand it (e.g. message is being sent),
        // so that the user is able to continue editing
        if (index !== undefined && !isEditing() && composersCount === 0) {
            handleFocus(index, { scrollTo });
        }
    };

    const { elementRef } = useConversationHotkeys(
        { messages: sortedMessages, focusIndex },
        { handleFocus, getFocusedId, expandMessage }
    );

    // Open the first message of a conversation if none selected in URL
    useEffect(() => {
        if (!loadingMessages && !messageID) {
            expandMessage(findMessageToExpand(labelID, sortedMessages)?.ID);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps -- autofix-eslint-E96AF1
    }, [conversationID, messageID, loadingMessages]);

    // Open the message in URL
    useEffect(() => {
        if (!loadingMessages && messageID && !isDraft(messageInUrl)) {
            expandMessage(messageID, true);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps -- autofix-eslint-18D063
    }, [conversationID, messageID, loadingMessages, messageInUrl]);

    useEffect(() => {
        setFilter(DEFAULT_FILTER_VALUE);
        // eslint-disable-next-line react-hooks/exhaustive-deps -- autofix-eslint-CA9EBE
    }, [inputConversationID]);

    // Mark conversation as read when opened and reminded (snooze feature)
    // The conversation changes (list item, then loaded conversation) while the server still reports the reminder,
    // so we only mark it once per conversation, otherwise the read request and the counters would run several times
    const markedRemindedConversationIDRef = useRef<string | undefined>(undefined);
    useEffect(() => {
        const isReminded = isElementReminded(conversation);
        if (isReminded && conversation && markedRemindedConversationIDRef.current !== conversation.ID) {
            markedRemindedConversationIDRef.current = conversation.ID;
            void markAs({
                elements: [conversation],
                labelID,
                status: MARK_AS_STATUS.READ,
                sourceAction: SOURCE_ACTION.MESSAGE_VIEW,
                silent: true,
            });
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps -- autofix-eslint-30ECB6
    }, [conversation]);

    const handleClickUnreadNotification = (messageID: string) => {
        handleReadMessage(messageID);
        expandMessage(messageID);
    };

    const trashWarningRef = useRef<HTMLDivElement>(null);
    const onlyTrashInConversation = !loadingMessages && !filteredMessages.length;

    useEffect(() => {
        if (onlyTrashInConversation) {
            // unblock J/K shortcuts
            setTimeout(onMessageReady);
            if (!columnLayout) {
                trashWarningRef.current?.parentElement?.focus();
            }
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps -- autofix-eslint-7225C9
    }, [onlyTrashInConversation, conversationID, columnLayout]);

    return showConversationError ? (
        <ConversationErrorBanner errors={conversationState?.errors} onRetry={handleRetry} />
    ) : (
        <Scroll className={clsx([hidden && 'hidden'])} customContainerRef={containerRef}>
            <ConversationHeader
                className={clsx([hidden && 'hidden'])}
                loading={loadingConversation}
                element={conversation}
            />
            <div ref={wrapperRef} className="flex-1 px-4 w-full">
                <div className="outline-none" ref={elementRef} tabIndex={-1}>
                    {showMessagesError ? (
                        <ConversationErrorBanner errors={conversationState?.errors} onRetry={handleRetry} />
                    ) : null}
                    {showTrashWarning && (
                        <TrashWarning ref={trashWarningRef} inTrash={inTrash} filter={filter} onToggle={toggleFilter} />
                    )}
                    {sortedMessages.map((message, index) => (
                        <MessageView
                            key={message.ID}
                            ref={(ref) => {
                                messageViewsRefs.current[message.ID] = ref || undefined;
                            }}
                            labelID={labelID}
                            conversationMode
                            loading={loadingMessages}
                            message={message}
                            labels={labels}
                            mailSettings={mailSettings}
                            conversationIndex={index}
                            conversationID={conversationID}
                            onBack={onBack}
                            onFocus={handleFocus}
                            onBlur={handleBlur}
                            hasFocus={index === focusIndex}
                            onMessageReady={onMessageReady}
                            columnLayout={columnLayout}
                            isComposerOpened={isComposerOpened}
                            containerRef={containerRef}
                            wrapperRef={wrapperRef}
                            onReadMessage={handleReadMessage}
                        />
                    ))}
                </div>
            </div>

            <UnreadMessages messagesIDs={unreadMessageAfterTimeMarkerIds} onClick={handleClickUnreadNotification} />
        </Scroll>
    );
};

export default memo(ConversationView);
