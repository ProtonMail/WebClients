import type { PickedFile } from '@proton/drive/public/drivePickerModal';
import { ATTACHMENT_MAX_SIZE } from '@proton/mail-composer/constants';
import { isAttachmentSizeExceeded } from '@proton/mail-composer/helpers/attachment/attachmentUploader';

/**
 * Whether the sizes Drive lists for the picked files, added to `usedBytes`, go over the attachment limit, counted as
 * the composer counts. A missing size counts as nothing: the byte budget catches it while downloading.
 */
export const isPickedBatchTooBig = (pickedFiles: PickedFile[], usedBytes: number) => {
    const listedSizes = pickedFiles.map((picked) => {
        return picked.size;
    });
    return isAttachmentSizeExceeded(usedBytes, listedSizes);
};

/** The room left in the email, shared by every file of a batch so that together they can't go over the limit. */
export interface AttachmentByteBudget {
    /** Takes the bytes and returns true when they fit in the room left; otherwise takes nothing and returns false. */
    take: (bytes: number) => boolean;
    /** Gives back bytes taken by a file that won't be attached. */
    giveBack: (bytes: number) => void;
}

export const createAttachmentByteBudget = (usedBytes: number): AttachmentByteBudget => {
    let bytesLeft = ATTACHMENT_MAX_SIZE - usedBytes;
    return {
        take: (bytes) => {
            if (bytes > bytesLeft) {
                return false;
            }
            bytesLeft -= bytes;
            return true;
        },
        giveBack: (bytes) => {
            bytesLeft += bytes;
        },
    };
};
