import type { PayloadAction } from '@reduxjs/toolkit';
import { createSlice } from '@reduxjs/toolkit';

import type { SimpleMap } from '@proton/shared/lib/interfaces/utils';

/**
 * `percentage` is undefined until known, while the file is still being prepared.
 * `drivePath` is the saved file's path in Drive, for Open in Drive.
 * A failed save keeps the ID of its error message, so a retry can close it. `signatureAccepted` is set once the
 * person saves despite the signature warning, and kept through retries so they aren't asked again.
 * `isFromSaveAll` marks a save that Save all started, so its button can show it's busy, also after leaving the email.
 */
export type AttachmentDriveSaveState =
    | { status: 'saving'; percentage?: number; signatureAccepted?: boolean; isFromSaveAll?: boolean }
    | { status: 'saved'; drivePath: string }
    | { status: 'failed'; notificationID?: number; signatureAccepted?: boolean };

/** Saves to Drive by attachment ID. Kept in memory only, for this visit. */
export type AttachmentDriveSavesState = SimpleMap<AttachmentDriveSaveState>;

const keepSignatureAccepted = (save: AttachmentDriveSaveState | undefined) => {
    return save && 'signatureAccepted' in save && save.signatureAccepted ? { signatureAccepted: true } : {};
};

const name = 'attachmentDriveSaves';
const attachmentDriveSavesSlice = createSlice({
    name,
    initialState: {} as AttachmentDriveSavesState,
    reducers: {
        start: (state, action: PayloadAction<{ attachmentID: string; isFromSaveAll?: boolean }>) => {
            const { attachmentID, isFromSaveAll } = action.payload;
            state[attachmentID] = {
                status: 'saving',
                ...keepSignatureAccepted(state[attachmentID]),
                ...(isFromSaveAll ? { isFromSaveAll } : {}),
            };
        },
        progress: (state, action: PayloadAction<{ attachmentID: string; percentage: number }>) => {
            const { attachmentID, percentage } = action.payload;
            const save = state[attachmentID];
            if (save?.status !== 'saving') {
                return;
            }
            save.percentage = percentage;
        },
        signatureAccepted: (state, action: PayloadAction<string>) => {
            const save = state[action.payload];
            if (save?.status !== 'saving') {
                return;
            }
            save.signatureAccepted = true;
        },
        saved: (state, action: PayloadAction<{ attachmentID: string; drivePath: string }>) => {
            const { attachmentID, drivePath } = action.payload;
            state[attachmentID] = { status: 'saved', drivePath };
        },
        failed: (state, action: PayloadAction<{ attachmentID: string; notificationID?: number }>) => {
            const { attachmentID, notificationID } = action.payload;
            state[attachmentID] = { status: 'failed', notificationID, ...keepSignatureAccepted(state[attachmentID]) };
        },
        clear: (state, action: PayloadAction<string>) => {
            delete state[action.payload];
        },
    },
});

export const attachmentDriveSavesActions = attachmentDriveSavesSlice.actions;
export const attachmentDriveSavesReducer = { [name]: attachmentDriveSavesSlice.reducer };
