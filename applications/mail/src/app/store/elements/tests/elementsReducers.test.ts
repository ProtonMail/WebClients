import type { Draft } from '@reduxjs/toolkit';

import type { Conversation } from '@proton/mail-message/models/conversation';
import type { NewsletterSubscription } from '@proton/shared/lib/interfaces/NewsletterSubscription';
import type { Message } from '@proton/shared/lib/interfaces/mail/Message';

import {
    markConversationsAsReadPending,
    markConversationsAsReadRejected,
    markConversationsAsUnreadRejected,
    markMessagesAsReadPending,
    markMessagesAsUnreadRejected,
    markNewsletterElementsAsReadPending,
} from '../elementsReducers';
import type { ElementsState } from '../elementsTypes';

describe('elementsReducers', () => {
    const labelID = '1';
    const messageID1 = 'Message-1';
    const messageID2 = 'Message-2';
    const conversationID = 'Conversation-1';
    const newsletterSubscriptionID1 = '1';
    const newsletterSubscriptionID2 = '2';
    let state: Draft<ElementsState>;
    let message1: Message;
    let message2: Message;
    let conversation1: Conversation;

    beforeEach(() => {
        message1 = {
            ID: messageID1,
            Unread: 0,
            LabelIDs: [labelID],
            ConversationID: conversationID,
            NewsletterSubscriptionID: newsletterSubscriptionID1,
        } as Message;
        message2 = {
            ID: messageID2,
            Unread: 1,
            LabelIDs: [labelID],
            ConversationID: conversationID,
            NewsletterSubscriptionID: newsletterSubscriptionID2,
        } as Message;
        conversation1 = {
            ID: conversationID,
            ContextNumUnread: 1,
            NumUnread: 1,
            Labels: [{ ID: labelID, ContextNumUnread: 1 }],
        } as Conversation;
        state = {
            elements: {
                [messageID1]: message1,
                [messageID2]: message2,
                [conversationID]: conversation1,
            },
            total: {},
            params: {
                filter: {},
                conversationMode: true,
            },
        } as unknown as Draft<ElementsState>;
    });

    describe('markMessagesAsReadPending', () => {
        it('should mark messages as read and update conversation', () => {
            markMessagesAsReadPending(state, {
                type: 'mailbox/markMessagesAsRead',
                payload: undefined,
                meta: {
                    arg: {
                        messages: [message1, message2],
                        conversations: [conversation1],
                        labelID,
                    },
                },
            });

            expect(state.elements).toEqual({
                [messageID1]: { ...message1, Unread: 0 },
                [messageID2]: { ...message2, Unread: 0 },
                [conversationID]: {
                    ...conversation1,
                    ContextNumUnread: 0,
                    NumUnread: 0,
                    Labels: [{ ...conversation1?.Labels?.[0], ContextNumUnread: 0 }],
                },
            });
        });
    });

    describe('markConversationsAsReadPending', () => {
        it('should mark conversations as read and update all messages attached to the conversations', () => {
            markConversationsAsReadPending(state, {
                type: 'mailbox/markConversationsAsRead',
                payload: undefined,
                meta: {
                    arg: {
                        conversations: [conversation1],
                        labelID,
                    },
                },
            });

            expect(state.elements).toEqual({
                [messageID1]: { ...message1, Unread: 0 },
                [messageID2]: { ...message2, Unread: 0 },
                [conversationID]: {
                    ...conversation1,
                    ContextNumUnread: 0,
                    NumUnread: 0,
                    Labels: [{ ...conversation1?.Labels?.[0], ContextNumUnread: 0 }],
                },
            });
        });
    });

    describe('snooze reminder', () => {
        it('should clear DisplaySnoozedReminder on an already read conversation', () => {
            state.elements[conversationID] = {
                ...conversation1,
                ContextNumUnread: 0,
                NumUnread: 0,
                Labels: [{ ...conversation1?.Labels?.[0], ContextNumUnread: 0 }],
                DisplaySnoozedReminder: true,
            } as any;
            markConversationsAsReadPending(state, {
                type: 'mailbox/markConversationsAsRead',
                payload: undefined,
                meta: { arg: { conversations: [state.elements[conversationID] as Conversation], labelID } },
            });
            const element = state.elements[conversationID] as Conversation;
            expect(element.DisplaySnoozedReminder).toBe(false);
            expect(element.NumUnread).toBe(0);
        });

        it('should clear DisplaySnoozedReminder on an already read message', () => {
            state.elements[messageID1] = { ...message1, Unread: 0, DisplaySnoozedReminder: true } as any;
            markMessagesAsReadPending(state, {
                type: 'mailbox/markMessagesAsRead',
                payload: undefined,
                meta: { arg: { messages: [message1 as any], conversations: [], labelID } },
            });
            expect((state.elements[messageID1] as any).DisplaySnoozedReminder).toBe(false);
        });

        it('should clear message elements of an already read reminded conversation', () => {
            state.elements[conversationID] = {
                ...conversation1,
                ContextNumUnread: 0,
                Labels: [{ ...conversation1?.Labels?.[0], ContextNumUnread: 0 }],
                DisplaySnoozedReminder: true,
            } as any;
            state.elements[messageID1] = { ...message1, DisplaySnoozedReminder: true } as any;
            markConversationsAsReadPending(state, {
                type: 'mailbox/markConversationsAsRead',
                payload: undefined,
                meta: { arg: { conversations: [state.elements[conversationID] as Conversation], labelID } },
            });
            expect((state.elements[messageID1] as any).DisplaySnoozedReminder).toBe(false);
        });
    });

    describe('snooze reminder rollback', () => {
        it('should not clear the reminder when rolling back a failed mark as unread', () => {
            state.elements[conversationID] = { ...conversation1, DisplaySnoozedReminder: true } as any;
            markConversationsAsUnreadRejected(state, {
                type: 'mailbox/markConversationsAsUnread/rejected',
                payload: undefined,
                meta: { arg: { conversations: [conversation1], labelID } },
            } as any);
            expect((state.elements[conversationID] as Conversation).DisplaySnoozedReminder).toBe(true);
        });

        it('should restore the unread state and the reminder when marking a conversation as read fails', () => {
            state.elements[conversationID] = { ...conversation1, DisplaySnoozedReminder: true } as any;
            // What the thunk receives: a copy of the conversation as it was when the user acted
            const conversationBeforeAction = structuredClone(state.elements[conversationID]) as Conversation;
            const action = {
                type: 'mailbox/markConversationsAsRead',
                payload: undefined,
                meta: { arg: { conversations: [conversationBeforeAction], labelID } },
            };

            markConversationsAsReadPending(state, action);
            const readConversation = state.elements[conversationID] as Conversation;
            expect(readConversation.ContextNumUnread).toBe(0);
            expect(readConversation.DisplaySnoozedReminder).toBe(false);

            markConversationsAsReadRejected(state, action as any);
            const rolledBack = state.elements[conversationID] as Conversation;
            expect(rolledBack.ContextNumUnread).toBe(1);
            expect(rolledBack.Labels?.[0].ContextNumUnread).toBe(1);
            expect(rolledBack.DisplaySnoozedReminder).toBe(true);
        });

        it('should not clear the message reminder when rolling back a failed mark as unread', () => {
            state.elements[messageID1] = { ...message1, Unread: 1, DisplaySnoozedReminder: true } as any;
            markMessagesAsUnreadRejected(state, {
                type: 'mailbox/markMessagesAsUnread/rejected',
                payload: undefined,
                meta: { arg: { messages: [message1 as any], conversations: [], labelID } },
            } as any);
            expect((state.elements[messageID1] as any).DisplaySnoozedReminder).toBe(true);
        });
    });

    describe('markNewsletterElementsAsReadPending', () => {
        it('should not mark message as unread if already read', () => {
            markNewsletterElementsAsReadPending(state, {
                type: 'mailbox/markNewsletterElementsAsRead',
                payload: undefined,
                meta: {
                    arg: {
                        data: {
                            MarkAsRead: true,
                            ApplyTo: 'Existing',
                        },
                        subscription: {
                            ID: newsletterSubscriptionID1,
                        } as NewsletterSubscription,
                    },
                    requestId: 'test-request-id',
                    requestStatus: 'pending',
                },
            });

            expect(state.elements).toEqual({
                [messageID1]: { ...message1, Unread: 0 },
                [messageID2]: { ...message2, Unread: 1 },
                [conversationID]: conversation1,
            });
        });

        it('should mark message as unread if not already read', () => {
            markNewsletterElementsAsReadPending(state, {
                type: 'mailbox/markNewsletterElementsAsRead',
                payload: undefined,
                meta: {
                    arg: {
                        data: {
                            MarkAsRead: true,
                            ApplyTo: 'Existing',
                        },
                        subscription: {
                            ID: newsletterSubscriptionID2,
                        } as NewsletterSubscription,
                    },
                    requestId: 'test-request-id',
                    requestStatus: 'pending',
                },
            });

            expect(state.elements).toEqual({
                [messageID1]: { ...message1, Unread: 0 },
                [messageID2]: { ...message2, Unread: 0 },
                [conversationID]: conversation1,
            });
        });

        it('should not mark elements as read if the action is not "mark as read"', () => {
            markNewsletterElementsAsReadPending(state, {
                type: 'mailbox/markNewsletterElementsAsRead',
                payload: undefined,
                meta: {
                    arg: {
                        data: {
                            MarkAsRead: false,
                            ApplyTo: 'Existing',
                        },
                        subscription: {
                            ID: newsletterSubscriptionID2,
                        } as NewsletterSubscription,
                    },
                    requestId: 'test-request-id',
                    requestStatus: 'pending',
                },
            });

            expect(state.elements).toEqual({
                [messageID1]: message1,
                [messageID2]: message2,
                [conversationID]: conversation1,
            });
        });
    });
});
