import type { PayloadAction } from '@reduxjs/toolkit';
import { createSlice } from '@reduxjs/toolkit';

import type { MeetState } from '../rootReducer';

interface WhiteboardState {
    remoteBoardId: string | null;
    openBoardId: string | null;
}

const initialState: WhiteboardState = {
    remoteBoardId: null,
    openBoardId: null,
};

const slice = createSlice({
    name: 'whiteboard',
    initialState,
    reducers: {
        setRemoteWhiteboardBoardId: (state, action: PayloadAction<string | null>) => {
            state.remoteBoardId = action.payload;
        },
        openWhiteboard: (state, action: PayloadAction<string>) => {
            state.openBoardId = action.payload;
        },
        switchWhiteboardBoard: (state, action: PayloadAction<string>) => {
            state.openBoardId = action.payload;
        },
        closeWhiteboard: (state) => {
            state.openBoardId = null;
        },
        resetWhiteboard: () => initialState,
    },
});

export const { setRemoteWhiteboardBoardId, openWhiteboard, switchWhiteboardBoard, closeWhiteboard, resetWhiteboard } =
    slice.actions;

export const selectRemoteWhiteboardBoardId = (state: MeetState) => state.whiteboard.remoteBoardId;
export const selectOpenWhiteboardBoardId = (state: MeetState) => state.whiteboard.openBoardId;
export const selectIsWhiteboardOpen = (state: MeetState) => state.whiteboard.openBoardId !== null;

export const whiteboardReducer = { whiteboard: slice.reducer };
