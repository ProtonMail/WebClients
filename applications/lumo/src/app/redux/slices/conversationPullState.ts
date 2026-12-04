import { createAction, createReducer } from '@reduxjs/toolkit';

import type { ConversationId } from '../../types';
import { pullConversationSuccess } from './core/conversations';

export type ConversationPullState = {
    /** Conversations whose message list is being fetched from the server. */
    pulling: Partial<Record<ConversationId, true>>;
    /** Number of live messages the server listed in the last fetch of each conversation. */
    listedMessageCount: Partial<Record<ConversationId, number>>;
};

export const conversationPullStarted = createAction<ConversationId>('lumo/conversationPullState/started');
export const conversationPullSettled = createAction<ConversationId>('lumo/conversationPullState/settled');

const initialState: ConversationPullState = { pulling: {}, listedMessageCount: {} };

export const conversationPullStateReducer = createReducer<ConversationPullState>(initialState, (builder) => {
    builder
        .addCase(conversationPullStarted, (state, action) => {
            state.pulling[action.payload] = true;
        })
        .addCase(conversationPullSettled, (state, action) => {
            delete state.pulling[action.payload];
        })
        .addCase(pullConversationSuccess, (state, action) => {
            const { conversation, messages } = action.payload;
            state.listedMessageCount[conversation.id] = messages.filter((message) => !message.deleted).length;
        });
});
