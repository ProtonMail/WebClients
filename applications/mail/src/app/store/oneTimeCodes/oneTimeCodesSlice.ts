import type { PayloadAction } from '@reduxjs/toolkit';
import { createSlice } from '@reduxjs/toolkit';

import { isRecentEmail } from '@proton/mail-message/helpers/message/otp/shouldRunOtpExtraction';

export interface SavedOneTimeCode {
    code: string;
    timestampMs: number;
    conversationID: string;
}

export type OneTimeCodesState = { [messageID: string]: SavedOneTimeCode };

interface SaveOneTimeCodePayload extends SavedOneTimeCode {
    messageID: string;
    now: number;
}

interface RemoveOneTimeCodesPayload {
    elementIDs: string[];
    now: number;
}

const pruneOneTimeCodes = (state: OneTimeCodesState, now: number): OneTimeCodesState => {
    return Object.fromEntries(
        Object.entries(state).filter(([, { timestampMs }]) => {
            return isRecentEmail(timestampMs, now);
        })
    );
};

const name = 'oneTimeCodes';
const oneTimeCodesSlice = createSlice({
    name,
    initialState: {} as OneTimeCodesState,
    reducers: {
        save: {
            reducer: (state, action: PayloadAction<SaveOneTimeCodePayload>) => {
                const { messageID, code, timestampMs, conversationID, now } = action.payload;
                // Deleting first moves the entry last, so the key order stays the save order.
                const others = { ...state };
                delete others[messageID];
                return pruneOneTimeCodes({ ...others, [messageID]: { code, timestampMs, conversationID } }, now);
            },
            prepare: (entry: Omit<SaveOneTimeCodePayload, 'now'>) => {
                return { payload: { ...entry, now: Date.now() } };
            },
        },
        remove: {
            reducer: (state, action: PayloadAction<RemoveOneTimeCodesPayload>) => {
                const { elementIDs, now } = action.payload;
                const remaining = Object.fromEntries(
                    Object.entries(state).filter(([messageID, { conversationID }]) => {
                        return !elementIDs.includes(messageID) && !elementIDs.includes(conversationID);
                    })
                );
                return pruneOneTimeCodes(remaining, now);
            },
            prepare: (elementIDs: string[]) => {
                return { payload: { elementIDs, now: Date.now() } };
            },
        },
    },
});

export const oneTimeCodesActions = oneTimeCodesSlice.actions;

export const oneTimeCodesReducer = { [name]: oneTimeCodesSlice.reducer };
