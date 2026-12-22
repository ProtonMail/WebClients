import { createSelector } from '@reduxjs/toolkit';

import type { MailState } from '../store';
import type { AttachmentDriveSavesState } from './attachmentDriveSavesSlice';

// Undefined in the external-sender page's store, which has no such slice
const attachmentDriveSaves = (state: MailState): AttachmentDriveSavesState | undefined => state.attachmentDriveSaves;

const currentID = (_: MailState, { ID }: { ID: string }) => ID;

export const attachmentDriveSaveByID = createSelector(
    [attachmentDriveSaves, currentID],
    (attachmentDriveSaves, currentID) => attachmentDriveSaves?.[currentID]
);

export const savingAttachmentIDs = createSelector(
    [attachmentDriveSaves, (_: MailState, IDs: string[]) => IDs],
    (attachmentDriveSaves, IDs) => IDs.filter((ID) => attachmentDriveSaves?.[ID]?.status === 'saving')
);

export const areAllAttachmentsSavedToDrive = createSelector(
    [attachmentDriveSaves, (_: MailState, IDs: string[]) => IDs],
    (attachmentDriveSaves, IDs) => IDs.length > 0 && IDs.every((ID) => attachmentDriveSaves?.[ID]?.status === 'saved')
);

export const isSavingAllToDrive = createSelector(
    [attachmentDriveSaves, (_: MailState, IDs: string[]) => IDs],
    (attachmentDriveSaves, IDs) =>
        IDs.some((ID) => {
            const save = attachmentDriveSaves?.[ID];
            return save?.status === 'saving' && !!save.isFromSaveAll;
        })
);
