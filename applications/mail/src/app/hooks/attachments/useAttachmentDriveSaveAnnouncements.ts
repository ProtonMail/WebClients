import { useEffect, useState } from 'react';

import { c } from 'ttag';

import usePrevious from '@proton/hooks/usePrevious';
import { DRIVE_SHORT_APP_NAME } from '@proton/shared/lib/constants';
import type { Attachment } from '@proton/shared/lib/interfaces/mail/Message';

import { useSavingAttachmentIDs } from './useAttachmentDriveSaveStates';

/** The screen reader text for the attachment that last started saving to Drive, while it saves. */
export const useAttachmentDriveSaveAnnouncements = (attachments: Attachment[]) => {
    const savingIDs = useSavingAttachmentIDs(attachments);
    const previousSavingIDs = usePrevious(savingIDs);
    const [announced, setAnnounced] = useState<{ attachmentID: string; name: string }>();

    useEffect(() => {
        // Skip the first render, so reopening an email mid-save doesn't announce again
        if (previousSavingIDs === null) {
            return;
        }

        const lastStarted = attachments
            .filter((attachment) => {
                const id = attachment.ID || '';
                return savingIDs.includes(id) && !previousSavingIDs.includes(id);
            })
            .at(-1);

        if (lastStarted) {
            setAnnounced({ attachmentID: lastStarted.ID || '', name: lastStarted.Name || '' });
            return;
        }

        // Clear once the save ends, so saving the same file again is announced
        if (announced && !savingIDs.includes(announced.attachmentID)) {
            setAnnounced(undefined);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps -- announce only on save state changes
    }, [savingIDs]);

    if (!announced) {
        return undefined;
    }
    return c('Info').t`Uploading ${announced.name} to ${DRIVE_SHORT_APP_NAME}`;
};
