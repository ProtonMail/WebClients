import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import { c } from 'ttag';

import useActiveBreakpoint from '@proton/components/hooks/useActiveBreakpoint';
import { useMeetDispatch, useMeetSelector } from '@proton/meet/store/hooks';
import { markChatMessagesAsSeen } from '@proton/meet/store/slices/chatAndReactionsSlice';
import { selectMeetingName } from '@proton/meet/store/slices/currentMeeting';
import { selectLocalParticipantIdentity } from '@proton/meet/store/slices/participants/participantsSlice';
import {
    MeetingSideBars,
    selectChatFocusedMessageId,
    selectSideBarState,
    toggleSideBarState,
} from '@proton/meet/store/slices/uiStateSlice';
import type { MeetChatAttachment, MeetChatMessage } from '@proton/meet/types/types';
import { isParticipantMentioned } from '@proton/meet/utils/mentions/mentionToken';
import placeholder from '@proton/styles/assets/img/meet/chat-empty-state.png';
import placeholderSearch from '@proton/styles/assets/img/meet/search-empty-state.png';
import { useTheme } from '@proton/theme/ThemeProvider';
import { MotionModeSetting } from '@proton/theme/constants';
import { useFlag } from '@proton/unleash/useFlag';

import { SecurityShield } from '../../atoms/SecurityShield/SecurityShield';
import { SearchOpenButton } from '../../atoms/SideBar/SearchOpenButton';
import { SideBar } from '../../atoms/SideBar/SideBar';
import { SideBarTitle } from '../../atoms/SideBar/SideBarTitle';
import { useChatMessage } from '../../hooks/bridges/useChatMessage';
import { useChatMessageListNavigation } from '../../hooks/useChatMessageListNavigation';
import { type ChatRoomUpdate, useMeetingRoomUpdates } from '../../hooks/useMeetingRoomUpdates';
import { useMessagePlainText } from '../../hooks/useMessagePlainText';
import { useScrollChatToMessage } from '../../hooks/useScrollChatToMessage';
import { BreakoutAnnouncementChatItem } from '../BreakoutRooms/BreakoutAnnouncementChatItem';
import { ChatItem } from '../ChatItem/ChatItem';
import { ChatThread } from '../ChatItem/ChatThread';
import { ChatMessage } from '../ChatMessage/ChatMessage';
import { SideBarSearch } from '../SideBarSearch/SideBarSearch';
import { NewMessagePill } from './NewMessagePill';

import './Chat.scss';

const getUpdateKey = (item: ChatRoomUpdate) =>
    item.type === 'announcement' ? `announcement-${item.id}` : `${item.identity}-${item.timestamp}`;

interface ChatProps {
    isPictureInPicture?: boolean;
    onClose?: () => void;
}

export const Chat = ({ isPictureInPicture = false, onClose }: ChatProps) => {
    const dispatch = useMeetDispatch();
    const [isSearchOn, setIsSearchOn] = useState(false);
    const [searchExpression, setSearchExpression] = useState('');

    const [isScrolled, setIsScrolled] = useState(false);

    const [newMessageCount, setNewMessageCount] = useState(0);
    const [newMentionCount, setNewMentionCount] = useState(0);

    const meetingName = useMeetSelector(selectMeetingName);

    const isChatThreadsEnabled = useFlag('MeetChatThreads');
    const isMentionsEnabled = useFlag('MeetChatMentions');

    const sideBarState = useMeetSelector(selectSideBarState);

    const isChatOpen = isPictureInPicture || sideBarState[MeetingSideBars.Chat];

    const { viewportWidth } = useActiveBreakpoint();
    const isSmallScreen = viewportWidth['<=small'];

    const { information } = useTheme();
    const isMotionReduced = information.motionMode === MotionModeSetting.Reduce || information.features.animations;

    const focusedMessageId = useMeetSelector(selectChatFocusedMessageId);

    const meetingRoomUpdates = useMeetingRoomUpdates();

    const localIdentity = useMeetSelector(selectLocalParticipantIdentity);

    const { sendMessage } = useChatMessage();

    const { containerRef: messageListRef, navigationProps: messageListNavigationProps } =
        useChatMessageListNavigation<HTMLUListElement>();

    const scrollRef = useRef<HTMLDivElement>(null);
    const wasAtBottomRef = useRef(true);
    const prevMessageCountRef = useRef(0);
    const prevMainChatCountRef = useRef(0);
    const prevMainChatMentionCountRef = useRef(0);

    const resetNewMessages = () => {
        setNewMessageCount(0);
        setNewMentionCount(0);
    };

    const scrollToBottom = () => {
        const el = scrollRef.current;
        if (!el) {
            return;
        }
        el.scrollTo({ top: el.scrollHeight, behavior: isMotionReduced ? 'auto' : 'smooth' });
        wasAtBottomRef.current = true;
        resetNewMessages();
    };

    const sendRootMessage = (message: string, attachment?: MeetChatAttachment) => {
        const el = scrollRef.current;
        if (el) {
            el.scrollTop = el.scrollHeight;
        }
        wasAtBottomRef.current = true;
        resetNewMessages();
        return sendMessage(message, undefined, attachment);
    };

    const handleScroll = (event: React.UIEvent<HTMLDivElement>) => {
        setIsScrolled(event.currentTarget.scrollTop > 0);

        const el = scrollRef.current;
        if (!el) {
            return;
        }
        const isAtBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 10;
        wasAtBottomRef.current = isAtBottom;

        // Scrolling back to the bottom clears the pill.
        if (isAtBottom) {
            resetNewMessages();
        }
    };

    useEffect(() => {
        // Your own messages are never new to you, so they stay out of the pill counts.
        const mainChatMessages = meetingRoomUpdates.filter((item): item is MeetChatMessage => {
            if (item.type !== 'message' || item.identity === localIdentity) {
                return false;
            }
            const message = item as MeetChatMessage;
            return !message.topicId || message.topicId === message.id;
        });

        const mainChatMessageCount = mainChatMessages.length;
        const mainChatMentionCount = isMentionsEnabled
            ? mainChatMessages.filter((message) => isParticipantMentioned(message.message, localIdentity)).length
            : 0;

        const el = scrollRef.current;
        if (!el) {
            return;
        }
        const messageCount = meetingRoomUpdates.length;
        const prevCount = prevMessageCountRef.current;
        const mainChatDelta = mainChatMessageCount - prevMainChatCountRef.current;
        const mentionDelta = mainChatMentionCount - prevMainChatMentionCountRef.current;

        if (messageCount > prevCount) {
            if (wasAtBottomRef.current) {
                el.scrollTop = el.scrollHeight;
            } else if (mainChatDelta > 0) {
                setNewMessageCount((count) => count + mainChatDelta);

                if (mentionDelta > 0) {
                    setNewMentionCount((count) => count + mentionDelta);
                }
            }
        }
        prevMessageCountRef.current = messageCount;
        prevMainChatCountRef.current = mainChatMessageCount;
        prevMainChatMentionCountRef.current = mainChatMentionCount;
        // Running this effect if the length of updates changes
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [meetingRoomUpdates.length]);

    // Handle marking messages as seen
    useEffect(() => {
        if (isChatOpen && scrollRef.current) {
            // Opening at a focused message scrolls to it instead, and useScrollChatToMessage records
            // whether that landed at the bottom.
            if (!focusedMessageId) {
                scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
                wasAtBottomRef.current = true;
            }
            resetNewMessages();
        }

        if (isChatOpen) {
            dispatch(markChatMessagesAsSeen());
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isChatOpen, dispatch]);

    const lowerCaseSearchExpression = searchExpression.toLowerCase();

    const toMessagePlainText = useMessagePlainText();

    const filteredMeetingRoomUpdates =
        !isSearchOn || !searchExpression
            ? meetingRoomUpdates
            : meetingRoomUpdates.filter((item) => {
                  const { message, attachment } = item as MeetChatMessage;

                  return (
                      (!!message || !!attachment) &&
                      toMessagePlainText(message, attachment).toLowerCase().includes(lowerCaseSearchExpression)
                  );
              });

    // Group thread replies under their root message. A reply carries the thread `topicId` (which
    // points at the root message id) and is therefore rendered inside the root's thread rather than
    // as a standalone top-level entry. Threading is skipped while searching so no result is hidden.
    const threadView = useMemo(() => {
        const repliesByTopic = new Map<string, MeetChatMessage[]>();
        const replyIds = new Set<string>();

        for (const item of filteredMeetingRoomUpdates) {
            if (item.type === 'message') {
                const message = item as MeetChatMessage;
                if (message.topicId && message.topicId !== message.id) {
                    const replies = repliesByTopic.get(message.topicId) ?? [];
                    replies.push(message);
                    repliesByTopic.set(message.topicId, replies);
                    replyIds.add(message.id);
                }
            }
        }

        return filteredMeetingRoomUpdates
            .filter((item) => !(item.type === 'message' && replyIds.has((item as MeetChatMessage).id)))
            .map((item) => {
                if (item.type === 'message') {
                    const message = item as MeetChatMessage;
                    return {
                        root: message,
                        replies: repliesByTopic.get(message.id) ?? [],
                        isRootMissing: message.isMissingRoot,
                    };
                }

                return { root: item, replies: [] as MeetChatMessage[], isRootMissing: false };
            });
    }, [filteredMeetingRoomUpdates]);

    const isFlatList = isSearchOn || !isChatThreadsEnabled;
    const bottomRowUpdate = isFlatList ? filteredMeetingRoomUpdates.at(-1) : threadView.at(-1)?.root;
    const bottomRowKey = bottomRowUpdate && getUpdateKey(bottomRowUpdate);

    // A reaction or an opened reply field grows the bottom row without adding an update.
    useEffect(() => {
        const scrollContainer = scrollRef.current;
        const bottomRow = messageListRef.current?.lastElementChild;
        if (!scrollContainer || !bottomRow) {
            return;
        }
        // A ResizeObserver only reports during its own window's rendering steps, and the chat can render in a
        // Picture-in-Picture window.
        const { ResizeObserver } = bottomRow.ownerDocument.defaultView ?? window;
        const observer = new ResizeObserver(() => {
            if (wasAtBottomRef.current) {
                scrollContainer.scrollTop = scrollContainer.scrollHeight;
            }
        });
        observer.observe(bottomRow);
        return () => observer.disconnect();
    }, [isChatOpen, bottomRowKey, messageListRef]);

    useLayoutEffect(() => {
        if (focusedMessageId) {
            setIsSearchOn(false);
            setSearchExpression('');
        }
    }, [focusedMessageId]);

    useScrollChatToMessage(scrollRef, { wasAtBottomRef, contentKey: threadView });

    const hasNoMessages = !meetingRoomUpdates.length;

    const renderUpdate = (item: ChatRoomUpdate) =>
        item.type === 'announcement' ? (
            <BreakoutAnnouncementChatItem item={item} />
        ) : (
            <ChatItem item={item} meetingName={meetingName} />
        );

    if (!isChatOpen) {
        return null;
    }

    return (
        <SideBar
            onClose={onClose ?? (() => dispatch(toggleSideBarState(MeetingSideBars.Chat)))}
            aria-label={c('Aria').t`Chat`}
            trapFocus={!isPictureInPicture}
            absoluteHeader={true}
            isScrolled={isScrolled}
            paddingClassName="py-4"
            header={
                <div className="flex items-center">
                    {!isSearchOn && (
                        <div className="text-semibold flex items-center">
                            <SecurityShield title={c('Info').t`End-to-end encryption is active for this chat.`} />

                            <SideBarTitle className="m-0">{c('Title').t`Chat`}</SideBarTitle>
                        </div>
                    )}
                    {isSearchOn && (
                        <SideBarSearch
                            searchExpression={searchExpression}
                            setSearchExpression={setSearchExpression}
                            setIsSearchOn={setIsSearchOn}
                            placeholder={c('Placeholder').t`Find...`}
                        />
                    )}
                </div>
            }
            headerActions={
                !isSearchOn && (
                    <SearchOpenButton
                        aria-label={c('Alt').t`Open chat message search`}
                        onClick={() => setIsSearchOn(true)}
                    />
                )
            }
        >
            <section
                ref={scrollRef}
                className="flex-1 overflow-y-auto w-full flex flex-column flex-nowrap pb-4 px-4 message-list"
                onScroll={handleScroll}
            >
                {!isSearchOn && hasNoMessages && (
                    <div
                        className="flex flex-column items-center justify-center my-auto mx-auto w-full max-w-custom"
                        style={{ '--max-w-custom': '17.5rem' }}
                    >
                        <img
                            className="w-custom h-custom mb-2"
                            src={placeholder}
                            alt=""
                            style={{ '--w-custom': '3rem', '--h-custom': '3rem' }}
                        />
                        <div className="text-center color-disabled">
                            {isSmallScreen
                                ? c('Info').t`End to end encrypted chat`
                                : c('Info')
                                      .t`This is an end to end encrypted chat with ephemeral messages, which disappear at the end of the call.`}
                        </div>
                    </div>
                )}
                {isSearchOn && filteredMeetingRoomUpdates.length === 0 && (
                    <div
                        className="flex flex-column items-center justify-center my-auto mx-auto w-full max-w-custom"
                        style={{ '--max-w-custom': '17.5rem' }}
                    >
                        <img
                            className="w-custom h-custom mb-2"
                            src={placeholderSearch}
                            alt=""
                            style={{ '--w-custom': '3rem', '--h-custom': '3rem' }}
                        />
                        <div className="text-center color-disabled">{c('Info').t`No search results`}</div>
                    </div>
                )}
                {/* Messages already announced by the centralized announcer */}
                <ul
                    {...messageListNavigationProps}
                    className="unstyled m-0 p-0"
                    aria-label={c('Aria').t`Chat messages`}
                >
                    {isFlatList
                        ? filteredMeetingRoomUpdates.map((item) => (
                              <li key={getUpdateKey(item)}>{renderUpdate(item)}</li>
                          ))
                        : threadView.map(({ root, replies, isRootMissing }) => (
                              <li key={getUpdateKey(root)}>
                                  {root.type === 'message' ? (
                                      <ChatThread
                                          rootMessage={root as MeetChatMessage}
                                          replies={replies}
                                          meetingName={meetingName}
                                          isRootMissing={isRootMissing}
                                      />
                                  ) : (
                                      renderUpdate(root)
                                  )}
                              </li>
                          ))}
                </ul>
            </section>
            <div className="relative">
                {!isSearchOn && newMessageCount > 0 && (
                    <div
                        className="absolute bottom-custom left-0 right-0 flex justify-center"
                        style={{ '--bottom-custom': '100%' }}
                    >
                        <NewMessagePill
                            newMessageCount={newMessageCount}
                            newMentionCount={newMentionCount}
                            onScrollToBottom={scrollToBottom}
                            onDismiss={resetNewMessages}
                        />
                    </div>
                )}
                <ChatMessage onMessageSend={sendRootMessage} />
            </div>
        </SideBar>
    );
};
