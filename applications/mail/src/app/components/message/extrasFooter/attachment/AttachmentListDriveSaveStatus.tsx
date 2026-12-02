import { c, msgid } from 'ttag';

import { DRIVE_SHORT_APP_NAME } from '@proton/shared/lib/constants';
import type { Attachment } from '@proton/shared/lib/interfaces/mail/Message';

import { useAttachmentDriveSaveAnnouncements } from '../../../../hooks/attachments/useAttachmentDriveSaveAnnouncements';
import { useAttachmentDriveSaveStates } from '../../../../hooks/attachments/useAttachmentDriveSaveStates';

const getSavingLine = (count: number) => {
    if (count === 1) {
        return c('Info')
            .t`Encrypting and saving to ${DRIVE_SHORT_APP_NAME}. It'll continue even if you leave this email.`;
    }
    // translator: number of attachments being saved to Drive, always more than 1
    return c('Info').ngettext(
        msgid`Encrypting and saving ${count} file to ${DRIVE_SHORT_APP_NAME}. They'll continue even if you leave this email.`,
        `Encrypting and saving ${count} files to ${DRIVE_SHORT_APP_NAME}. They'll continue even if you leave this email.`,
        count
    );
};

interface Props {
    attachments: Attachment[];
}

/** The line under the attachments while any of them saves to Drive, and the screen reader announcement when one starts. */
const AttachmentListDriveSaveStatus = ({ attachments }: Props) => {
    const { states } = useAttachmentDriveSaveStates();
    const announcement = useAttachmentDriveSaveAnnouncements(attachments);

    const savingCount = attachments.filter((attachment) => {
        return states[attachment.ID || '']?.status === 'saving';
    }).length;

    return (
        <>
            {savingCount > 0 && <p className="m-0 mt-1 text-sm color-weak">{getSavingLine(savingCount)}</p>}
            {/* Always mounted: screen readers miss a live region added together with its text */}
            <span
                className="sr-only"
                aria-live="polite"
                aria-atomic="true"
                data-testid="attachment-list:drive-save-status"
            >
                {announcement}
            </span>
        </>
    );
};

export default AttachmentListDriveSaveStatus;
