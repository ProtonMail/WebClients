import { useEffect, useState } from 'react';

import { c } from 'ttag';

import usePrevious from '@proton/hooks/usePrevious';
import { DRIVE_SHORT_APP_NAME } from '@proton/shared/lib/constants';
import type { Attachment } from '@proton/shared/lib/interfaces/mail/Message';

import { useAttachmentDriveSaveStates } from './useAttachmentDriveSaveStates';

/** The screen reader text for the attachment that last started saving to Drive, while it saves. */
export const useAttachmentDriveSaveAnnouncements = (attachments: Attachment[]) => {
    const { states } = useAttachmentDriveSaveStates();
    const previousStates = usePrevious(states);
    const [announced, setAnnounced] = useState<{ attachmentID: string; name: string }>();

    useEffect(() => {
        // Skip the first render, so reopening an email mid-save doesn't announce again
        if (previousStates === null) {
            return;
        }

        const lastStarted = attachments
            .filter((attachment) => {
                const id = attachment.ID || '';
                return states[id]?.status === 'saving' && previousStates?.[id]?.status !== 'saving';
            })
            .at(-1);

        if (lastStarted) {
            setAnnounced({ attachmentID: lastStarted.ID || '', name: lastStarted.Name || '' });
            return;
        }

        // Clear once the save ends, so saving the same file again is announced
        if (announced && states[announced.attachmentID]?.status !== 'saving') {
            setAnnounced(undefined);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps -- announce only on save state changes
    }, [states]);

    if (!announced) {
        return undefined;
    }
    return c('Info').t`Uploading ${announced.name} to ${DRIVE_SHORT_APP_NAME}`;
};
