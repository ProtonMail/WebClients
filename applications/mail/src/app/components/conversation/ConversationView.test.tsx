import { act, fireEvent, screen, waitFor } from '@testing-library/react';

import { mockDefaultBreakpoints } from '@proton/components/testing/mockUseActiveBreakpoint';
import { LOAD_RETRY_DELAY } from '@proton/mail-message/constants';
import type { Conversation } from '@proton/mail-message/models/conversation';
import type { ConversationState } from '@proton/mail-message/store/conversations/conversationsTypes';
import * as messageDraftActions from '@proton/mail-message/store/messages/draft/messagesDraftActions';
import type { MessageState, PublicPrivateKey } from '@proton/mail-message/store/messages/messagesTypes';
import { initialize as initializeMessage } from '@proton/mail-message/store/messages/read/messagesReadActions';
import type { MailSettings } from '@proton/shared/lib/interfaces/MailSettings';
import type { Message } from '@proton/shared/lib/interfaces/mail/Message';
import range from '@proton/utils/range';

import { addApiMock } from '../../helpers/tests/api';
import { assertFocus } from '../../helpers/tests/assertion';
import { addApiKeys } from '../../helpers/tests/crypto';
import { clearAll, mockConsole, waitForSpyCall } from '../../helpers/tests/helper';
import { mailTestRender } from '../../helpers/tests/render';
// mock useGetMessageKeys on-the-fly when needed
import { useGetMessageKeys } from '../../hooks/message/useGetMessageKeys';
import {
    initialize as initializeConversation,
    updateConversation,
} from '../../store/conversations/conversationsActions';
import { newElementsState } from '../../store/elements/elementsSlice';
import ConversationView from './ConversationView';

vi.mock('../../hooks/message/useGetMessageKeys');
const mockUseGetMessageKeys = () => {
    // empty return value since the result is not used in these tests; if this were to change,
    // this mock should be dropped a valid key setup should be put in place.
    vi.mocked(useGetMessageKeys).mockReturnValue(async () => ({}) as PublicPrivateKey);
};

vi.setConfig({ testTimeout: 20000 });

// The view reads the current label from the store
const preloadedState = { elements: newElementsState({ params: { labelID: 'labelID' } }) };

describe('ConversationView', () => {
    const props = {
        hidden: false,
        conversationID: 'conversationID',
        mailSettings: {} as MailSettings,
        onBack: vi.fn(),
        onCompose: vi.fn(),
        breakpoints: mockDefaultBreakpoints,
        onMessageReady: vi.fn(),
        columnLayout: true,
        isComposerOpened: false,
        containerRef: { current: null },
        currentFolder: 'INBOX',
    };
    const conversation = {
        ID: props.conversationID,
        Subject: 'conversation subject',
    } as Conversation;
    const message = {
        ID: 'messageID',
        Subject: 'message subject',
        Sender: {},
        Attachments: [] as any,
    } as Message;
    const conversationState = {
        Conversation: conversation,
        Messages: [message],
        loadRetry: 0,
        errors: {},
    } as ConversationState;

    const setup = async ({
        conversationStates,
        messageState,
    }: {
        conversationStates?: ConversationState[];
        messageState?: MessageState;
    }) => {
        const result = await mailTestRender(<></>, { preloadedState });
        const rerender = (newProps: Partial<typeof props> = {}) =>
            result.rerender(<ConversationView {...props} {...newProps} />);

        if (conversationStates) {
            conversationStates.forEach((conversationState) => {
                result.store.dispatch(initializeConversation(conversationState));

                conversationState.Messages?.forEach((message) => {
                    result.store.dispatch(initializeMessage({ localID: message.ID, data: message }));
                });
            });
        }

        if (messageState) {
            result.store.dispatch(initializeMessage(messageState));
        }

        await act(async () => {
            await rerender();
        });

        const messageElements = result.container.querySelectorAll<HTMLElement>(
            '[data-shortcut-target="message-container"]'
        );
        const message = messageElements[0];

        return {
            ...result,
            rerender,
            messageElements,
            left: () => fireEvent.keyDown(message, { key: 'ArrowLeft' }),
            down: () => fireEvent.keyDown(messageElements[0], { key: 'ArrowDown' }),
            ctrlDown: () => fireEvent.keyDown(messageElements[0], { key: 'ArrowDown', ctrlKey: true }),
            up: () => fireEvent.keyDown(messageElements[0], { key: 'ArrowUp' }),
            ctrlUp: () => fireEvent.keyDown(messageElements[0], { key: 'ArrowUp', ctrlKey: true }),
            enter: () => fireEvent.keyDown(messageElements[0], { key: 'Enter' }),
        };
    };

    beforeEach(clearAll);

    afterEach(() => {
        vi.useRealTimers();
    });

    describe('Store / State management', () => {
        it('should return store value', async () => {
            await setup({
                conversationStates: [conversationState],
                messageState: { localID: message.ID, data: message },
            });
            screen.getByText(conversation.Subject as string);
        });

        it('should update value if store is updated', async () => {
            const { rerender, store } = await setup({
                conversationStates: [conversationState],
                messageState: { localID: message.ID, data: message },
            });
            screen.getByText(conversation.Subject as string);

            const newSubject = 'other subject';

            act(() => {
                store.dispatch(
                    updateConversation({
                        ID: conversation.ID,
                        updates: { Conversation: { Subject: newSubject, ID: conversation.ID } },
                    })
                );
            });

            await act(async () => {
                await rerender();
            });
            screen.getByText(newSubject);
        });

        it('should launch api request when needed', async () => {
            const response = { Conversation: conversation, Messages: [message] };
            addApiMock(`mail/v4/conversations/${conversation.ID}`, () => response);
            await setup({});
            screen.getByText(conversation.Subject as string);
        });

        it('should change conversation when id change', async () => {
            const conversation2 = { ID: 'conversationID2', Subject: 'other conversation subject' } as Conversation;
            const conversationState2 = {
                Conversation: conversation2,
                Messages: [message],
                loadRetry: 0,
                errors: {},
            } as ConversationState;

            const { rerender } = await setup({
                conversationStates: [conversationState, conversationState2],
            });
            screen.getByText(conversation.Subject as string);

            await act(async () => {
                await rerender({ conversationID: conversation2.ID });
            });
            screen.getByText(conversation2.Subject as string);
        });

        it('should reorder by date when old conversation draft is sent', async () => {
            const conversationID = 'conversationID';
            const makeMessage = (title: string, time: number): Message =>
                ({
                    ID: title,
                    Subject: title,
                    Time: time,
                    Sender: { Name: title, Address: `${title.replaceAll(' ', '')}@test.fr` },
                    Attachments: [] as any,
                    Flags: {},
                    ConversationID: conversationID,
                }) as Message;
            const conversationState = {
                Conversation: { ID: conversationID, Subject: 'a subject' },
                Messages: [
                    makeMessage('test-message 1', new Date('2020-01-01').getTime()),
                    makeMessage('test-message 2', new Date('2020-01-02').getTime()),
                    makeMessage('test-message 3', new Date('2020-01-03').getTime()),
                ],
                loadRetry: 0,
                errors: {},
            };

            const { store } = await setup({ conversationStates: [conversationState] });

            const elements = screen.getAllByText('test-message', { exact: false });
            expect(elements[0].textContent).toContain('test-message 1');
            expect(elements[1].textContent).toContain('test-message 2');
            expect(elements[2].textContent).toContain('test-message 3');

            act(() => {
                // Consider message 2 is a draft and user sends it later
                store.dispatch(
                    messageDraftActions.sent(makeMessage('test-message 2', new Date('2020-01-04').getTime()))
                );
            });
            // List order should change after draft is sent because of the date change
            await waitFor(() => {
                const elementsReordered = screen.getAllByText('test-message ', { exact: false });
                expect(elementsReordered[0].textContent).toContain('test-message 1');
                expect(elementsReordered[1].textContent).toContain('test-message 3');
                expect(elementsReordered[2].textContent).toContain('test-message 2');
            });
        });
    });

    describe('Auto reload', () => {
        it('should reload a conversation if first request failed', async () => {
            vi.useFakeTimers({ shouldAdvanceTime: true });
            mockConsole();

            const response = { Conversation: conversation, Messages: [message] };
            const getSpy = vi.fn(() => {
                if (getSpy.mock.calls.length === 1) {
                    const error = new Error();
                    error.name = 'NetworkError';
                    throw error;
                }
                return response;
            });
            addApiMock(`mail/v4/conversations/${conversation.ID}`, getSpy);

            const { rerender } = await setup({});

            const header = screen.getByTestId('conversation-header') as HTMLHeadingElement;
            expect(header.getAttribute('class')).toContain('is-loading');

            await act(async () => {
                await vi.advanceTimersByTimeAsync(LOAD_RETRY_DELAY);
            });
            await waitFor(() => {
                expect(getSpy).toHaveBeenCalledTimes(2);
            });
            await act(async () => {
                await rerender();
            });

            expect(header.getAttribute('class')).not.toContain('is-loading');
            screen.getByText(conversation.Subject as string);
            expect(getSpy).toHaveBeenCalledTimes(2);
        });

        it('should show error banner after 4 attemps', async () => {
            vi.useFakeTimers({ shouldAdvanceTime: true });
            mockConsole();

            const getSpy = vi.fn(() => {
                const error = new Error();
                error.name = 'NetworkError';
                throw error;
            });
            addApiMock(`mail/v4/conversations/${conversation.ID}`, getSpy);

            await setup({});

            await act(async () => {
                await vi.advanceTimersByTimeAsync(LOAD_RETRY_DELAY);
            });
            await waitForSpyCall({ spy: getSpy, callTimes: 2 });
            await act(async () => {
                await vi.advanceTimersByTimeAsync(LOAD_RETRY_DELAY);
            });
            await waitForSpyCall({ spy: getSpy, callTimes: 3 });
            await act(async () => {
                await vi.advanceTimersByTimeAsync(LOAD_RETRY_DELAY);
            });
            await waitForSpyCall({ spy: getSpy, callTimes: 4 });

            screen.getByText('Network error', { exact: false });
            screen.getByText('Try again');
            expect(getSpy).toHaveBeenCalledTimes(4);

            vi.runAllTimers();
        });

        it('should retry when using the Try again button', async () => {
            const conversationState = {
                Conversation: { ID: conversation.ID },
                Messages: [],
                loadRetry: 4,
                errors: { network: [new Error()] },
            } as ConversationState;

            const response = { Conversation: conversation, Messages: [message] };
            addApiMock(`mail/v4/conversations/${conversation.ID}`, () => response);

            const { rerender } = await setup({ conversationStates: [conversationState] });

            const tryAgain = screen.getByText('Try again');
            fireEvent.click(tryAgain);

            await act(async () => {
                await rerender();
            });

            screen.getByText(conversation.Subject as string);
        });
    });

    describe('Hotkeys', () => {
        it('should focus item container on left', async () => {
            const TestComponent = (props: any) => {
                return (
                    <>
                        <div data-shortcut-target="item-container" tabIndex={-1}>
                            item container test
                        </div>
                        <ConversationView {...props} />
                    </>
                );
            };

            const { store, rerender, container } = await mailTestRender(<></>, { preloadedState });
            store.dispatch(initializeConversation(conversationState));
            await act(async () => {
                await rerender(<TestComponent {...props} />);
            });

            const itemContainer = container.querySelector('[data-shortcut-target="item-container"]');
            const firstMessage = container.querySelector('[data-shortcut-target="message-container"]') as HTMLElement;

            fireEvent.keyDown(firstMessage, { key: 'ArrowLeft' });

            assertFocus(itemContainer);
        });

        it('should navigate through messages with up and down', async () => {
            const messages = range(0, 10).map(
                (i) =>
                    ({
                        ID: `messageID${i}`,
                        Subject: `message subject ${i}`,
                    }) as Message
            );
            const conversationState = {
                Conversation: conversation,
                Messages: messages,
                loadRetry: 0,
                errors: {},
            } as ConversationState;

            const { messageElements, down, ctrlDown, up, ctrlUp } = await setup({
                conversationStates: [conversationState],
            });

            const isFocused = (element: HTMLElement) => element.dataset.hasfocus === 'true';

            down();
            expect(isFocused(messageElements[0])).toBe(true);
            down();
            expect(isFocused(messageElements[1])).toBe(true);
            down();
            expect(isFocused(messageElements[2])).toBe(true);
            up();
            expect(isFocused(messageElements[1])).toBe(true);
            up();
            expect(isFocused(messageElements[0])).toBe(true);
            ctrlDown();
            expect(isFocused(messageElements[9])).toBe(true);
            ctrlUp();
            expect(isFocused(messageElements[0])).toBe(true);
        });

        it('should open a message on enter', async () => {
            const senderEmail = 'sender@email.com';
            addApiKeys(false, senderEmail, []);

            mockUseGetMessageKeys(); // opening the conversation will trigger message initialization calls
            const messageMock = vi.fn(() => ({
                Message: { ID: message.ID, Attachments: [], Sender: { Name: '', Address: senderEmail } },
            }));
            addApiMock(`mail/v4/messages/${message.ID}`, messageMock);

            const { down, enter } = await setup({ conversationStates: [conversationState] });

            down();
            enter();

            await waitFor(() => expect(messageMock).toHaveBeenCalled());
        });
    });
});
