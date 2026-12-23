import { createAction, createReducer, isAnyOf } from '@reduxjs/toolkit';

import type { AttachmentId } from '../../types';
import { addAttachment, deleteAllAttachments, upsertAttachment } from './core/attachments';

type AttachmentLoadingStateEntry = {
    loading: boolean;
    error?: string;
    deleted?: true;
};

export type AttachmentLoadingStateMap = {
    [id: AttachmentId]: AttachmentLoadingStateEntry;
};

// Actions
export const setAttachmentLoading = createAction<AttachmentId>('lumo/attachmentLoadingState/setLoading');
export const setAttachmentError = createAction<{ id: AttachmentId; error: string }>(
    'lumo/attachmentLoadingState/setError'
);
export const setAttachmentDeleted = createAction<AttachmentId>('lumo/attachmentLoadingState/setDeleted');
export const clearAttachmentLoading = createAction<AttachmentId>('lumo/attachmentLoadingState/clearLoading');

const initialState: AttachmentLoadingStateMap = {};

export const attachmentLoadingStateReducer = createReducer<AttachmentLoadingStateMap>(initialState, (builder) => {
    builder
        .addCase(setAttachmentLoading, (state, action) => {
            const id = action.payload;
            if (!state[id]?.deleted) state[id] = { loading: true };
        })
        .addCase(setAttachmentError, (state, action) => {
            const { id, error } = action.payload;
            if (!state[id]?.deleted) state[id] = { loading: false, error };
        })
        .addCase(setAttachmentDeleted, (state, { payload: id }) => {
            state[id] = { loading: false, deleted: true };
        })
        .addCase(deleteAllAttachments, () => initialState)
        .addCase(clearAttachmentLoading, (state, action) => {
            const id = action.payload;
            if (!state[id]?.deleted) delete state[id];
        })
        .addMatcher(isAnyOf(addAttachment, upsertAttachment), (state, { payload: { id } }) => {
            if (state[id]?.deleted) delete state[id];
        });
});
