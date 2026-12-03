import type { PayloadAction } from '@reduxjs/toolkit';
import { createSlice } from '@reduxjs/toolkit';

import type { MeetState } from '../rootReducer';

interface WhiteboardState {
    isRemoteWhiteboardOpen: boolean;
    isOpen: boolean;
}

const initialState: WhiteboardState = {
    isRemoteWhiteboardOpen: false,
    isOpen: false,
};

const slice = createSlice({
    name: 'whiteboard',
    initialState,
    reducers: {
        setIsRemoteWhiteboardOpen: (state, action: PayloadAction<boolean>) => {
            state.isRemoteWhiteboardOpen = action.payload;
        },
        openWhiteboard: (state) => {
            state.isOpen = true;
        },
        closeWhiteboard: (state) => {
            state.isOpen = false;
        },
        resetWhiteboard: () => initialState,
    },
});

export const { setIsRemoteWhiteboardOpen, openWhiteboard, closeWhiteboard, resetWhiteboard } = slice.actions;

export const selectIsRemoteWhiteboardOpen = (state: MeetState) => state.whiteboard.isRemoteWhiteboardOpen;
export const selectIsWhiteboardOpen = (state: MeetState) => state.whiteboard.isOpen;

export const whiteboardReducer = { whiteboard: slice.reducer };
