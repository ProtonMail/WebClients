import { c } from 'ttag';

import type { CustomNotificationProps } from '@proton/app-context/notifications/interfaces';
import NotificationButton from '@proton/components/containers/notifications/NotificationButton';
import { DRIVE_APP_NAME, DRIVE_SHORT_APP_NAME } from '@proton/shared/lib/constants';
import { truncateMore } from '@proton/shared/lib/helpers/string';

/** Longest name shown in full, ellipsis included: typically keeps the message within two lines at desktop width. */
const FILE_NAME_MAX_LENGTH = 26;

interface Props extends CustomNotificationProps {
    /** The name the file was saved under in Drive. */
    fileName: string;
    onOpenInDrive: () => void;
}

const SavedToDriveNotification = ({ fileName, onOpenInDrive, onClose }: Props) => {
    // Cut in the middle, so the start and the extension both stay visible
    const shownFileName = truncateMore({ string: fileName.trim(), charsToDisplay: FILE_NAME_MAX_LENGTH });

    return (
        <>
            <span>
                {shownFileName
                    ? c('Success').t`“${shownFileName}” saved securely to ${DRIVE_APP_NAME}`
                    : c('Success').t`File saved securely to ${DRIVE_APP_NAME}`}
            </span>
            <NotificationButton
                onClick={() => {
                    onOpenInDrive();
                    onClose?.();
                }}
            >{c('Action').t`Open in ${DRIVE_SHORT_APP_NAME}`}</NotificationButton>
        </>
    );
};

export default SavedToDriveNotification;
