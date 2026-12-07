import type { PayloadAction } from '@reduxjs/toolkit';
import { createSlice } from '@reduxjs/toolkit';

import type { MeetState } from '../rootReducer';

interface WhiteboardState {
    isOpen: boolean;
    isStarted: boolean;
    startedBy: string | null;
}

const initialState: WhiteboardState = {
    isOpen: false,
    isStarted: false,
    startedBy: null,
};

const slice = createSlice({
    name: 'whiteboard',
    initialState,
    reducers: {
        /** `isInitial`: the first look at the room after connecting, when existing holders started the board before we joined. */
        remoteWhiteboardHoldersChanged: (
            state,
            action: PayloadAction<{ holderIdentities: string[]; isInitial: boolean }>
        ) => {
            const { holderIdentities, isInitial } = action.payload;
            if (state.isStarted || holderIdentities.length === 0) {
                return;
            }
            state.isStarted = true;
            if (!isInitial) {
                state.startedBy = holderIdentities[0];
            }
        },
        openWhiteboard: (state) => {
            state.isOpen = true;
            state.isStarted = true;
            state.startedBy = null;
        },
        closeWhiteboard: (state) => {
            state.isOpen = false;
        },
        dismissWhiteboardStartedNotice: (state) => {
            state.startedBy = null;
        },
        resetWhiteboard: () => initialState,
    },
});

export const {
    remoteWhiteboardHoldersChanged,
    openWhiteboard,
    closeWhiteboard,
    dismissWhiteboardStartedNotice,
    resetWhiteboard,
} = slice.actions;

export const selectIsWhiteboardOpen = (state: MeetState) => state.whiteboard.isOpen;
export const selectIsWhiteboardStarted = (state: MeetState) => state.whiteboard.isStarted;
export const selectWhiteboardStartedBy = (state: MeetState) => state.whiteboard.startedBy;

export const whiteboardReducer = { whiteboard: slice.reducer };
