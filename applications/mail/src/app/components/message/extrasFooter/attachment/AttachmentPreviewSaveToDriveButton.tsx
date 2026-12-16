import { Button } from '@proton/atoms/Button/Button';
import { Tooltip } from '@proton/atoms/Tooltip/Tooltip';
import type { Attachment } from '@proton/shared/lib/interfaces/mail/Message';

import { useAttachmentDriveSaveState } from '../../../../hooks/attachments/useAttachmentDriveSaveStates';
import SaveToDriveButtonContent, { getSaveToDriveTitle } from './SaveToDriveButtonContent';

interface Props {
    attachment: Attachment;
    onSaveToDrive: (attachment: Attachment) => Promise<void>;
}

/** The full-screen preview's Save to Drive button, busy only while the shown attachment saves. */
const AttachmentPreviewSaveToDriveButton = ({ attachment, onSaveToDrive }: Props) => {
    const saving = useAttachmentDriveSaveState(attachment.ID)?.status === 'saving';
    const title = getSaveToDriveTitle();

    const handleClick = () => {
        void onSaveToDrive(attachment);
    };

    return (
        <Tooltip title={title} describeChild={false}>
            {/* Not Button's `loading`, so the attachment's loader shows; the logo-sized wrapper stops the busy button hiding it or shrinking */}
            <Button
                icon
                shape="ghost"
                onClick={handleClick}
                aria-label={title}
                disabled={saving}
                aria-busy={saving}
                data-testid="file-preview:actions:save-to-drive"
            >
                <span className="flex w-custom h-custom" style={{ '--w-custom': '1.5rem', '--h-custom': '1.5rem' }}>
                    <SaveToDriveButtonContent saving={saving} logoSize={6} />
                </span>
            </Button>
        </Tooltip>
    );
};

export default AttachmentPreviewSaveToDriveButton;
