import { shallowEqual } from 'react-redux';

import type { Attachment } from '@proton/shared/lib/interfaces/mail/Message';

import {
    areAllAttachmentsSavedToDrive,
    attachmentDriveSaveByID,
    isSavingAllToDrive,
    savingAttachmentIDs,
} from '../../store/attachmentDriveSaves/attachmentDriveSavesSelectors';
import { useMailSelector } from '../../store/hooks';

/** The attachment's save to Drive, undefined when it has none. */
export const useAttachmentDriveSaveState = (attachmentID?: string) => {
    return useMailSelector((state) => attachmentDriveSaveByID(state, { ID: attachmentID || '' }));
};

/** The IDs of the given attachments that are saving to Drive. */
export const useSavingAttachmentIDs = (attachments: Attachment[]) => {
    // shallowEqual, unlike Mail's other selectors: the list is new on every percentage, which would re-render each attachment list
    return useMailSelector(
        (state) =>
            savingAttachmentIDs(
                state,
                attachments.map((attachment) => attachment.ID || '')
            ),
        shallowEqual
    );
};

/** Whether every one of the given attachments is saved to Drive, false when there are none. */
export const useAreAllAttachmentsSavedToDrive = (attachments: Attachment[]) => {
    return useMailSelector((state) =>
        areAllAttachmentsSavedToDrive(
            state,
            attachments.map((attachment) => attachment.ID || '')
        )
    );
};

/** Whether any of the given attachments is saving because Save all started it. */
export const useIsSavingAllToDrive = (attachments: Attachment[]) => {
    return useMailSelector((state) =>
        isSavingAllToDrive(
            state,
            attachments.map((attachment) => attachment.ID || '')
        )
    );
};
