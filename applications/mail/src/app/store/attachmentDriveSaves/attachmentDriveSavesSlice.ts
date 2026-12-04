import type { PayloadAction } from '@reduxjs/toolkit';
import { createSlice } from '@reduxjs/toolkit';

import type { SimpleMap } from '@proton/shared/lib/interfaces/utils';

/** `percentage` is undefined until known, while the file is still being prepared. */
export type AttachmentDriveSaveState =
    | { status: 'saving'; percentage?: number }
    | { status: 'saved' }
    | { status: 'failed' };

/** Saves to Drive by attachment ID. Kept in memory only, for this visit. */
export type AttachmentDriveSavesState = SimpleMap<AttachmentDriveSaveState>;

const name = 'attachmentDriveSaves';
const attachmentDriveSavesSlice = createSlice({
    name,
    initialState: {} as AttachmentDriveSavesState,
    reducers: {
        start: (state, action: PayloadAction<string>) => {
            state[action.payload] = { status: 'saving' };
        },
        progress: (state, action: PayloadAction<{ attachmentID: string; percentage: number }>) => {
            const { attachmentID, percentage } = action.payload;
            if (state[attachmentID]?.status !== 'saving') {
                return;
            }
            state[attachmentID] = { status: 'saving', percentage };
        },
        saved: (state, action: PayloadAction<string>) => {
            state[action.payload] = { status: 'saved' };
        },
        failed: (state, action: PayloadAction<string>) => {
            state[action.payload] = { status: 'failed' };
        },
        clear: (state, action: PayloadAction<string>) => {
            delete state[action.payload];
        },
    },
});

export const attachmentDriveSavesActions = attachmentDriveSavesSlice.actions;
export const attachmentDriveSavesReducer = { [name]: attachmentDriveSavesSlice.reducer };
