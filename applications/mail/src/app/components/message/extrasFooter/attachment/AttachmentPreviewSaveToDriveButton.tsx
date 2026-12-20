import { Button } from '@proton/atoms/Button/Button';
import { Tooltip } from '@proton/atoms/Tooltip/Tooltip';
import type { Attachment } from '@proton/shared/lib/interfaces/mail/Message';

import { useAttachmentDriveSaveState } from '../../../../hooks/attachments/useAttachmentDriveSaveStates';
import SaveToDriveButtonContent, { getSaveToDriveTitle, getSavingToDriveTitle } from './SaveToDriveButtonContent';

interface Props {
    attachment: Attachment;
    onSaveToDrive: (attachment: Attachment) => Promise<void>;
}

/** The full-screen preview's Save to Drive button, busy only while the shown attachment saves. */
const AttachmentPreviewSaveToDriveButton = ({ attachment, onSaveToDrive }: Props) => {
    const driveSave = useAttachmentDriveSaveState(attachment.ID);
    const saving = driveSave?.status === 'saving';
    const savingPercentage = driveSave?.status === 'saving' ? driveSave.percentage : undefined;

    const handleClick = () => {
        // Only aria-disabled while saving, not Button's usual `disabled`, so its tooltip still opens, and it still gets clicks
        if (saving) {
            return;
        }
        void onSaveToDrive(attachment);
    };

    return (
        <Tooltip title={saving ? getSavingToDriveTitle(savingPercentage) : getSaveToDriveTitle()} describeChild={false}>
            {/* Not Button's `loading`, so the attachment's loader shows; the logo-sized wrapper stops the busy button hiding it or shrinking */}
            <Button
                icon
                shape="ghost"
                onClick={handleClick}
                aria-label={saving ? getSavingToDriveTitle() : getSaveToDriveTitle()}
                aria-disabled={saving}
                aria-busy={saving}
                data-testid="file-preview:actions:save-to-drive"
            >
                <span className="flex w-custom h-custom" style={{ '--w-custom': '1.5rem', '--h-custom': '1.5rem' }}>
                    <SaveToDriveButtonContent saving={saving} percentage={savingPercentage} logoSize={6} />
                </span>
            </Button>
        </Tooltip>
    );
};

export default AttachmentPreviewSaveToDriveButton;
