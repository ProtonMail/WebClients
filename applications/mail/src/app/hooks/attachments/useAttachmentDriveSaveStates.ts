import type { Attachment } from '@proton/shared/lib/interfaces/mail/Message';
import type { SimpleMap } from '@proton/shared/lib/interfaces/utils';
import noop from '@proton/utils/noop';

/** `percentage` is undefined until known, while the file is still being prepared. */
export type AttachmentDriveSaveState =
    | { status: 'saving'; percentage?: number }
    | { status: 'saved' }
    | { status: 'failed' };

interface AttachmentDriveSaveStates {
    /** By attachment ID. Keep the same object between renders while nothing changes. */
    states: SimpleMap<AttachmentDriveSaveState>;
    retry: (attachment: Attachment) => void;
}

const noSaveStates: AttachmentDriveSaveStates = { states: {}, retry: noop };

/** Empty until saves are tracked app-wide. */
export const useAttachmentDriveSaveStates = (): AttachmentDriveSaveStates => {
    return noSaveStates;
};
