import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { Tooltip } from '@proton/atoms/Tooltip/Tooltip';
import useAppLink from '@proton/components/components/link/useAppLink';
import DriveLogo from '@proton/components/components/logo/DriveLogo';
import { IcCheckmarkCircleFilled } from '@proton/icons/icons/IcCheckmarkCircleFilled';
import { APPS, DRIVE_APP_NAME, DRIVE_SHORT_APP_NAME } from '@proton/shared/lib/constants';
import type { Attachment } from '@proton/shared/lib/interfaces/mail/Message';
import clsx from '@proton/utils/clsx';

import {
    useAreAllAttachmentsSavedToDrive,
    useIsSavingAllToDrive,
    useSavingAttachmentIDs,
} from '../../../../hooks/attachments/useAttachmentDriveSaveStates';
import { getSavingToDriveTitle } from './SaveToDriveButtonContent';

interface Props {
    attachments: Attachment[];
    onSaveAll: () => void;
}

/**
 * The attachments header's Save all to Drive button: Drive's logo, pulsing while the saves it started run, then with
 * a green tick once every attachment is saved, opening My files. Its own component so only it re-renders on each save.
 */
const SaveAllToDriveButton = ({ attachments, onSaveAll }: Props) => {
    const appLink = useAppLink();
    const isAnySaving = useSavingAttachmentIDs(attachments).length > 0;
    const isSavingAll = useIsSavingAllToDrive(attachments);
    const areAllSaved = useAreAllAttachmentsSavedToDrive(attachments);

    const driveLogo = (
        <DriveLogo
            variant="glyph-only"
            size={5}
            hasTitle={false}
            aria-hidden="true"
            focusable="false"
            className={clsx('block', isSavingAll && 'save-all-to-drive-logo--saving')}
        />
    );

    if (areAllSaved) {
        const openTitle = c('Tooltip').t`Open in ${DRIVE_APP_NAME}`;
        return (
            <Tooltip title={openTitle} originalPlacement="top">
                <Button
                    icon
                    shape="ghost"
                    size="small"
                    onClick={() => appLink('/', APPS.PROTONDRIVE, true)}
                    data-testid="attachment-list:saved-to-drive"
                >
                    <span className="relative flex">
                        {driveLogo}
                        <IcCheckmarkCircleFilled size={3} className="save-all-to-drive-tick color-success" />
                    </span>
                    <span className="sr-only">
                        {c('Info').t`Saved to ${DRIVE_SHORT_APP_NAME}`} {openTitle}
                    </span>
                </Button>
            </Tooltip>
        );
    }

    const title = isSavingAll ? getSavingToDriveTitle() : c('Action').t`Save all to ${DRIVE_APP_NAME}`;
    return (
        <Tooltip title={title} originalPlacement="top">
            <Button
                icon
                shape="ghost"
                size="small"
                onClick={() => {
                    if (!isSavingAll) {
                        onSaveAll();
                    }
                }}
                // While Save all runs it stays focusable so its tooltip says so; an attachment's own save just disables it
                disabled={isAnySaving && !isSavingAll}
                aria-disabled={isSavingAll || undefined}
                aria-busy={isSavingAll || undefined}
                data-testid="attachment-list:save-all-to-drive"
            >
                <span className="flex">{driveLogo}</span>
                <span className="sr-only">{title}</span>
            </Button>
        </Tooltip>
    );
};

export default SaveAllToDriveButton;
