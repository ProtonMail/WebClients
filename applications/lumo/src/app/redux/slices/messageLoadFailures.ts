import { createAction, createReducer } from '@reduxjs/toolkit';

import type { RemoteMessage } from '../../remote/types';
import type { Message, MessageId } from '../../types';
import { isEmptyMessagePriv } from '../../types';
import { addMessage, addMessages, pullMessageFailure, pullMessageRequest } from './core/messages';

/** Listed messages whose body could not be fetched or decrypted, keyed by id, with what is needed to retry. */
export type MessageLoadFailureMap = Partial<Record<MessageId, RemoteMessage>>;

export const messageDecryptionFailed = createAction<RemoteMessage>('lumo/messageLoadFailures/decryptionFailed');

const initialState: MessageLoadFailureMap = {};

export const messageLoadFailuresReducer = createReducer<MessageLoadFailureMap>(initialState, (builder) => {
    builder
        .addCase(pullMessageFailure, (state, action) => {
            state[action.payload.id] = action.payload;
        })
        .addCase(messageDecryptionFailed, (state, action) => {
            state[action.payload.id] = action.payload;
        })
        .addCase(pullMessageRequest, (state, action) => {
            delete state[action.payload.id];
        })
        .addCase(addMessage, (state, action) => {
            // The payload is a full Message whenever it carries a body.
            if (!isEmptyMessagePriv(action.payload as Message)) {
                delete state[action.payload.id];
            }
        })
        .addCase(addMessages, (state, action) => {
            // Same rule as addMessage, for each message of the batch.
            for (const message of action.payload) {
                if (!isEmptyMessagePriv(message as Message)) {
                    delete state[message.id];
                }
            }
        });
});
