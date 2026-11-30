import type { ReactNode } from 'react';
import { Provider } from 'react-redux';

import { configureStore } from '@reduxjs/toolkit';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { vi } from 'vitest';

import { useMeetSelector } from '@proton/meet/store/hooks';
import {
    addChatMessages,
    chatAndReactionsReducer,
    selectChatMessage,
} from '@proton/meet/store/slices/chatAndReactionsSlice';
import { openChatAtMessage, uiStateReducer } from '@proton/meet/store/slices/uiStateSlice';
import type { MeetChatMessage } from '@proton/meet/types/types';
import { ProtonStoreContext } from '@proton/react-redux-store/ProtonStoreContext';

import { ChatThread } from './ChatThread';

vi.mock('@proton/theme/ThemeProvider', () => ({
    useTheme: () => ({ information: { motionMode: 'no-preference', features: { animations: false } } }),
}));

vi.mock('../../hooks/bridges/useChatMessage', () => ({
    useChatMessage: () => ({ sendMessage: vi.fn() }),
}));

vi.mock('./ChatItem', () => ({
    ChatItem: ({ item, onReply, onRemove }: { item: MeetChatMessage; onReply?: () => void; onRemove?: () => void }) => (
        <section aria-label={item.message} tabIndex={-1} data-chat-message-row="">
            {item.message}
            {onReply && (
                <button type="button" onClick={onReply}>
                    Reply
                </button>
            )}
            {onRemove && (
                <>
                    <button type="button" onClick={onRemove}>
                        Try again
                    </button>
                    <button type="button" onClick={onRemove}>
                        Discard
                    </button>
                </>
            )}
        </section>
    ),
}));

vi.mock('../ChatMessage/ChatMessage', () => ({
    ChatMessage: ({ autoFocus }: { autoFocus?: boolean }) => <input aria-label="Reply field" autoFocus={autoFocus} />,
}));

const message = (id: string, text: string, topicId?: string, timestamp = 1): MeetChatMessage =>
    ({
        id,
        type: 'message',
        identity: 'local-user',
        name: 'Local',
        timestamp,
        message: text,
        topicId,
        seen: true,
    }) as unknown as MeetChatMessage;

const createReplies = (count: number) =>
    Array.from({ length: count }, (_, index) => message(`reply-${index + 1}`, `Reply ${index + 1}`, 'root', index + 2));

const ThreadWithStoredRoot = ({ replies }: { replies: MeetChatMessage[] }) => {
    const rootMessage = useMeetSelector((state) => selectChatMessage(state, 'root')) as MeetChatMessage;
    return <ChatThread rootMessage={rootMessage} replies={replies} />;
};

const renderThread = ({
    replies = [message('reply', 'First reply', 'root')],
    focusedMessageId,
}: { replies?: MeetChatMessage[]; focusedMessageId?: string } = {}) => {
    const store = configureStore({ reducer: { ...chatAndReactionsReducer, ...uiStateReducer } });
    store.dispatch(addChatMessages([message('root', 'Root')]));
    if (focusedMessageId) {
        store.dispatch(openChatAtMessage(focusedMessageId));
    }

    const { rerender } = render(<ThreadWithStoredRoot replies={replies} />, {
        wrapper: ({ children }: { children: ReactNode }) => (
            <Provider store={store} context={ProtonStoreContext}>
                {children}
            </Provider>
        ),
    });

    return { setReplies: (nextReplies: MeetChatMessage[]) => rerender(<ThreadWithStoredRoot replies={nextReplies} />) };
};

const getShownReplies = () =>
    screen.queryAllByRole('region', { name: /^Reply \d+$/ }).map((row) => row.getAttribute('aria-label'));

const queryEarlierRepliesLink = () => screen.queryByRole('button', { name: /^Show \d+ earlier repl/ });

const clickOnReply = (reply: string, action: 'Try again' | 'Discard') =>
    fireEvent.click(within(screen.getByRole('region', { name: reply })).getByRole('button', { name: action }));

const withoutReply = (replies: MeetChatMessage[], text: string) => replies.filter((reply) => reply.message !== text);

describe('ChatThread', () => {
    let scrollIntoView: ReturnType<typeof vi.fn>;

    beforeEach(() => {
        scrollIntoView = vi.fn();
        Element.prototype.scrollIntoView = scrollIntoView as unknown as Element['scrollIntoView'];
        vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
            callback(0);
            return 0;
        });
    });

    afterEach(() => {
        cleanup();
        vi.restoreAllMocks();
    });

    it('scrolls the whole reply field into view when Reply opens it', () => {
        renderThread();
        expect(scrollIntoView).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole('button', { name: 'Reply' }));

        expect(scrollIntoView).toHaveBeenCalledTimes(1);
        expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest', behavior: 'smooth' });
        expect(scrollIntoView.mock.contexts[0]).toBe(document.querySelector('.chat-thread-reply'));
    });

    it('leaves the chat where it is when focus returns to an open reply field', () => {
        renderThread();
        fireEvent.click(screen.getByRole('button', { name: 'Reply' }));
        scrollIntoView.mockClear();

        const field = screen.getByRole('textbox', { name: 'Reply field' });
        act(() => {
            field.blur();
            field.focus();
        });

        expect(scrollIntoView).not.toHaveBeenCalled();
    });

    describe('earlier replies', () => {
        it('shows no link for a thread without replies', () => {
            renderThread({ replies: [] });

            expect(getShownReplies()).toEqual([]);
            expect(queryEarlierRepliesLink()).toBeNull();
        });

        it('shows all replies and no link for a thread with 3 replies', () => {
            renderThread({ replies: createReplies(3) });

            expect(getShownReplies()).toEqual(['Reply 1', 'Reply 2', 'Reply 3']);
            expect(queryEarlierRepliesLink()).toBeNull();
        });

        it('shows the latest 3 of 20 replies under a link to the 17 earlier ones', () => {
            renderThread({ replies: createReplies(20) });

            expect(getShownReplies()).toEqual(['Reply 18', 'Reply 19', 'Reply 20']);
            expect(screen.getByRole('button', { name: 'Show 17 earlier replies' })).toBeInTheDocument();
        });

        it('reveals every earlier reply oldest first and focuses the oldest one', () => {
            renderThread({ replies: createReplies(20) });

            fireEvent.click(screen.getByRole('button', { name: 'Show 17 earlier replies' }));

            expect(getShownReplies()).toEqual(createReplies(20).map((reply) => reply.message));
            expect(queryEarlierRepliesLink()).toBeNull();
            expect(screen.getByRole('region', { name: 'Reply 1' })).toHaveFocus();
        });

        it('goes back to the latest 3 replies when the thread is collapsed and reopened', () => {
            renderThread({ replies: createReplies(5) });
            fireEvent.click(screen.getByRole('button', { name: 'Show 2 earlier replies' }));

            fireEvent.click(screen.getByRole('button', { name: '5 replies' }));
            fireEvent.click(screen.getByRole('button', { name: 'View 5 replies' }));

            expect(getShownReplies()).toEqual(['Reply 3', 'Reply 4', 'Reply 5']);
            expect(screen.getByRole('button', { name: 'Show 2 earlier replies' })).toBeInTheDocument();
        });

        it('shows every reply when the chat opens at a reply that would be hidden', () => {
            renderThread({ replies: createReplies(5), focusedMessageId: 'reply-1' });

            expect(getShownReplies()).toEqual(['Reply 1', 'Reply 2', 'Reply 3', 'Reply 4', 'Reply 5']);
            expect(queryEarlierRepliesLink()).toBeNull();
        });

        describe('while the thread stays open', () => {
            it('shows the latest 3 of 4 replies under a link to the earlier one', () => {
                renderThread({ replies: createReplies(4) });

                expect(getShownReplies()).toEqual(['Reply 2', 'Reply 3', 'Reply 4']);
                expect(screen.getByRole('button', { name: 'Show 1 earlier reply' })).toBeInTheDocument();
            });

            it('adds a new reply below the shown ones and keeps the same earlier replies hidden', () => {
                const { setReplies } = renderThread({ replies: createReplies(4) });

                setReplies(createReplies(5));

                expect(getShownReplies()).toEqual(['Reply 2', 'Reply 3', 'Reply 4', 'Reply 5']);
                expect(screen.getByRole('button', { name: 'Show 1 earlier reply' })).toBeInTheDocument();
            });

            it('shows all 3 remaining replies and no link once a reply of 4 is discarded', () => {
                const replies = createReplies(4);
                const { setReplies } = renderThread({ replies });

                clickOnReply('Reply 4', 'Discard');
                setReplies(withoutReply(replies, 'Reply 4'));

                expect(getShownReplies()).toEqual(['Reply 1', 'Reply 2', 'Reply 3']);
                expect(queryEarlierRepliesLink()).toBeNull();
            });

            it('keeps a reply shown after a discard when a new reply arrives', () => {
                const replies = createReplies(4);
                const { setReplies } = renderThread({ replies });
                clickOnReply('Reply 4', 'Discard');
                setReplies(withoutReply(replies, 'Reply 4'));

                setReplies([...withoutReply(replies, 'Reply 4'), createReplies(5)[4]]);

                expect(getShownReplies()).toEqual(['Reply 1', 'Reply 2', 'Reply 3', 'Reply 5']);
                expect(queryEarlierRepliesLink()).toBeNull();
            });

            it('keeps every reply shown while a failed reply of 4 is sent again', () => {
                const replies = createReplies(4);
                const { setReplies } = renderThread({ replies });

                clickOnReply('Reply 4', 'Try again');
                setReplies(withoutReply(replies, 'Reply 4'));
                expect(getShownReplies()).toEqual(['Reply 1', 'Reply 2', 'Reply 3']);

                setReplies([...withoutReply(replies, 'Reply 4'), message('reply-4-again', 'Reply 4', 'root', 10)]);
                expect(getShownReplies()).toEqual(['Reply 1', 'Reply 2', 'Reply 3', 'Reply 4']);
                expect(queryEarlierRepliesLink()).toBeNull();
            });

            it('keeps every reply shown when one is discarded after the earlier ones were revealed', () => {
                const replies = createReplies(20);
                const { setReplies } = renderThread({ replies });
                fireEvent.click(screen.getByRole('button', { name: 'Show 17 earlier replies' }));

                clickOnReply('Reply 20', 'Discard');
                setReplies(withoutReply(replies, 'Reply 20'));

                expect(getShownReplies()).toEqual(createReplies(19).map((reply) => reply.message));
                expect(queryEarlierRepliesLink()).toBeNull();
            });

            it('goes back to the latest 3 replies when the thread is collapsed and reopened after a discard', () => {
                const replies = createReplies(4);
                const { setReplies } = renderThread({ replies });
                clickOnReply('Reply 4', 'Discard');
                setReplies(withoutReply(replies, 'Reply 4'));
                setReplies([...withoutReply(replies, 'Reply 4'), createReplies(5)[4]]);

                fireEvent.click(screen.getByRole('button', { name: '4 replies' }));
                fireEvent.click(screen.getByRole('button', { name: 'View 4 replies' }));

                expect(getShownReplies()).toEqual(['Reply 2', 'Reply 3', 'Reply 5']);
                expect(screen.getByRole('button', { name: 'Show 1 earlier reply' })).toBeInTheDocument();
            });
        });
    });
});
